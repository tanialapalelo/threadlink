import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import { SpaceGate } from "@/app/(shell)/spaces/[spaceId]/space-gate";
import { AccountGate } from "@/components/shell/account-gate";
import type { Link, Note, Page } from "@/lib/links";
import type { Member, Person, Space } from "@/lib/spaces";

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

export const maya: Member = { id: "u1", name: "Maya Putri", you: true, owner: true, joined_at: "2026-11-03T12:00:00" };
export const ardi: Member = { id: "u2", name: "Ardi Wijaya", you: false, owner: false, joined_at: "2026-11-04T12:00:00" };
export const together: Space = { id: "s1", name: "Weekend plans", members: [maya, ardi], invite: null };
/** The same space for somebody who does not own it. */
export const asMember: Space = {
  ...together,
  members: [
    { ...ardi, owner: true },
    { ...maya, owner: false },
  ],
};

export function aNote(change: Partial<Note> = {}): Note {
  return {
    id: "n1",
    author: { id: "u2", name: "Ardi Wijaya" },
    mine: false,
    text: "Page 12!",
    created_at: new Date().toISOString(),
    ...change,
  };
}

export function aLink(change: Partial<Link> = {}): Link {
  return {
    id: "l1",
    space_id: "s1",
    url: "https://www.youtube.com/watch?v=1",
    title: "Kyoto by train",
    thumbnail_url: "",
    domain: "youtube.com",
    type: "video",
    preview_pending: false,
    sender: { id: "u2", name: "Ardi Wijaya" },
    mine: false,
    unseen: false,
    created_at: new Date().toISOString(),
    notes: [],
    note_count: change.notes?.length ?? 0,
    tags: [],
    saved: false,
    ...change,
  };
}

export function aPage(links: Link[], change: Partial<Page> = {}): Page {
  return { links, next: null, ...change };
}

/** Maya, who is in these spaces. */
export function aPerson(spaces: Space[]): Person {
  return {
    id: "u1",
    name: "Maya Putri",
    spaces: spaces.map(({ id, name, members }) => ({ id, name, members: members.length, unseen: 0 })),
  };
}

/** The API for Maya in a space, with what every page of the space asks for. */
export function spaceApi(space: Space, routes: Record<string, Route> = {}) {
  return fakeApi({
    "GET /me": () => json(200, aPerson([space])),
    [`GET /spaces/${space.id}`]: () => json(200, space),
    [`GET /spaces/${space.id}/links?unseen=true`]: () => json(200, { links: [], next: null, unseen: 0 }),
    [`GET /spaces/${space.id}/tags`]: () => json(200, { tags: [] }),
    [`GET /spaces/${space.id}/notes`]: () => json(200, { notes: [] }),
    "GET /notifications": () => json(200, { public_key: "" }),
    ...routes,
  });
}

/** Renders a page as the shell does, without the frame. */
export function renderPage(page: ReactNode) {
  return render(<AccountGate>{page}</AccountGate>);
}

/** The same for a page of one space. */
export function renderInSpace(page: ReactNode, id = "s1") {
  return renderPage(<SpaceGate id={id}>{page}</SpaceGate>);
}
