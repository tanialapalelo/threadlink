// The calls about links, tags and the saved list, and what the API answers.

import { api } from "./api";

export const linkTypes = ["video", "reel", "podcast", "article", "image"] as const;
export type LinkType = (typeof linkTypes)[number];
/** Who wrote or sent something. They may have left the space since. */
export type Author = { id: string; name: string };
export type Note = { id: string; author: Author; mine: boolean; text: string; created_at: string };
export type Tag = { id: string; name: string };
export type TagCount = Tag & { links: number };
export type Link = {
  id: string;
  space_id: string;
  url: string;
  /** Empty when the site gave none. */
  title: string;
  thumbnail_url: string;
  domain: string;
  type: LinkType | "link";
  preview_pending: boolean;
  sender: Author;
  /** Sent by the person asking. */
  mine: boolean;
  unseen: boolean;
  created_at: string;
  /** All of them, oldest first. In a list only the one to show with it. */
  notes: Note[];
  note_count: number;
  tags: Tag[];
  saved: boolean;
  /** Who opened it, apart from the sender. Only when it is asked for alone. */
  seen_by?: Author[];
};
/** A note in the list of the latest ones, with the link it is on. */
export type RecentNote = Note & { link: Pick<Link, "id" | "title" | "domain" | "type" | "thumbnail_url"> };
export type Preview = Pick<Link, "url" | "title" | "thumbnail_url" | "domain" | "type">;
export type Page = {
  links: Link[];
  /** The cursor of the next page, null on the last one. */
  next: string | null;
  /** How many there are, and how many without the filters. Only when asked. */
  total?: number;
  total_anywhere?: number;
};

export type NewLink = { id: string; url: string; note: string; tags: string[] };

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
const path = (spaceId: string, linkId: string) => `/spaces/${spaceId}/links/${encodeURIComponent(linkId)}`;

/** `list` is the address of a list of links, with its query. */
export async function getPage(list: string, cursor: string | null): Promise<Page> {
  const query = cursor ? `${list.includes("?") ? "&" : "?"}cursor=${encodeURIComponent(cursor)}` : "";
  return (await api.request(list + query)) as Page;
}

export type News = { unseen: number; etag: string | null };

/** What is new in the space, or null when nothing changed since `etag`. */
export async function getNews(spaceId: string, etag: string | null): Promise<News | null> {
  const answer = await api.requestIfChanged(`/spaces/${spaceId}/links?unseen=true`, etag);
  return answer && { unseen: (answer.body as { unseen: number }).unseen, etag: answer.etag };
}

export async function getLink(spaceId: string, linkId: string): Promise<Link> {
  return (await api.request(path(spaceId, linkId))) as Link;
}

export async function getPreview(url: string): Promise<Preview> {
  return (await api.request("/link-previews", json("POST", { url }))) as Preview;
}

const SEND_TIMEOUT_MS = 30_000;

export async function sendLink(spaceId: string, link: NewLink): Promise<Link> {
  // Its ID makes it safe to send again, so it need not wait forever.
  const signal = AbortSignal.timeout(SEND_TIMEOUT_MS);
  return (await api.request(`/spaces/${spaceId}/links`, { ...json("POST", link), signal })) as Link;
}

/**
 * Sends a link that may have arrived before without us knowing. The API then
 * keeps the note and tags of that time, so newer ones are added.
 */
export async function sendLinkAgain(spaceId: string, link: NewLink): Promise<void> {
  const sent = await sendLink(spaceId, link);
  const first = sent.notes.find((n) => n.mine);
  if (link.note && !first) await addNote(spaceId, sent.id, { id: crypto.randomUUID(), text: link.note });
  else if (first && link.note !== first.text) {
    if (link.note) await editNote(spaceId, sent.id, first.id, link.note);
    else await deleteNote(spaceId, sent.id, first.id);
  }
  const has = new Set(sent.tags.map((tag) => tag.name.toLowerCase()));
  for (const name of link.tags) if (!has.has(name.toLowerCase())) await addTag(spaceId, sent.id, name);
}

export async function deleteLink(spaceId: string, linkId: string): Promise<void> {
  await api.request(path(spaceId, linkId), { method: "DELETE" });
}

export async function markSeen(spaceId: string, linkId: string): Promise<void> {
  await api.request(`${path(spaceId, linkId)}/seen`, { method: "PUT" });
}

/** Its ID is made here, so sending it again never adds it twice. */
export async function addNote(spaceId: string, linkId: string, note: { id: string; text: string }): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/notes`, json("POST", note))) as Link;
}

export async function editNote(spaceId: string, linkId: string, noteId: string, text: string): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/notes/${noteId}`, json("PATCH", { text }))) as Link;
}

export async function deleteNote(spaceId: string, linkId: string, noteId: string): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/notes/${noteId}`, { method: "DELETE" })) as Link;
}

export async function getRecentNotes(spaceId: string): Promise<RecentNote[]> {
  return ((await api.request(`/spaces/${spaceId}/notes`)) as { notes: RecentNote[] }).notes;
}

export async function setSaved(spaceId: string, linkId: string, saved: boolean): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/saved`, { method: saved ? "PUT" : "DELETE" })) as Link;
}

export async function addTag(spaceId: string, linkId: string, name: string): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/tags`, json("POST", { name }))) as Link;
}

export async function removeTag(spaceId: string, linkId: string, tagId: string): Promise<Link> {
  return (await api.request(`${path(spaceId, linkId)}/tags/${tagId}`, { method: "DELETE" })) as Link;
}

export async function getTags(spaceId: string): Promise<TagCount[]> {
  return ((await api.request(`/spaces/${spaceId}/tags`)) as { tags: TagCount[] }).tags;
}

export async function renameTag(spaceId: string, tagId: string, name: string): Promise<void> {
  await api.request(`/spaces/${spaceId}/tags/${tagId}`, json("PATCH", { name }));
}

export async function deleteTag(spaceId: string, tagId: string): Promise<void> {
  await api.request(`/spaces/${spaceId}/tags/${tagId}`, { method: "DELETE" });
}
