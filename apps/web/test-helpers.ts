import { vi } from "vitest";
import type { Link, Page } from "@/lib/links";
import type { Member, Space } from "@/lib/spaces";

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

export const maya: Member = { name: "Maya Putri", you: true, slot: 1, joined_at: "2026-11-03T12:00:00" };
export const ardi: Member = { name: "Ardi Wijaya", you: false, slot: 2, joined_at: "2026-11-04T12:00:00" };
export const together: Space = { id: "s1", name: null, closed: false, members: [maya, ardi], invite: null, left: null };

export function aLink(change: Partial<Link> = {}): Link {
  return {
    id: "l1",
    url: "https://www.youtube.com/watch?v=1",
    title: "Kyoto by train",
    thumbnail_url: "",
    domain: "youtube.com",
    type: "video",
    preview_pending: false,
    mine: false,
    unseen: false,
    created_at: new Date().toISOString(),
    notes: [],
    tags: [],
    saved: false,
    saved_by_other: false,
    ...change,
  };
}

export function aPage(links: Link[], change: Partial<Page> = {}): Page {
  return { links, next: null, ...change };
}

/** The API for Maya in a space, with what every page of the space asks for. */
export function spaceApi(space: Space, routes: Record<string, Route> = {}) {
  return fakeApi({
    "GET /me": () => json(200, { id: "u1", name: "Maya Putri", space_id: space.id }),
    [`GET /spaces/${space.id}`]: () => json(200, space),
    [`GET /spaces/${space.id}/links?unseen=true`]: () => json(200, { links: [], next: null, unseen: 0 }),
    [`GET /spaces/${space.id}/tags`]: () => json(200, { tags: [] }),
    "GET /notifications": () => json(200, { public_key: "" }),
    ...routes,
  });
}
