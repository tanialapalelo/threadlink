# ThreadLink UI Design v2 (web and mobile)

Date: 2026-12-05
Status: Approved by the owner on 2026-12-05
Changed on 2026-12-27 by: [group spaces and the new design](2026-12-27-group-spaces-and-saas-design.md) (spaces hold up to 20 people, one person has several, new routes, new look). Where they differ, that document wins.
Changed in part by: `2026-12-23-screens-design.md` (the `muted` colour, the feed segments and header, and every screen listed under "Not designed yet")
Supersedes in part: `2026-07-08-ui-design-system-design.md` (tokens, typography, radius, feed card, web layout). Still valid from that spec: Lucide icons, the two person colors idea, bottom sheet on mobile and centered dialog on web.

## Intent and why

ThreadLink is a shared link inbox for exactly two people. The owner wants the web app and API finished quickly with AI doing the implementation, and wants one design that serves web now and the Expo mobile app later. Her two requirements for the UI, in her words: the user experience is pleasant and easy to use, and it does not look like AI slop (not "designed by AI").

The 2026-07-08 system produced tokens only. Its remaining choices (Inter, 700 headlines, white rounded cards, pill buttons, narrow centered web column) are the most common combination in AI-generated UI. This design keeps what was distinctive (two person colors, warm neutrals) and replaces the generic parts, working from real screens instead of tokens alone.

## Goals

- One visual language and one set of tokens used by web and mobile.
- Fast to scan and fast to use: many links visible at once, adding a link is always one tap or paste away.
- The sender's note is the most prominent content on a row, because context ("start at 4:30") is what separates ThreadLink from a chat thread.
- First-run flow of at most three steps (PRD): sign in, name the space, invite.
- Web works well on a phone browser from the start, because invites are accepted on the web first.
- Interface text in English now, structured so Indonesian can be added without touching components.

## Non-goals

- Mobile app implementation (design only, shared tokens).
- Dark mode (first version is light only).
- Marketing or landing pages.
- Anything on the PRD out-of-scope list (in-app playback, groups, chat, monetization).

## Anti-goals (a failure even if it technically works)

- A screen that could belong to any product: white cards, pill buttons, purple or any hue gradients, glows, emoji as icons, greeting headlines, exclamation marks, hype words.
- Web that is merely a stretched phone layout, or phone web that is merely a shrunk desktop.
- Hard-coded hostnames, colors, or user-facing strings scattered in components.

## Constraints

- Stack is fixed by `context/architecture.md`: Next.js web (Tailwind v4 already scaffolded in `apps/web`), Expo with NativeWind later, Lucide icons.
- Architecture Invariant 3: links open in the native app or browser, never inside ThreadLink. The "Open in ..." button hands off.
- Invariant 5: failed metadata fetch must degrade to domain and favicon, never an empty card.
- Invariant 1: a pair has exactly two members, so exactly two person colors.
- Deploy host is `threadlink.madebytl.com` for now, later a dedicated domain, so the host lives in configuration.

## Approaches

### Feed direction (decided in conversation)

Three directions were mocked with identical content (`mockups/v2-feed-directions.html`):

- A. Existing system: white cards, large thumbnails, Inter. Familiar, closest to a template.
- B. Notes first, paper feel: serif, no cards, the sender's words are the main content. Most character, slowest to scan.
- C. Tight inbox rows: unseen dot, always-visible paste field. Easiest to use, calmest.

Picked: C as the structure with B's presentation of notes (serif, colored rule per person), chosen by the owner after the recommendation. Reason: C makes it usable, B makes it ThreadLink.

### How tokens are shared between web and mobile (my call, owner did not object)

- A. One `tokens.json` in `packages/design-tokens`, a small Node script generates a CSS file for web (Tailwind v4 `@theme`) and a theme object for Expo/NativeWind. One edit changes both. Cost: one small script.
- B. A shared Tailwind preset imported by both apps. Fewer files, but web uses CSS-based Tailwind v4 configuration and NativeWind has its own version rules, so it may not fit and must be re-checked at mobile setup.
- C. Tokens only documented, each app copies them. Fastest today, drifts over time.

Picked: A, with a plain script and no extra library, since there are about twenty tokens.

## The design

Reference mockups, open in a browser: `mockups/v2-feed-hybrid.html` (mobile and desktop feed), `mockups/v2-first-run-flow.html` (five mobile screens). Mockups use phone frames about 272px wide, so absolute pixel sizes in them are about 0.7 of real size; take proportions and structure from them, not literal px.

### Tokens (indicative, tune against the mockups at 390px width)

Colors, from the mockups:

