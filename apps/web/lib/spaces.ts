// The calls about people and spaces, and what the API answers them with.

import { api } from "./api";

export const SPACE_NAME_MAX = 60;
export const MEMBERS_MAX = 20;

export type Member = { id: string; name: string; you: boolean; owner: boolean; joined_at: string };
export type Invite = { code: string; expires_at: string };
export type Space = {
  id: string;
  name: string;
  /** The owner first. */
  members: Member[];
  /** Set while a code is live. */
  invite: Invite | null;
};
/** A space in a list. `members` is how many there are. */
export type SpaceSummary = { id: string; name: string; members: number; unseen: number };
export type Person = { id: string; name: string; spaces: SpaceSummary[] };

const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export async function getMe(): Promise<Person> {
  return (await api.request("/me")) as Person;
}

export async function deleteAccount(): Promise<void> {
  await api.request("/me", { method: "DELETE" });
}

export async function createSpace(name: string): Promise<Space> {
  return (await api.request("/spaces", json("POST", { name }))) as Space;
}

export async function getSpace(id: string): Promise<Space> {
  return (await api.request(`/spaces/${encodeURIComponent(id)}`)) as Space;
}

export async function renameSpace(id: string, name: string): Promise<Space> {
  return (await api.request(`/spaces/${id}`, json("PATCH", { name }))) as Space;
}

export async function leaveSpace(id: string): Promise<void> {
  await api.request(`/spaces/${id}/leave`, { method: "POST" });
}

export async function removeMember(id: string, memberId: string): Promise<Space> {
  return (await api.request(`/spaces/${id}/members/${memberId}`, { method: "DELETE" })) as Space;
}

/** Makes a new code. The one before stops working. */
export async function newInvite(id: string): Promise<Space> {
  return (await api.request(`/spaces/${id}/invite`, { method: "POST" })) as Space;
}

export async function endInvite(id: string): Promise<Space> {
  return (await api.request(`/spaces/${id}/invite`, { method: "DELETE" })) as Space;
}

export type InvitePreview = { inviter_name: string; space_name: string; members: number };

// A code is eight letters and digits. Anything else is not sent: it came from
// the address, which anyone can write.
export function isCode(code: string): boolean {
  return /^[A-Z0-9]{8}$/.test(code);
}

/** A code in two groups of four, which is easier to read out and type. */
export function formatCode(code: string): string {
  return `${code.slice(0, 4)} ${code.slice(4)}`;
}

/** What somebody typed or pasted as a code, also when it is the whole link. */
export function readCode(text: string): string {
  const last = text.trim().split("/").at(-1) ?? "";
  return last.replace(/[\s-]/g, "").toUpperCase();
}

/** The address that opens an invite, on whichever host the app is running. */
export function joinLink(code: string): string {
  return `${window.location.origin}/join/${code}`;
}

export async function lookUpInvite(code: string): Promise<InvitePreview> {
  return (await api.request(`/invites/${code}`)) as InvitePreview;
}

export async function acceptInvite(code: string): Promise<Space> {
  return (await api.request(`/invites/${code}/accept`, { method: "POST" })) as Space;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0];
}

export function isOwner(space: Space): boolean {
  return space.members.some((m) => m.you && m.owner);
}
