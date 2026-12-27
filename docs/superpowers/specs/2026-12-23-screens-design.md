# ThreadLink screens design (ticket 00)

Date: 2026-12-23
Status: Screens approved by the maintainer on 2026-12-23
Changed on 2026-12-27 by: [group spaces and the new design](2026-12-27-group-spaces-and-saas-design.md) (spaces hold up to 20 people, one person has several, new routes, new look). Where they differ, that document wins.

This covers every screen and state that `2026-12-05-ui-design-v2-design.md` ("UI v2") left undesigned. Agents and people build from it.

**Which document wins.** What the product does: the [launch design](2026-12-22-launch-design.md). How these screens look and read: this document, then its mockups, then UI v2. The feed, the add-link sheet, sign-in and first run are still as in UI v2, with the changes in section 1.

**Mockups.** Open them in a browser. Phones are drawn at real size (390px wide), so sizes can be read from the CSS.
- [Daily screens](mockups/v3-daily-screens.html): 1 to 6
- [Space, invites and problems](mockups/v3-space-and-states.html): 7 to 27

The people, links and dates in them are examples. "Ardi" below stands for the other person's first name.

## 1. Changes to UI v2

1. **Saved is only a tab in the main navigation.** The feed segments are All, Unseen and Tags. Having it in both places was the same list twice.
2. **`muted` is `#6B6559`**, not `#7B7468`. The old value has a contrast of 4.21 on the background, below the 4.5 that small text needs. The new one has 5.26.
3. **Search is a magnifier** at the right of the feed header. The unseen count moves into its segment, "Unseen 3". No number is shown when it is zero.

New colour tokens:

| Token | Value | Use |
|---|---|---|
| `hit` | `#F0DFC0` | Behind the matching words in search results |
| `notice` | `#ECE7DB` | Banner under the header |
| `placeholder` | `#E9E5DB` | Loading shapes |
| `tile` | `#E4E0D6` | Tile for a link without a picture |
| `control-off` | `#8A8272` | A switch that is off |
| `disabled` | `#DCD7CB` | Fill of a button that cannot be pressed yet, with `muted` text |
| `scrim` | `rgba(32,29,24,0.35)` | Behind sheets and dialogs |

There is no "danger" colour: red would sit too close to the first person's terracotta. Destructive buttons use the ink button and say exactly what they do.

## 2. Which ticket builds what

| Screens | Ticket |
|---|---|
| Shared parts: sheet, dialog, banner, switch, setting row, loading (22), server problem (25), offline banner (23) | 04 |
| 7 Pair, 8 Pair before they join, 11 to 13 invites, 27 left column | 07 |
| 1 link detail, 18 deleting a link, 23 unsent link, 24 no preview, 26 adding on a computer | 10 |
| Notes in 1 | 12 |
| 14 sharing from another app, 15 sharing on iPhone | 13 |
| 9 notifications, 10 asking, 27 right column | 14 |
| 4 Saved, and the Save button in 1 | 15 |
| 5 Tags, 17 editing tags, and the tags in 1 | 16 |
| 2, 3, 6 search, 16 choosing a filter | 17 |
| 19 leaving, 20 after the other person leaves, 21 deleting an account | 18 |

A ticket leaves out the parts that belong to a later one. It does not show buttons that do nothing.

## 3. Rules for every screen

- **Phone and computer:** below 900px the phone layout, from 900px three panes, as in UI v2. A bottom sheet on a phone is a centered dialog on a computer. A full page on a phone (9, 15, 19, 21) opens beside the navigation rail on a computer, at most 560px wide. The Pair page (27) shows 7 and 9 together.
- **Touch:** everything that can be tapped is at least 44px in both directions, including icons.
- **Sheets and dialogs:** focus moves in, stays in, and returns to where it was. Escape, the scrim, the browser's Back button and dragging down all close them. When a sheet asks about something destructive, focus starts on the safe button.
- **Icons without text** have a name for screen readers. Decorative pictures have an empty one.
- **While something is being sent,** its button is disabled and keeps its label. If it fails, the text stays, and one sentence under the button says what happened.
- **Long content:** link titles take at most two lines in lists. Names, space names, tags and addresses are cut with an ellipsis on one line. Nothing scrolls sideways at 320px.
- **Text:** all of it is in the message file. The copy rules of UI v2 apply.
- **Reduced motion:** no sliding sheets and no moving placeholders.

## 4. Daily screens

**1. Link detail.** Opening it marks the link as seen. "Open in YouTube" for known sites, otherwise "Open link". Save becomes "Saved" with a filled bookmark. The sender's note comes first, then the other person's. The person's own note has Edit; without one it is an "Add your note" field. Editing happens in place, with Save and Cancel. Saving an empty note deletes it. "Ardi saved this too" shows only when true. For links the person sent, a ⋯ button at the top right opens the sheet in 18.

Tapping a tag opens its links. "Add tag" opens a field in place with tags used before.

**2, 3, 6. Search.** Covers title, note and domain. Results update while typing and show the number of links. The matching words are marked in titles and notes. The two filters are the sender and the type (16), and they work without any words too. The query and filters are in the address, so Back returns to the same results. With no match, the text names the words and filters in use. If other links match without the filters, it says how many and offers to show them; if none do, there is no button.

**4. Saved.** Only the person's own list, newest saved first. The bookmark removes a link from the list at once and stays in place, empty, until the page is left, so a mistaken tap can be undone.