| Token | Value | Use |
|---|---|---|
| `bg` | `#F6F4EF` | App background (warm neutral) |
| `surface` | `#FFFFFF` | Inputs, preview box, sheet content fields |
| `line` | `#E4E0D6` | Hairlines between rows and around inputs |
| `ink` | `#201D18` | Primary text, primary button fill |
| `muted` | `#7B7468` | Secondary text, timestamps, metadata |
| `person-first` | `#B4532A` | Terracotta. First member of a pair. Rule beside their notes, unseen dot |
| `person-second` | `#5E7A55` | Sage. Second member. Rule beside their notes |

Person colors are assigned by role (the pair creator is first), not by name. They are used only for non-text marks (2px rule, dot, avatar ring) because they sit near 4.3 to 4.5 to 1 against `bg`; note text itself is `ink`. If a person color is ever used as text, darken it to reach 4.5 to 1.

Typography: Fraunces (weight 400 and 500) for the space name, screen titles, link titles in the detail pane, and all notes. Instrument Sans (400 and 500) for everything else. No 700 weights, no all caps, sentence case everywhere. Suggested scale at real size: headline 28/32, note 18/24 (list rows 16/22), title 15 to 16 / 500, body 15, caption 13. Fonts are self-hosted via `next/font` on web (both are OFL licensed), `expo-font` later.

Shape and depth: radius 6 for small controls, 8 for inputs and buttons, 20 for the top of a bottom sheet, 12 for the desktop frame. No pill buttons, no cards, depth comes from hairlines. The only shadow is the bottom sheet, neutral and soft. Spacing on a 4px grid. Icons: Lucide, 1.5 stroke, one size per context, icon color follows its text role.

### Feed row

Meta line (sender name, relative time), then the sender's note in serif with a 2px rule in that person's color (clamped to two lines), then the link: small thumbnail, title, domain. Own rows are labeled "You". A row with no note shows the content type instead ("Podcast, no note"). An unseen dot (first-person color) sits at the left edge until the recipient opens the link detail. Rows are at least 56px tall and fully tappable.

Data the row needs (my call), all provided by the API, not computed in the client: content type (video, reel, podcast, article, image per the PRD; classified in Go from domain and Open Graph type, falling back to "link"), thumbnail, title, domain, sender, note, timestamp, and a per-recipient `seen_at` set on the server when that member opens the link detail. "N unseen" counts links sent by the other member with no `seen_at` for the current member; the Unseen segment filters on the same rule. The label "Open in <app>" comes from a small domain-to-app-name map in the client (YouTube, Instagram, Spotify and similar), with "Open link" as the fallback.

Header: space name in serif, "N unseen" at the right. Segments: All, Unseen, Saved, Tags. Tags opens the list of tags to filter by. Below the list, always visible: a "Paste a link" field. Tapping it opens the add-link sheet. The app never reads the clipboard automatically.

### Mobile layout

Single column. Bottom tab bar with three tabs: Feed, Saved, Pair. No floating button. Tapping a row opens a full-screen link detail that has the same content as the desktop detail pane.

### Desktop layout

