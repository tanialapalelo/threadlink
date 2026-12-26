import { vi } from "vitest";

export function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

type Route = (init: RequestInit) => Response | Promise<Response>;

/**
 * Stands in for the API: `routes` maps "METHOD /path" to an answer. A session
 * refresh succeeds unless a route says otherwise, and anything else is a 500,
 * so a call nobody expected shows up as a failure.
 */
export function fakeApi(routes: Record<string, Route>) {
  const all: Record<string, Route> = {
    "POST /auth/refresh": () => json(200, { access_token: "access" }),
    ...routes,
  };
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    const route = all[`${init.method ?? "GET"} ${url.replace(/^\/api/, "")}`];
    return route ? route(init) : json(500, {});
  });
  vi.stubGlobal("fetch", fetchMock);
  return {
    routes: all,
    calls: (key: string) =>
      fetchMock.mock.calls.filter(([url, init]) => `${init?.method ?? "GET"} ${url.replace(/^\/api/, "")}` === key),
  };
}