**5, 17. Tags.** Sorted by number of links, then by name. Tapping one shows its links in feed rows, with the tag as the title and a back arrow. Edit turns the list into fields. A rename is saved when leaving the field; a name that already exists is refused with "You already have a tag called travel". The bin asks first: "Delete the tag travel?", "14 links lose this tag. The links stay.", buttons "Delete tag" and "Keep it".

## 5. Your space

**7. Pair.** The ring around each initial is that person's colour. Rename turns the name into a field in place. "Share from your phone" shows only on phones.

**8. Before they join.** The code is shown in two groups of three. "Make a new code" replaces it at once and says "The old code no longer works". An expired code is not shown; the box then has only "Make a new code". "Share invite" uses the phone's share menu, and is left out where there is none. "Leave this space" appears here once the space has links, because that person cannot join another space without leaving.

**9. Notifications.** Switches save at once. The From and Until rows show only while quiet hours are on, and start at 22:00 and 07:00. The timezone comes from the device. Other states, each replacing the two switches:

| Situation | Text |
|---|---|
| Not asked yet | "Notifications are off on this device", button "Turn on notifications" |
| Blocked in the browser | "Your browser is blocking notifications from ThreadLink. Allow them in the browser's settings for this site." |
| iPhone, not on the Home Screen | "On iPhone, notifications work after you add ThreadLink to your Home Screen. Tap Share in Safari, then Add to Home Screen." |

**10. Asking.** Once, after the person has sent or opened their first link. "Turn on notifications" then opens the browser's own question. After "Not now" it never appears by itself again; screen 9 still offers it. On an iPhone where notifications cannot work yet, it is not shown.

## 6. Invites

**11. Opening an invite.** Shows the inviter's first name. If the space has a name, a line under the heading says "Space: Weekend plans". Someone already signed in sees the button "Join" instead of Google.

**12. No longer works.** The same page for an unknown, expired, replaced or used code, so it gives nothing away. After too many tries: "Too many tries. Wait a minute and try again."

**13. Already in a space.** "How leaving works" opens 19. Variants:
- Opening an invite to the space they are already in goes straight to the feed.
- Alone in a space that has links: "You already have a space with links in it", "You can be in one space at a time. To join Ardi, leave your space first, then open this invite again."

Screen 11 and the sign-in page have a small line under the button with links to the privacy page and the terms.

## 7. Adding and sharing

**14. Sharing from another app.** The same form as the add-link sheet, as a full page. After Send it shows the feed with the new link on top. If the shared text has no link: "There's no link in what you shared", with an empty URL field.

**15. Sharing on iPhone.** The page is `/help/sharing` and shows the steps for the phone in use. On Android it says how to install ThreadLink, because only installed apps appear in the Share menu there. The iPhone steps are checked on a real iPhone when the Shortcut exists.

**While alone in a space,** the title is "Add a link", the note label is "Note, optional", and other texts say "they" instead of a name.

## 8. Leaving and deleting

**18. Deleting a link.** Only for links the person sent. Afterwards the feed shows, without the link.

**19. Leaving.** The texts depend on who is left:
- Two people: as drawn.
- Alone, or the other person has already left: "Leave this space?", "Every link and note in it is deleted. This can't be undone."

Afterwards the person is at "Name your space".

**20. After the other person leaves.** The space is read-only, so these are gone: the paste field, Save, Add tag, tag Edit, Rename, adding or editing notes, the invite, and notification settings. Still there: reading, search, the saved list, deleting your own links and notes, leaving, logging out, deleting the account. Opening a link does not try to mark it as seen. The banner stays on the feed and cannot be closed.

**21. Deleting an account.** The button works once the word is typed; capitals do not matter. The word is in the message file. Without another person in the space, the lines leave out their name. Afterwards the person is signed out and sees the sign-in page with "Your account is deleted".

## 9. Waiting and problems

**22. Loading.** Placeholders appear only after 300 milliseconds. Data already on screen stays while it refreshes.

**23. No connection.** The banner goes away by itself. A link that could not be sent stays on top of the feed, only on that device, with "Not sent yet". It is sent again when the connection returns, with the same ID, so it never arrives twice. Beside "Try again" there is "Remove". Logging out deletes unsent links from the device, after asking.

**24. No picture or title.** The tile shows the first letter of the domain. The title is the type and the domain, "Reel on instagram.com", or only the domain. A picture that fails to load gets the same tile.

**25. ThreadLink isn't answering.** Only when there is nothing to show. If links are already on screen, they stay, with the banner "Couldn't check for new links". It never shows an error code.

**Sign-in ended.** The sign-in page says "You were signed out. Sign in to continue", and then returns to the page the person was on.

**A link or page that is gone or not theirs:** "This link isn't here anymore", button "Go to the feed". The same text in both cases.

## 10. Empty lists

| Where | Text |
|---|---|
| Unseen | "You've seen everything" |
| Saved | "Nothing saved yet", "Tap Save on a link to keep it here. Only you see this list." |
| Tags | "No tags yet", "Add one when you send a link, or later on the link itself." |

The empty feed is in UI v2.

## 11. Approved, and calls made while writing

The maintainer approved the 27 screens as drawn. These details are not in the pictures and were decided while writing this down:
- Asking before a tag is deleted, and refusing a tag name that already exists.
- "Remove" beside "Try again" on an unsent link.
- "Leave this space" for a person who is alone in a space with links.
- Privacy and terms links on the sign-in and invite pages.
- What a read-only space hides.
- The wording for people who are alone, for blocked notifications, for empty lists and for a missing link.
- One help page for sharing on both kinds of phone.

## 12. Left to the builder

Component structure, how long typing pauses before a search, animation timing, and exact spacing, as long as it matches the mockups at 390px and 1260px.
