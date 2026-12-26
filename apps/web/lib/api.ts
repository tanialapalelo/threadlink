import { tellOtherTabs } from "./session-tabs";

// The one way the web app talks to the API. Components never call fetch.
//
// The access token lives only in this module's memory, never in storage or a
// cookie. The refresh token is an httpOnly cookie the browser sends to
// /api/auth by itself.

/**
 * - `signed_out`: the session is over and could not be refreshed. Sign in again.
 * - `refused`: the API said no (a 4xx other than an expired session).
 * - `server`: the API failed (5xx).
 * - `network`: the API could not be reached.
 */
export type ApiErrorKind = "signed_out" | "refused" | "server" | "network";

export class ApiError extends Error {
  constructor(
    readonly kind: ApiErrorKind,
    readonly status?: number,
    readonly code?: string,
  ) {
    super(code ? `${kind}: ${code}` : kind);
    this.name = "ApiError";
  }
}

/** Whether `err` says the session is over and the person must sign in again. */
export function isSignedOut(err: unknown): boolean {
  return err instanceof ApiError && err.kind === "signed_out";
}

// A request that hangs, as when a phone wakes up, must not block the ones after
// it. Only for reading: whether something was changed would be unknown.
const READ_TIMEOUT_MS = 20_000;

/** Whether the API said no, so that asking again changes nothing. */
export function isRefused(err: unknown): boolean {
  return err instanceof ApiError && err.kind === "refused";
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

// The routes that read the refresh cookie require this header, which a form
// on another site cannot send.
const clientHeader = { "X-ThreadLink-Client": "web" };

export function createApiClient(fetchFn: Fetch = (input, init) => fetch(input, init)) {
  let accessToken: string | null = null;
  // One refresh at a time: calls that see a 401 together wait for the same one.
  let refreshing: Promise<void> | null = null;
  const signedOutListeners = new Set<() => void>();

  async function send(path: string, init: RequestInit): Promise<Response> {
    const reading = !init.method || path === "/auth/refresh";
    try {
      return await fetchFn(`/api${path}`, reading ? { signal: AbortSignal.timeout(READ_TIMEOUT_MS), ...init } : init);
    } catch {
      throw new ApiError("network");
    }
  }

  async function failure(res: Response): Promise<ApiError> {
    if (res.status >= 500) return new ApiError("server", res.status);
    const body: unknown = await res.json().catch(() => null);
    // The API's one error shape: {"error": "<code>", "message": "<sentence>"}.
    const code =
      typeof body === "object" && body !== null && "error" in body && typeof body.error === "string"
        ? body.error
        : undefined;
    return new ApiError("refused", res.status, code);
  }

  async function readJSON(res: Response): Promise<unknown> {
    if (res.status === 204) return null;
    try {
      return await res.json();
    } catch (err) {
      // Cut off halfway, or not from the API at all. Never taken for an answer.
      throw new ApiError(err instanceof SyntaxError ? "server" : "network", res.status);
    }
  }

  // Posts to a sign-in route and keeps the access token it returns.
  async function startSession(path: string, body: unknown): Promise<void> {
    const res = await send(path, {
      method: "POST",
      headers: { ...clientHeader, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
    if (!res.ok) throw await failure(res);
    const data = await readJSON(res);
    if (typeof data !== "object" || data === null || !("access_token" in data) || typeof data.access_token !== "string") {
      throw new ApiError("server", res.status);
    }
    accessToken = data.access_token;
  }

  async function refresh(): Promise<void> {
    try {
      await startSession("/auth/refresh", undefined);
    } catch (err) {
      if (err instanceof ApiError && err.kind === "refused" && err.status === 401) {
        accessToken = null;
        throw new ApiError("signed_out", 401, err.code);
      }
      throw err;
    }
  }

  function sharedRefresh(): Promise<void> {
    refreshing ??= refresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  function authorized(init: RequestInit, token: string | null): RequestInit {
    const headers = new Headers(init.headers);
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    return { ...init, headers };
  }

  /**
   * Calls the API at `path` (without /api) with the access token. On a 401 it
   * refreshes once and tries again. Returns the parsed JSON body, or null.
   * Throws an ApiError whose `kind` says what went wrong.
   */
  async function request(path: string, init: RequestInit = {}): Promise<unknown> {
    return readJSON(await respond(path, init));
  }

  /**
   * Reads `path` only if it changed since the answer that had `etag`. Returns
   * null when it did not.
   */
  async function requestIfChanged(path: string, etag: string | null): Promise<{ body: unknown; etag: string | null } | null> {
    const res = await respond(path, etag ? { headers: { "If-None-Match": etag } } : {});
    if (res.status === 304) return null;
    return { body: await readJSON(res), etag: res.headers.get("ETag") };
  }

  async function respond(path: string, init: RequestInit): Promise<Response> {
    try {
      return await respondOnce(path, init);
    } catch (err) {
      if (isSignedOut(err)) signedOutListeners.forEach((listener) => listener());
      throw err;
    }
  }

  async function respondOnce(path: string, init: RequestInit): Promise<Response> {
    const used = accessToken;
    let res = await send(path, authorized(init, used));
    if (res.status === 401) {
      // Another call may have refreshed already while this one was out.
      if (accessToken === used) await sharedRefresh();
      res = await send(path, authorized(init, accessToken));
      if (res.status === 401) {
        accessToken = null;
        throw new ApiError("signed_out", 401);
      }
    }
    if (!res.ok && res.status !== 304) throw await failure(res);
    return res;
  }

  /**
   * Makes sure there is an access token, refreshing from the cookie if there is
   * none yet, as after a reload. Throws `signed_out` when there is no session.
   */
  async function restoreSession(): Promise<void> {
    if (accessToken) return;
    await sharedRefresh();
  }

  /** Ends the session on the server. If that fails, the person stays signed in. */
  async function logout(): Promise<void> {
    const res = await send("/auth/logout", { method: "POST", headers: clientHeader, credentials: "same-origin" });
    if (!res.ok) throw await failure(res);
    accessToken = null;
    tellOtherTabs();
  }

  // Another person may be signed in now.
  async function signIn(path: string, body: unknown): Promise<void> {
    await startSession(path, body);
    tellOtherTabs();
  }

  /** Forgets the session in this tab, after the account it belonged to is gone. */
  function forget(): void {
    accessToken = null;
  }

  /**
   * Calls `listener` when a request finds that the session has ended while the
   * app was open. Returns a function that stops the calls.
   */
  function onSignedOut(listener: () => void): () => void {
    signedOutListeners.add(listener);
    return () => {
      signedOutListeners.delete(listener);
    };
  }

  return {
    request,
    requestIfChanged,
    restoreSession,
    logout,
    forget,
    onSignedOut,
    signInWithGoogle: (idToken: string) => signIn("/auth/google", { id_token: idToken }),
    testSignIn: (name: string) => signIn("/auth/test-login", { name }),
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** The client the app uses. One per browser tab, so the token is shared by every screen. */
export const api = createApiClient();
