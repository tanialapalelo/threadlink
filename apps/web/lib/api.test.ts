import { beforeEach, expect, test, vi } from "vitest";
import { ApiError, createApiClient } from "./api";

type Call = { url: string; method: string; headers: Headers; body: string | null };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

// A stand-in for the API: answers each call from `answer` and records it.
function fakeAPI(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fetchFn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const call = {
      url: String(input),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: typeof init.body === "string" ? init.body : null,
    };
    calls.push(call);
    return answer(call);
  });
  return { calls, fetchFn };
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.cookie.split(";").forEach((c) => {
    document.cookie = `${c.split("=")[0].trim()}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });
});

test("posts the Google ID token with the web client header and keeps the access token", async () => {
  const { calls, fetchFn } = fakeAPI((call) =>
    call.url === "/api/auth/google" ? json(200, { access_token: "access-1" }) : json(200, { ok: true }),
  );
  const api = createApiClient(fetchFn);

  await api.signInWithGoogle("google-id-token");
  await api.request("/spaces");

  expect(calls[0].method).toBe("POST");
  expect(calls[0].headers.get("X-ThreadLink-Client")).toBe("web");
  expect(JSON.parse(calls[0].body ?? "")).toEqual({ id_token: "google-id-token" });
  expect(calls[1].url).toBe("/api/spaces");
  expect(calls[1].headers.get("Authorization")).toBe("Bearer access-1");
});

test("test sign-in posts the name and keeps the access token", async () => {
  const { calls, fetchFn } = fakeAPI((call) =>
    call.url === "/api/auth/test-login" ? json(200, { access_token: "access-t" }) : json(200, {}),
  );
  const api = createApiClient(fetchFn);

  await api.testSignIn("Maya");
  await api.request("/spaces");

  expect(calls[0].method).toBe("POST");
  expect(JSON.parse(calls[0].body ?? "")).toEqual({ name: "Maya" });
  expect(calls[1].headers.get("Authorization")).toBe("Bearer access-t");
});

test("a refused sign-in is reported and does not try to refresh", async () => {
  const { calls, fetchFn } = fakeAPI(() => json(401, { error: "invalid_google_token" }));
  const api = createApiClient(fetchFn);

  await expect(api.signInWithGoogle("bad")).rejects.toMatchObject({ kind: "refused", status: 401 });
  expect(calls).toHaveLength(1);
});

test("calls made at the same time share one refresh after a 401, then retry", async () => {
  let refreshes = 0;
  let finishRefresh: () => void = () => {};
  const { calls, fetchFn } = fakeAPI((call) => {
    if (call.url === "/api/auth/refresh") {
      refreshes++;
      // Held open until both calls have seen their 401.
      return new Promise((resolve) => {
        finishRefresh = () => resolve(json(200, { access_token: "fresh" }));
      });
    }
    return call.headers.get("Authorization") === "Bearer fresh" ? json(200, { path: call.url }) : json(401, {});
  });
  const api = createApiClient(fetchFn);

  const first = api.request("/spaces");
  const second = api.request("/links");
  // Both calls have had their 401 and one refresh is open.
  await vi.waitFor(() => expect(calls.map((c) => c.url).sort()).toEqual(["/api/auth/refresh", "/api/links", "/api/spaces"]));
  await new Promise((resolve) => setTimeout(resolve, 10));
  expect(refreshes).toBe(1);
  finishRefresh();

  expect(await first).toEqual({ path: "/api/spaces" });
  expect(await second).toEqual({ path: "/api/links" });
  expect(refreshes).toBe(1);
  const refresh = calls.find((c) => c.url === "/api/auth/refresh");
  expect(refresh?.method).toBe("POST");
  expect(refresh?.headers.get("X-ThreadLink-Client")).toBe("web");
});

test("retries only once: a second 401 means the session is over", async () => {
  const { calls, fetchFn } = fakeAPI((call) =>
    call.url === "/api/auth/refresh" ? json(200, { access_token: "fresh" }) : json(401, {}),
  );
  const api = createApiClient(fetchFn);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "signed_out" });
  expect(calls.map((c) => c.url)).toEqual(["/api/spaces", "/api/auth/refresh", "/api/spaces"]);
});

test("a refresh that is refused reports signed_out", async () => {
  const { fetchFn } = fakeAPI((call) =>
    call.url === "/api/auth/refresh" ? json(401, { error: "session_expired" }) : json(401, {}),
  );
  const api = createApiClient(fetchFn);

  const err = await api.request("/spaces").catch((e: unknown) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect(err).toMatchObject({ kind: "signed_out" });
});

test("a server error is reported as server, not as signed out", async () => {
  const { fetchFn } = fakeAPI(() => json(500, { error: "internal" }));
  const api = createApiClient(fetchFn);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "server", status: 500 });
});

test("a server error during refresh is reported as server, not as signed out", async () => {
  const { fetchFn } = fakeAPI((call) => (call.url === "/api/auth/refresh" ? json(502, {}) : json(401, {})));
  const api = createApiClient(fetchFn);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "server", status: 502 });
});

test("a network failure is reported as network", async () => {
  const fetchFn = vi.fn(async () => {
    throw new TypeError("Failed to fetch");
  });
  const api = createApiClient(fetchFn);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "network" });
});

test("a 4xx other than 401 is reported as refused with its code", async () => {
  const { fetchFn } = fakeAPI(() => json(409, { error: "space_closed", message: "Closed" }));
  const api = createApiClient(fetchFn);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "refused", status: 409, code: "space_closed" });
});

test("never writes the access token to storage or cookies", async () => {
  const setItem = vi.spyOn(Storage.prototype, "setItem");
  const cookieWrites: string[] = [];
  const cookie = Object.getOwnPropertyDescriptor(Document.prototype, "cookie");
  Object.defineProperty(document, "cookie", {
    configurable: true,
    get: () => cookie?.get?.call(document),
    set: (value: string) => {
      cookieWrites.push(value);
      cookie?.set?.call(document, value);
    },
  });
  try {
    const { fetchFn } = fakeAPI((call) => {
      if (call.url === "/api/auth/google") return json(200, { access_token: "secret-access-token" });
      if (call.url === "/api/auth/refresh") return json(200, { access_token: "secret-refreshed-token" });
      return call.headers.get("Authorization") === "Bearer secret-refreshed-token" ? json(200, {}) : json(401, {});
    });
    const api = createApiClient(fetchFn);

    await api.signInWithGoogle("google-id-token");
    await api.request("/spaces");

    expect(JSON.stringify(setItem.mock.calls)).not.toContain("secret-");
    expect(cookieWrites).toEqual([]);
    const stored = [JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.cookie].join(" ");
    expect(stored).not.toContain("secret-");
  } finally {
    // Removes the instance property, so the prototype's cookie is used again.
    delete (document as unknown as { cookie?: string }).cookie;
    setItem.mockRestore();
  }
});

test("restoreSession refreshes once when there is no access token, then uses it", async () => {
  const { calls, fetchFn } = fakeAPI((call) =>
    call.url === "/api/auth/refresh" ? json(200, { access_token: "restored" }) : json(200, {}),
  );
  const api = createApiClient(fetchFn);

  await api.restoreSession();
  await api.restoreSession();
  await api.request("/spaces");

  expect(calls.map((c) => c.url)).toEqual(["/api/auth/refresh", "/api/spaces"]);
  expect(calls[0].headers.get("X-ThreadLink-Client")).toBe("web");
  expect(calls[1].headers.get("Authorization")).toBe("Bearer restored");
});

test("restoreSession reports signed_out without a session, and server on a server error", async () => {
  const signedOut = createApiClient(fakeAPI(() => json(401, { error: "session_expired" })).fetchFn);
  await expect(signedOut.restoreSession()).rejects.toMatchObject({ kind: "signed_out" });

  const broken = createApiClient(fakeAPI(() => json(503, {})).fetchFn);
  await expect(broken.restoreSession()).rejects.toMatchObject({ kind: "server" });
});

test("logout posts to /api/auth/logout with the web client header and forgets the access token", async () => {
  const { calls, fetchFn } = fakeAPI((call) => {
    if (call.url === "/api/auth/test-login") return json(200, { access_token: "access" });
    if (call.url === "/api/auth/logout") return new Response(null, { status: 204 });
    return json(401, { error: "session_expired" });
  });
  const api = createApiClient(fetchFn);
  await api.testSignIn("Maya");

  await api.logout();

  const logout = calls[1];
  expect(logout.url).toBe("/api/auth/logout");
  expect(logout.method).toBe("POST");
  expect(logout.headers.get("X-ThreadLink-Client")).toBe("web");
  // Without the token, the next restore has to ask the server again.
  await expect(api.restoreSession()).rejects.toMatchObject({ kind: "signed_out" });
  expect(calls.map((c) => c.url)).toEqual(["/api/auth/test-login", "/api/auth/logout", "/api/auth/refresh"]);
});

test("a failed logout is reported and keeps the person signed in", async () => {
  const { calls, fetchFn } = fakeAPI((call) => {
    if (call.url === "/api/auth/test-login") return json(200, { access_token: "access" });
    if (call.url === "/api/auth/logout") return json(500, {});
    return json(200, {});
  });
  const api = createApiClient(fetchFn);
  await api.testSignIn("Maya");

  await expect(api.logout()).rejects.toMatchObject({ kind: "server" });
  await api.request("/spaces");
  expect(calls[2].headers.get("Authorization")).toBe("Bearer access");
});

test("a request whose session ends tells the listeners; a server error does not", async () => {
  let refreshAnswer = json(500, {});
  const { fetchFn } = fakeAPI((call) => (call.url === "/api/auth/refresh" ? refreshAnswer : json(401, {})));
  const api = createApiClient(fetchFn);
  const ended = vi.fn();
  const stop = api.onSignedOut(ended);

  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "server" });
  expect(ended).not.toHaveBeenCalled();

  refreshAnswer = json(401, { error: "session_expired" });
  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "signed_out" });
  expect(ended).toHaveBeenCalledTimes(1);

  stop();
  refreshAnswer = json(401, { error: "session_expired" });
  await expect(api.request("/spaces")).rejects.toMatchObject({ kind: "signed_out" });
  expect(ended).toHaveBeenCalledTimes(1);
});

test("restoreSession that finds no session does not tell the listeners", async () => {
  const api = createApiClient(fakeAPI(() => json(401, {})).fetchFn);
  const ended = vi.fn();
  api.onSignedOut(ended);

  await expect(api.restoreSession()).rejects.toMatchObject({ kind: "signed_out" });
  expect(ended).not.toHaveBeenCalled();
});

test("an answer that is cut off is a problem with the connection, not an empty answer", async () => {
  const cut = new ReadableStream({ start: (c) => c.error(new DOMException("timed out", "TimeoutError")) });
  const { fetchFn } = fakeAPI(() => new Response(cut, { status: 200 }));
  await expect(createApiClient(fetchFn).request("/spaces")).rejects.toMatchObject({ kind: "network" });
});
