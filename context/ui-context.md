# ThreadLink: UI Context

Status: New look, approved 2026-12-27. It replaces the design of 2026-12-05 and its mockups. Why, and which screens there are: `docs/superpowers/specs/2026-12-27-group-spaces-and-saas-design.md`. One design serves web now and mobile later, through shared tokens.

Character: a tool people trust with their work and their family. Clear, dense enough to use a large screen, quiet around the content. The pictures of the links bring the colour; the interface itself is white, dark blue and one accent.

## Color tokens

The values are in `packages/design-tokens/tokens.json`. `app/tokens.test.ts` checks that the pairs below have the contrast small text needs.

| Token | Use |
|---|---|
| `bg`, `soft` | Page and surfaces; quiet areas, hover, the page behind panels |
| `line`, `field` | Hairlines around cards and rows; borders of inputs |
| `ink`, `muted` | Text; secondary text and metadata |
| `side`, `side-text`, `side-muted` | The dark sidebar of a computer |
| `accent`, `accent-strong` | The one primary button, its hover, focus ring, unread marks |
| `accent-soft`, `accent-ink` | Selected filter and page; links in text |
| `danger`, `danger-strong` | Only the button that deletes or removes, and error text |
| `hit` | Behind matching words in search |
| `placeholder`, `control-off`, `disabled`, `scrim` | Loading shapes; a switch that is off; a disabled button; behind dialogs |
| `person-1` … `person-8` | Behind the initial of a person or space |

A person has the same colour everywhere in a space (`lib/colour.ts`). Colour is never the only sign: the name is always there too. Light theme only.

## Typography

- Geist for everything, 400, 500 and 600. Served from our own site with `next/font`.
- Sizes: `hero` 40 (sign-in only), `headline` 24, `title` 18, `card` 15, `body` 14, `caption` 13, `small` 12. What people type is 16 on a phone, or Safari zooms in.
- Sentence case, no all caps, no italic. Numbers that line up use `tabular-nums`.

## Shape, depth, spacing, icons

- Radius: 6 tags, 8 buttons and inputs, 12 cards and panels, 16 sheets and dialogs.
- Depth comes from hairlines. Only what floats over the page has a shadow.
- 4px grid. Controls are at least 44px for a finger, 36px or more for a mouse from `desk`.
- Lucide icons, one stroke width, in the colour of the text beside them.

## Layout

- **Computer (`desk`, 900px and up):** a dark sidebar with the main pages and the spaces, each with its unread count. The content uses the whole width: cards fill as many columns as fit. An open link is a panel at the right, beside the list. From `wide` (1400px) the latest notes and members are at the right when no link is open.
- **Phone:** one column, a bar at the bottom with Add link in the middle, dialogs as sheets from the bottom. An open link takes the place of the list.
- **A list** is cards or rows. The choice is kept on the device. Filters are in the address, so Back and a shared address work.
- **A card:** picture, title, site, the first note with who wrote it, sender and time. A link without a picture shows the initial of its site.
- Check every screen with much content and with almost none: one link, one person.

## Copy

English first, all texts in `apps/web/messages/en.json`, so Indonesian can be added later. Plain and specific: no exclamation marks, no emoji, no hype words, no claims that cannot be checked, no period after labels and buttons. A button says what it does ("Delete link", "Remove Ardi").

## Destructive actions

A question first, in a dialog that says what is lost and for whom. Focus starts on the safe button. The button that does it is `danger`.

## Component library

Own components with Tailwind v4 on web, no third-party kit. A script makes `app/tokens.css` from `tokens.json`. `/parts` shows the shared parts when `SHOW_PARTS=true`.
