// The calls about spaces, and what the API answers them with.

import { api } from "./api";

export type Member = { name: string; you: boolean; joined_at: string };
export type Invite = { code: string; expires_at: string };
export type Space = {
  id: string;
  name: string | null;
  closed: boolean;
  members: Member[];
  /** Set while the second place is free and a code is live. */
  invite: Invite | null;
};
export type Person = { name: string; space_id: string | null };

export async function getMe(): Promise<Person> {
  return (await api.request("/me")) as Person;
}

export async function createSpace(name: string): Promise<Space> {
  return (await api.request("/spaces", { method: "POST", body: JSON.stringify({ name }) })) as Space;
}

/** A code in two groups of three, which is easier to read out and type. */
export function formatCode(code: string): string {
  return `${code.slice(0, 3)} ${code.slice(3)}`;
}

/** The address that opens an invite, on whichever host the app is running. */
export function joinLink(code: string): string {
  return `${window.location.origin}/join/${code}`;
}

export type InvitePreview = { inviter_name: string; space_name: string | null };

export async function getSpace(id: string): Promise<Space> {
  return (await api.request(`/spaces/${id}`)) as Space;
}

// A code is six letters and digits. Anything else is not sent: it came from the
// address, which anyone can write.
export function isCode(code: string): boolean {
  return /^[A-Z0-9]{6}$/.test(code);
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

export async function renameSpace(id: string, name: string): Promise<Space> {
  return (await api.request(`/spaces/${id}`, { method: "PATCH", body: JSON.stringify({ name }) })) as Space;
}

export async function newInviteCode(id: string): Promise<Space> {
  return (await api.request(`/spaces/${id}/invite`, { method: "POST" })) as Space;
}
