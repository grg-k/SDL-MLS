> **Historical document.** It records the plan or review as of its date, not the app today. See [README.md](../README.md) and [PROGRESS.md](../PROGRESS.md).

# Release audit, 2026-12-29 (Phase 10)

Scope: the whole app after Phase 9. Same method and limit: a self-review by the author of the code, not an outside audit.

**Recommendation: ready for a preview release with fictional data** ([RELEASE.md](RELEASE.md)). Not ready for real people until the preview checks pass and consent is settled.

## Fixed

| Priority | Problem | Fix |
|---|---|---|
| Medium | A CP could read activity templates, which hold budget estimates and menu prices. | Rule limited to unit leaders and the Chef de Groupe, with a test. |
| Medium | A unit could be retired while equipment, loans or accounts still pointed at it. | Refused, for sub-units with accounts too. |
| Medium | No sign when offline. A screen that failed to download left a blank page. | Offline notice; message with a reload button. |
| Low | Opening a module for the first time blanked the menu. No skip link, focus did not move between screens, the tab title never changed. | Fixed; Escape closes the phone menu. |
| Low | One status badge under 4.5:1 contrast, small links in stock history, English dates in US order. | Fixed. |
| Low | The "development build" banner would have shown on the published site. | Local builds only. |
| Low | Firebase was in the main file (about 1 MB). | Split: app 83 kB and Firebase 188 kB compressed. Unused text and code removed. |

Hosting headers gained Permissions-Policy, Cross-Origin-Opener-Policy, form-action and the reCAPTCHA sources for App Check (off until a key is set).

## Checked

74 unit and 167 permission tests, typecheck, production build, `npm audit` (0 findings), no secrets in git history, no test accounts in the built files, CSV formula injection (already handled). Browser at 375px as owner, unit leader and CP: overflow, unnamed controls, one heading per page, text contrast, console errors.

## Still open

| Priority | Problem |
|---|---|
| Medium | An overdue loan stops holding days after its return date. Since 2026-12-29 people are warned where they take, ask for, answer or plan it; nothing is blocked. The warning can miss some when a reservation for today is not yet collected. |
| Medium | Damage or loss can leave less than is reserved; warned on the item page only. |
| Medium | Any verified account can create a profile and use quota: turn on App Check. |
| Low | Attendance entries and activity lines are not validated one by one. Unsaved attendance is lost when leaving by the menu. Two ways to count stock. |

## Not verified

A real Firebase project (indexes, sign-in, security headers, App Check, quotas), real phones and cameras, Safari and Firefox, screen readers, lost connections in real use, many simultaneous users, restore into a real project.

---

# Audit, 2026-12-29 (everything built up to the Intendance redesign)

Scope: Phases 0 to 6 and the Intendance redesign. Method: reading rules, data layer and screens; permission and unit tests; production build; browser checks in the local emulators. Self-review by the author of the code, not an outside audit.

**Recommendation: ready to continue development (Phase 7). Not ready for real use:** nothing has run on a real Firebase project.

## Fixed

| # | Priority | Problem and cause | Files | Fix |
|---|---|---|---|---|
| 1 | High | A unit leader could close and block another unit's request by booking their own item under the request's id. The rule checked that a loan with that id appeared, not that it answered the request. | firestore.rules | The close needs the loan's `needId`; a request's id is reserved for its answer. Test fails without it. |
| 2 | High | Finishing an activity left its equipment reserved; cancelling marked it cancelled even if freeing failed. | Activities.tsx, inventoryOps.ts | Both free unused reservations and withdraw requests first, then change state. |
| 3 | High | A double press could add a member or unit twice; loading a starter list twice doubled it; a second attendance sheet for the same meeting counted twice. | MemberForm, Members, Units, catalogs.ts, Attendance | Busy guards, fixed ids for starter entries, a warning for a same name or same sheet. |
| 4 | Medium | Two leaders editing one activity list overwrote each other; "Add to the list" could be pressed twice. | data/activities.ts, Activities.tsx | Array add/remove writes; button disabled while saving. |
| 5 | Medium | A withdrawn request or cancelled reservation left its activity line stuck; the prepare button did nothing for it. | Activities.tsx | Shown as cancelled and removable. |
| 6 | Medium | Requests whose dates had passed still asked for an answer that was then refused. | Borrowing.tsx | Only the requester sees them, to withdraw. |
| 7 | Medium | A leader's loan screens read every loan ever made; old activities kept live listeners. | data/inventory.ts, firestore.indexes.json, Activities.tsx | Query current loans only; listeners for planned or recent activities only. |
| 8 | Medium | A load failure showed "no activity"; a malformed list line could break the page. | Activities.tsx, data/activities.ts | Error message; bad lines ignored. |
| 9 | Low | Free-quantity calculation written three times; panel style copied four times; unused type and text key; stale comments; hand-written path and date conversion; raw join date; no list of hosting settings; one large code file. | various, .env.example, App.tsx | Consolidated, removed, documented; pages load when opened. |

## Open

| Priority | Problem | Proposed solution |
|---|---|---|
| High | An overdue loan stops holding days after its return date, so others can reserve what is still out. Handing over is refused if it is not there. Rules cannot detect this. | Extend the hold when an overdue loan is seen, or warn on reserving. Needs a design decision. |
| Medium | Damage, use or loss can leave less than is reserved; the warning shows on the item page only. Archiving a reserved item is blocked by the app only. | Add the warning to reminders. |
| Medium | Offline, plain saves may wait without a message (not tested). | An offline banner. |
| Medium | Two ways to count stock: "Check" on the item page (records only) and "Check stock" (corrects). | Keep the first for CP only. Needs approval: removes a manager action. |
| Medium | Retiring a unit checks for members, not for its equipment, loans or leader accounts. | Check them too. |
| Medium | Dashboard widgets "active members", "registrations" and "upcoming activities" say "no data". | Phase 8. |
| Medium | Any verified Google or e-mail account can create a profile and appear as a pending request, using quota. | Turn on App Check at deployment (free). |
| Low | Attendance entries and activity lines are not validated one by one by the rules (no loops). A leader can write junk in their own scope. | Accepted. |
| Low | Unsaved attendance marks are lost when leaving by the menu. Item history loads without a limit. English dates use the US order. A check form keeps the figure from when it opened. Activity title and dates cannot be edited. | Later cleanup. |
| Low | Main file is still about 1 MB (317 kB compressed), mostly Firebase. | Split the vendor code if phones are slow. |
| Low | `npm audit`: 14 findings in firebase-tools, a development tool; 0 in what ships. The fix is a major upgrade. | Upgrade before release. |

## Checks and results

- Permission tests: 140 passed (two new groups for this audit). Unit tests: 59 passed. Typecheck and production build pass.
- Production files contain no test accounts; a search of tracked files found no keys or secrets.
- Browser at 375px, as Chef de Groupe and owner: dashboard, members, attendance, group, events, progression, inventory, account and /admin pages loaded without horizontal overflow or console errors; duplicate-member warning; reserve then finish an activity.

## Not verified

A real Firebase project (indexes, Google sign-in, security headers, quotas), real phones and cameras, Safari and Firefox, screen readers and contrast, lost connections, many simultaneous users, restore from backup.

## Changes to structure

No new dependency and no data migration. Two Firestore indexes added for loans. Rules: two tighter conditions. New: `.env.example`.
