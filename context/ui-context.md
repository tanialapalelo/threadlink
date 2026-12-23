# ThreadLink: UI Context

Status: Redesigned 2026-12-05 (v2, approved). Full rationale, mockups and open items are in `docs/superpowers/specs/2026-12-05-ui-design-v2-design.md`; reference mockups are in `docs/superpowers/specs/mockups/v2-*.html`. The remaining screens, their states and their texts are in `docs/superpowers/specs/2026-12-23-screens-design.md`, with mockups in `v3-*.html`; where the two differ, the newer one wins. This replaces the 2026-07-08 system (Inter, 700 headlines, white cards, pill buttons, 420px web column). One design serves web now and mobile later, through shared tokens.

Character: calm, exact, a little warm. A utility for two people, not a romance app. Notes (the sender's context) are the most prominent content; everything else stays quiet.

## Color tokens

| Token | Value | Use |
|---|---|---|
| `bg` | `#F6F4EF` | App background (warm neutral) |
| `surface` | `#FFFFFF` | Inputs, preview box, fields inside sheets |
| `line` | `#E4E0D6` | Hairlines between rows, around inputs |
| `ink` | `#201D18` | Primary text, primary button fill |
| `muted` | `#6B6559` | Secondary text, timestamps, metadata |
| `person-first` | `#B4532A` | Terracotta, first member of a pair (the creator) |
| `person-second` | `#5E7A55` | Sage, second member |
| `hit` | `#F0DFC0` | Behind matching words in search |
| `notice` | `#ECE7DB` | Banner under the header |
| `placeholder` | `#E9E5DB` | Loading shapes |
| `tile` | `#E4E0D6` | Tile for a link without a picture |
| `control-off` | `#8A8272` | A switch that is off |
| `disabled` | `#DCD7CB` | Button that cannot be pressed yet |
| `scrim` | `rgba(32,29,24,0.35)` | Behind sheets and dialogs |

Person colors are assigned by role, not by name, and are used only for non-text marks (2px rule beside a note, unseen dot, avatar ring) because contrast against `bg` is about 4.3 to 4.5 to 1. Note text itself is `ink`. Light theme only in v1.

## Typography

- Fraunces (400, 500): space name, screen titles, link title in the detail pane, all notes.
- Instrument Sans (400, 500): everything else.
- No 700 weights, no all caps, sentence case. Indicative scale at real size: headline 28/32, note 18/24 (list rows 16/22), title 15 to 16 / 500, body 15, caption 13.
- Self-hosted via `next/font` on web, `expo-font` on mobile.

## Shape, depth, spacing, icons

- Radius: 6 small controls, 8 inputs and buttons, 20 top of a bottom sheet, 12 desktop frame. No pill buttons and no cards: structure comes from hairlines.
- Only shadow: the bottom sheet (neutral, soft). Dialog scrim `rgba(32,29,24,0.35)` on desktop.
- 4px spacing grid. Rows at least 56px tall.
- Icons: Lucide, 1.5 stroke, color follows its text role.

## Components and layout

- Feed row: meta line (sender, relative time), sender note in serif with a 2px person-color rule (two-line clamp), then thumbnail + title + domain. Unseen dot at the left edge until the recipient opens the detail.
- Header: space name in serif, a search button at the right. Segments: All, Unseen (with its count), Tags. Saved is a tab, not a segment. A "Paste a link" field is always visible under the list; the app never reads the clipboard by itself.
- Mobile (below 900px, including web on a phone): single column, bottom tab bar (Feed, Saved, Pair), no floating button, full-screen link detail, bottom sheet for adding a link.
- Desktop (900px and up): three panes: navigation rail, feed list, detail pane (large thumbnail, title, domain, shared by, "Open in <app>", Save, Add tag, notes, field for your own note). Adding a link is a centered dialog.
- First run is at most three steps: sign in (Google only in v1), name the space (optional), invite. Invites are accepted on the web at `/join/<code>`.

## Copy

English first, all strings in one message file (`en.json`) referenced by key, so Indonesian can be added later. Plain and specific: no exclamation marks, no greeting headlines, no emoji, no hype words, no unverifiable claims, no trailing periods on labels and buttons, sentence case.

## Component library and tokens

NativeWind (Tailwind syntax) with custom components on mobile, Tailwind v4 on web, no third-party kit. Tokens are defined once in `packages/design-tokens/tokens.json`, and a small Node script generates a CSS file for web and a theme object for Expo. Web and mobile share tokens and API types, not necessarily components.

## Destructive actions

No red. The button says exactly what it does ("Delete link"), in ink, and focus starts on the safe button.

## Follow-up

After the main screens are built, run one `unslop` audit pass against this document.