Three panes: a narrow navigation rail (Feed, Saved, Pair), the feed list, and the detail pane for the selected link (large thumbnail, title, domain and "shared by ... time ago", buttons "Open in <app>", "Save", "Add tag", then the sender's note and a field to add your own note). This replaces the 420px centered column from the earlier spec. Breakpoint (my call): below 900px wide the mobile layout is used, including on web, at or above 900px the three panes. Opening the link detail marks the link as seen; the "Open in" button opens the link externally in a new tab.

### Add a link

Mobile: bottom sheet with drag handle over a dimmed feed. Desktop: centered dialog over a scrim (`rgba(32,29,24,0.35)`). Contents in order: URL field (focused when opened), a preview box that appears once the URL resolves (thumbnail, title, domain; on failure show domain and favicon), "Note for <name>, optional" (plain text, serif, left rule in your color), "Tags" with suggestions from past tags, primary button "Send".

### First-run flow

1. Sign in. Product sentence ("A shared inbox for the links you send each other"), one supporting line, buttons "Continue with Apple" and "Continue with Google". The first release ships Google only (see "Decided by the owner"), so the Apple button is not rendered yet and the Google button becomes the primary dark button; the mockup still shows both.
2. Name your space. Step label "Step 2 of 3". The field starts empty with a placeholder example, and the name is optional. The mockup shows "You & Ardi" prefilled, which is wrong: the partner is not known yet at this step, and a stored "You" would show the wrong person to the other member. Instead, a space name is stored once, as typed, and is identical for both members. If it was left blank, the header shows a per-viewer default computed at display time, "You & <the other member's first name>", and "Your space" until the partner has joined. Either member can rename the space. Button "Continue".
3. Invite your person. Step label "Step 3 of 3". Shows the invite link and a six-character code (displayed as "K7QF 29"), buttons "Share invite" (system share where available) and "Copy link".
4. Empty feed. Title is the space name, the line "Nothing here yet", one sentence explaining paste or share, the paste field below.

Invite acceptance happens on the web first (decided with the owner): `https://<host>/join/<code>`. The same page must work well on a phone browser. A visitor who is not signed in goes through sign in and then joins automatically, without a confirmation step (PRD). Once the mobile app exists, the same link opens in the app when installed. Error states to design in implementation, using the same copy rules: code not found or expired, the space already has two members (Invariant 1), the visitor is already a member.

Invite code (my call): the link and the displayed code are the same value. Six characters from an unambiguous alphabet (no 0, O, 1, I, L), case-insensitive, shown in two groups of three, valid for 7 days, replaced when the creator asks for a new one, and attempts rate-limited per IP. The web join page also has a "Have a code?" field for people who got the code but not the link. A signed-out visitor's code is kept across the sign-in redirect (in the OAuth state or short-lived storage) so that joining completes automatically afterwards.

### Copy rules

Plain and specific. No exclamation marks, no greeting headlines, no emoji, no hype words, no unverifiable claims, no trailing periods on labels and buttons, sentence case. A change always says what it compares to. All user-facing strings live in one message file (`en.json`), referenced by key, so `id.json` can be added later.

## Scope of the implementation (my call, follows `architecture.md` Delivery workflow)

This document is the UI specification for the whole app, not one plan. It is built in slices:

1. Design foundation: token package and generation, fonts, `en.json` message setup, app shell and layouts, shared primitives (row, button, field, sheet and dialog), restyling the starter page. Static screens first, against a typed API client with the real endpoint shapes.
2. Each screen is finished together with the backend it needs, in the order the delivery workflow sets: auth and sign-in screen, pair creation and invite and join, link creation with metadata, feed with seen state, then notes, tags, saved, search through the software factory.
3. Anything under "Not designed yet" is not stubbed; before its feature is built, a short design addendum is written and attached to the issue. Search is the exception: it is a PRD requirement, so build it as proposed above.
4. This plan does not assume the auth unit is complete. It builds on `feat/core-auth` once that is merged.

## Decisions I made that the owner did not explicitly choose

- Instrument Sans plus Fraunces as the type pair, and the exact color values in the token table.
- Breakpoint at 900px, three-pane desktop (owner approved the shape after seeing it).
- Light theme only.
- Self-hosted fonts, single `en.json` message file.
- The app never reads the clipboard on its own.
- Version 1 has one pair per user (confirmed by the owner). The PRD describes couples and collaborators, so a person could eventually want two spaces; the header space name is where a switcher would go later.
- Space name optional, stored as typed, per-viewer default when blank, either member can rename (see First-run flow). Invite code format and expiry. Server-provided feed fields and server-side seen state. Slice order. Token package placement.

## Decided by the owner (2026-12-05)

1. First release signs in with Google only. The Apple button is removed from the sign-in screen until the mobile work adds an Apple verifier on the backend and the web or app flow. Apple needs an Apple Developer account and is only required once an iOS app offers other social sign-in.
2. One pair per user in version 1. There is no space switcher; revisit when a real need appears (the header space name is where it would go).

## Status of this document

Approved. Token values and pixel proportions may be tuned during the foundation slice, so the token layer must stay easy to change and pixel-level polish comes after the structure works.

## Not designed yet

- Search (required by the PRD): proposed as a magnifier in the feed header opening a full-width input, covering title, note and domain. Filters by sender and content type are not mocked either.
- The Saved view, tag management, Pair settings, notification preferences, quiet hours.
- Mobile link detail as its own screen (derive from the desktop detail pane), error and loading states, desktop add-link dialog artwork.

These need a short design pass before the features that use them are built.

## Left to the builder

- The generation script and its exact output format. Placement (my call): create `packages/design-tokens` now as a plain folder holding `tokens.json` and the script, with `apps/web` importing the generated CSS by relative path. Do not introduce a root workspace or change package managers until the Expo app exists.
- Exact type scale, spacing values and component structure, as long as the mockups' proportions and the anti-goals hold.
- Accessibility details: visible focus states, keyboard navigation of the two-pane layout, reduced motion.
- Applying the design to the starter `apps/web` page and wiring Tailwind v4 theme variables.
- A single `unslop` audit pass over the built screens afterwards, compared against this document, is planned as a follow-up (not part of this spec's implementation).
