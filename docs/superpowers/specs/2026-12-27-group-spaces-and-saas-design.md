# Group spaces and the new design

Date: 2026-12-27
Status: Approved by the maintainer on 2026-12-27

ThreadLink started as an inbox for exactly two people. It is now for any small group that sends each other links: a couple, a family, friends, a team. This document says what changed. Where it differs from an older document, this one wins.

Changes: the [launch design](2026-12-22-launch-design.md) sections about spaces, invites, the feed and the routes. Replaces: the look of [UI v2](2026-12-05-ui-design-v2-design.md) and of the [screens design](2026-12-23-screens-design.md) with their mockups. The current look is in `context/ui-context.md`.

## Spaces

- A person can be in up to 20 spaces, and a space holds up to 20 people. The database enforces the second limit: each member holds a slot from 1 to 20.
- Spaces are separate. Links, notes, tags and members of one never show in another. Only the person's own lists (search everywhere, saved, the space list) put several together.
- Whoever makes a space owns it. The owner can remove members, turn the invite link on and off, and delete any link or note. If the owner leaves, whoever joined first after them becomes the owner.
- Everybody in a space can send, tag, add notes, rename the space, and rename or delete tags. A link or note can also be deleted by whoever wrote it.
- Somebody who leaves or is removed loses access at once. What they sent stays for the others. When the last person leaves, the space is deleted with everything in it.
- A space is no longer closed when somebody leaves.

## Invites

- One invite link per space, with a code of eight characters that works for seven days and for several people. Turning it off or making a new one ends the old one.
- Every member can see and pass on the link while it is on. Only the owner can make it or turn it off.
- Before joining, somebody with the link sees the name of the space, who invites, and how many people are in it.

## Links and notes

- A link has any number of notes from everybody, in the order they were written, up to a limit per link. There are no replies to a note and no chat beside the links.
- "Unread" is per person: a link somebody else sent that this person has not opened. Links from before they joined do not count.
- The detail page says who has opened a link.
- Notifications go to everybody else in the space who was there before the link or note, within their own settings and quiet hours.
- Search finds words in the title, the site, the notes and the names of tags.

## Routes of the web app

| Route | What |
|---|---|
| `/` | Goes to the space that was open last, `/welcome` without one, `/signin` when signed out |
| `/welcome` | Make the first space, or enter a code |
| `/join/[code]` | Who invites, and Join |
| `/spaces` | Every space of this person |
| `/spaces/[spaceId]` | The links, with filters in the address. `/links/[linkId]` opens one beside the list |
| `/spaces/[spaceId]/notes`, `/members`, `/tags`, `/leave` | Pages of one space |
| `/search`, `/saved` | Across all spaces |
| `/account`, `/account/delete` | Notifications, log out, deleting the account |

## The migration

Migration `000009_group_spaces` changes existing tables in a way the previous version cannot use: notes get an ID of their own and old invites are deleted. This breaks the rule that migrations only add things. It is allowed once, because no version is deployed yet. From the first deploy on, the rule holds again. `spaces.closed_at` and `invites.used_at` are no longer used and can be removed in a later release.

## Not now

Paid plans, roles other than owner and member, moving a link to another space, public spaces, and handing over ownership without leaving.
