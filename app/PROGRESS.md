# Project progress

Read this first, then `docs/IMPLEMENTATION_PLAN.md`. The original handoff is in `../SDL-MLS/Groupe-Mont-La-Salle-Design/` (outside this repository).

## Current state (2026-12-29)

Phases 0 and 2 to 10 are built and tested on local emulators. **Nothing is deployed. Next: the owner's review, then a preview release (docs/RELEASE.md).**
Owner decision (2026-12-28): no publishing until the platform is finished and tested locally. Phase 1 moves to just before release.
Nothing is deployed. No Firebase project exists. No real data. Phases 0, 2 and 3 are committed; Phases 4, 5 and 6 are committed. There is no remote.

**Audit, 2026-12-29:** see docs/AUDIT.md (fixes, open points, what is unverified). 140 permission and 59 unit tests. Overdue loans still do not block reservations (open decision).

## Approved decisions

1. Firebase Spark, Firestore region `eur3`. No billing account, ever, without a new decision.
2. Only the platform owner appoints or removes a Chef de Groupe. What each profile may do: see “Profile types” below (approved 2026-12-30).
3. Attendance is one sheet document per session.
4. Brand colours measured from the logos: `#004990`, `#0E8644`, `#FCBA04`, `#E31C24`.
5. Sign-in: Google and verified email/password; access by invitation or approval.
6. Scout terms are never translated, in labels or inside English sentences: Chef / Cheftaine de Groupe, Chef / Cheftaine d’unité, CP / Sizainier, Unité, Sous-unité, Meute, Troupe, Clan, Sizaine, Patrouille, Équipe.

Do not deploy or publish without the owner's approval. Never run git commands against the home folder repository.

## Commands (run in `app/`)

| Command | Does |
|---|---|
| `npm run local` | **Use this to test**: emulators, fictional accounts and the app on http://localhost:5173. Data resets on each start |
| `npm run dev` | App only (sign-in needs the emulators) |
| `npm test` | Unit tests |
| `npm run test:rules` | Firestore rules tests (stop `npm run local` first: same ports) |
| `npm run emulators` | Auth and Firestore emulators with UI |
| `npm run build` | Typecheck and production build |

## Phases

| Phase | Status |
|---|---|
| 0. Foundation | Done |
| 1. Deployment check | Deferred until before release |
| 2. Auth and rules | Done |
| 3. Config and `/admin` core | Done |
| 4. Units and members | Done |
| 5. Attendance | Done |
| 6. Inventory | Done |
| 7. Events | Done; redesigned (docs/ACTIVITIES_PLAN.md) |
| 8. Progression and dashboard | Done |
| 9. Admin data and backups | Done |
| 10. Hardening and release | Hardening done; release waits for approval |

## Phase 0 results

- Typecheck and build pass. 16 unit tests and 8 rules tests pass.
- Checked in the browser: mobile layout and menu, 1280px desktop layout, sign-in page, no console errors.
- Built: app shell, all routes as placeholders, FR/EN, theme variables, validated site config with safe fallback, separate lazy-loaded `/admin`, deny-all rules, hosting config.
- `/admin` and every page are **open** in this build. Access control arrives in Phase 2; do not put data in before then.

## Phase 2 results

- Typecheck and build pass. 32 unit tests and 34 rules tests pass.
- Checked in the browser: all six fictional accounts; register, verify, approve; invitation claim; disabling a signed-in user takes effect at once.
- Built: Google and email sign-in, verification and reset, pending/disabled screens, roles, invitations, account page, access management (`/group` and `/admin/access`), role rules, owner setup guide (`docs/OWNER_SETUP.md`), Content Security Policy.
- Group id is fixed to `mls` (`src/auth/model.ts` and `firestore.rules`).
- Units and sub-units are seeded locally; editing them is Phase 4.
- Not verified until a real project exists: real Google popup, real emails, the Content Security Policy.

## Phase 3 results

- Typecheck and build pass. 38 unit tests and 57 rules tests pass.
- Checked in the browser: draft, preview, publish, rollback, colour change, light sidebar, per-role menu hiding, wording override, image upload, published brand on the sign-in page.
- `/admin` has: appearance, navigation, media, content and catalogues, version history. Organization and data screens are Phase 9, as is backup export.
- The config shape differs from the handoff's `site-config.example.json`: dashboard and navigation are id lists, so the rules can allowlist them.
- Publishing is refused if another version was published since the draft began. Rollback publishes the old settings as a new version.
- Catalogues save immediately (no draft); entries are retired, not deleted. A new real project starts empty: use "Load starter values".
- Rules allow the owner only to edit settings and catalogues.
- Rules check names, shapes and allowed ids, not text overrides entry by entry; the app validates those and falls back to defaults.
- Catalogue entries are not yet used by any module (Phases 4 to 8).

## Phase 4 results

- Typecheck and build pass. 47 unit tests and 69 rules tests pass.
- Checked in the browser: scope per role, add, move, history, notes, archive, CSV import preview and import, units.
- Built: members list and profile, transfers, leader notes, CSV import and export, units and sub-units (`/group`, `/admin/organization`), 40 fictional members in the seed.
- Attendance records sheets must keep the unit and sub-unit of the day (members can move).
- `memberDetails` holds notes only; access follows the member's current unit.
- The member list loads the whole scope (no pagination): fine for one group, revisit if it passes a few hundred.
- A unit leader can move members only between their own units; other moves need the group leader.
- A move to a new unit does not check for open records elsewhere (to revisit in Phases 5 to 7).
- Three branches, fixed in code and rules (`src/members/branches.ts`, `firestore.rules`): Meute (8–12, Sizaine), Troupe (12–17, Patrouille), Clan (17+, Équipe). They are not editable catalogs.
- Unit and sub-unit names start with their kind ("Troupe Mousquetaires", "Meute Bagheera", "Patrouille Aigles").
- Each unit is all boys or all girls (`sex` on the unit, not on members). A blue ♂ or pink ♀ icon, never the words, shown only to people who see several units.
- Member names by branch, same in both languages: Louveteau / Louvette, Éclaireur / Éclaireuse, Routier / Pionnière.
- Only the group leader can move someone between a boys' and a girls' unit, after a confirmation.
- Ages are shown for information only: members have no birth date, so nothing is checked against them.
- After these changes: typecheck and build pass, 50 unit tests and 75 rules tests pass.

## Phase 5 results

- Typecheck and build pass. 56 unit tests and 82 rules tests pass (a 40-member sheet is one write).
- Checked in the browser: unit leader creates, marks, finalises; history, rates, dashboard; CP creates and saves a patrouille sheet and cannot open a unit sheet.
- One document per meeting in `groups/mls/sessions`, with the roster and each name and sous-unité as they were that day.
- Rate: (present + late) / (present + late + absent). Excused, unmarked and drafts are left out. To confirm with the group.
- Finalised sheets are read-only; a unit leader or above can reopen one. Only drafts can be deleted, not by a CP.
- A CP / Sizainier sees only the sheets of their own sous-unité, not whole-unit meetings (as in the access table of the handoff).
- Rules cannot check each record or that roster ids belong to the unit; the app treats unexpected values as unmarked.
- Saving is refused if someone else saved the sheet since it was opened. No offline saving: unsaved marks are lost if the tab closes (there is a warning).
- `firestore.indexes.json` holds the indexes scoped queries need; deploy them with the rules.
- Not built: event link (Phase 7), attendance CSV export.

## Phase 6 results

- Typecheck and build pass. 56 unit tests and 105 rules tests pass, including simultaneous loans and returns and writes made around the app.
- Checked in the browser (French): three tabs, offer accepted, unlisted request answered partly, return into stock.
- Collections in `groups/mls`: `inventory/{item}` (with `moves`, `checks`), `needs`, `loans`. A listed item's quantity only changes with a movement written in the same transaction, verified by the rules. `src/data/inventoryOps.ts` is used by both the app and the rules tests.

Design agreed with the owner (2026-12-29), replacing parts of the handoff model:

- Stock one can use (own unit, shared, group) never needs a request. Unit leaders take group stock directly; it is recorded under their unit.
- Borrowing starts from a need ("Nous avons besoin de…"): free text, quantity, measure, dates, one unit or all. Another unit offers (optionally from a listed item) or declines; the borrower accepts. Flagged until the owners confirm the return (group stock: the borrower records it).
- Unit leaders list only their units' and the group's equipment. The rules allow opening another item by id, which accepting an offer needs.
- Quick log: added, used, damaged, repaired, thrown away. Measures: pieces, boxes, packs, kg, L, m, stored as whole thousandths. Optional expiry (earliest kept). Damaged counted separately.
- Wording: "Emprunté / Borrowed"; offers and loans are sentences naming the unit and the item. List and item screens follow the database live.
- The Chef de Groupe can hand out anything and answer for any unit.
- CP / Sizainier see their unit's equipment and record checks, without changing stock.
- Not built: printable reports, notifications (the Emprunts tab shows a count).

## Phase 8 results (branch `phase-8-progression`, built alongside Phase 7)

- Typecheck and build pass. 61 unit tests and 144 rules tests pass on this branch (before merging Phase 7).
- Checked in the browser (French): unit leader, CP and owner; recording an award; limiting a milestone to one branch; dashboard unit filter; a profile at phone width.
- Progression: one document per member (`groups/mls/progression/{memberId}`), one entry changed per write, checked by rules. Read and written by those who lead the member's current unit; a CP reads their sous-unité only.
- This replaces the handoff's one document per record. Each entry keeps the unit and sous-unité of the day it was last changed.
- Branch applicability is set per entry in `/admin/content`. Nothing is restricted by default: the group has to say which milestones belong to which branch. Rules do not enforce it.
- Dashboard: unit filter, active members (counted on the server), upcoming activities (not for a CP). "Registrations" still shows no data: it needs Phase 7. Stock alerts ignore the unit filter.
- Charts are CSS bars; Recharts was not added.
- Reads per page were not measured. Estimate from the code with the 40 fictional members: dashboard about 40, progression about 65.

## Intendance redesign

Plan and results: `docs/INVENTORY_PLAN.md` (approved 2026-12-29). It comes before Phase 7, and step 5 builds the core of activities.
Steps 1 (reservation calendar, repeat-safe entries) and 2 (item types, photos, history) are built: 124 rules tests and 56 unit tests pass. Step 3 (requests, reservations, returns, reminders) is built. Steps 4 (stock checks, quick actions) and 5 (activities with materials lists) are built. Step 6 (mobile, language and access checks) is done: **the Intendance redesign is complete.** Open points are in docs/INVENTORY_PLAN.md section 8.

## Known issues and follow-ups

- `firebase-tools` is pinned to 15 because 16 requires Java 25. Upgrading means installing JDK 25.
- `npm audit`: 7 moderate findings in development tools only; 0 in shipped dependencies. Recheck at each phase.
- A pending request cannot be rejected, only ignored (or approved then disabled).
- Rules check the shape of a role's scope, not that each unit id exists.
- The audit log is recorded but has no screen yet (Phase 9).
- Main bundle is about 320 KB gzipped, mostly Firebase. Fine for the 360 MB/day hosting limit; split it in Phase 10.
- UI texts are bundled dictionaries; owner overrides arrive with config in Phase 3.
- Recharts and Playwright are added when first needed (Phase 8 and Phase 10).
- TypeScript 7 is in use; if editor tooling misbehaves, pin 6.

## Phase 7: registration, consent and fees (2026-12-29)

Built: activities for one unit or the whole group, optional capacity with a waiting list, `/events/:id` with registration, parental consent, separate USD and LBP amounts due, payments and refunds, totals and CSV export. CP see activities and the number registered only. Data: `activities/{id}/registrations/{memberId}`, `activities/{id}/private/{memberId}` and its append-only `payments`. 148 permission and 59 unit tests; checked in the emulators at 375px.

Not built yet (in the specification): event types, open/closed states, attendance link and check-in, PDF export. Also missing: editing title, dates or capacity; showing the payment history (it is recorded); automatic promotion from the waiting list; dashboard registration widgets.

## Activities redesign (docs/ACTIVITIES_PLAN.md, approved 2026-12-29)

**All eight stages built (2026-12-29). Not deployed. Awaiting the owner's review.**

- Planner: scout year, unit, category, status, search, list or month calendar, archive; camps as cards with optional cover picture.
- Workspace tabs: Overview, Programme, Materials, Budget, Menu, Participants, Documents, Tasks, Bilan.
- Creation blank, from a template, or by duplicating a past activity with a preview. Copies keep the plan and estimates, never registrations, money paid, attendance, reservations or ticks.
- Programme flags overlaps and a leader in two places, and totals equipment needed. Budget keeps USD and LBP apart; fees come from registrations, food from the menu. Menu gives a shopping list.
- Participants: registration, waiting list, fees, consent, CSV, printable list, attendance sheet linked to the activity.
- Tasks with a leader and deadline, shown on that leader's dashboard. `/admin` > Activities: types, default sections, covers, templates. Extra categories, expense categories, entry and meal types are lists under `/admin` > Content.
- Access: a CP prepares programme, materials, documents and tasks of their own sous-unité's activity and never sees budget, menu or Bilan.

Verified: 70 unit and 165 permission tests (the latter need `--hookTimeout=60000` on a slow start), build. Browser check as unit leader, CP and owner; phone width on the new tabs.

Limits
- Programme entries are ordered by time; there is no manual reordering. The planner lists by stage, not as a monthly timeline (the calendar view covers months).
- Creating from a copy or template writes in several steps: if the connection drops, the activity exists with part of its content.
- Templates can be saved and deleted, not edited.
- Menu consumption and purchases are confirmed by hand in Inventory and the budget.
- Drive holds links only; automatic folder creation is postponed.
- Not tried in the browser: uploading a cover picture, the printed page, English on the new tabs.
- When a real project exists, deploy the rules and `firestore.indexes.json` together ("my tasks" needs the index).
- The rules are close to the 1,000-expression limit on activity writes: order cheap conditions first and keep the registration tests passing.

## Phase 9: admin data and backups (2026-12-29)

- `/admin/data`: download a full backup (owner only, recorded in the log), check a backup file, search members, equipment and activities (archived filter, CSV) with a link to each record, and the access and backup log.
- `/admin/releases`: free plan limits beside the settings history.
- Restore: `npm run restore -- file.json`, from a computer with administrator rights. The site rules were not loosened for it. See `docs/BACKUP.md`.
- `src/backup/format.ts` lists every saved collection; a unit test fails if the rules gain one that is missing.
- Exit test (`tests/rules/backup.test.ts`): export, empty the emulator, restore, export again, identical.
- 73 unit and 167 permission tests, build. Browser check as owner: backup of the seeded data (152 records, captured in the page rather than saved), search, log, phone width.

Not done: restore into a real project (none exists); exports for the Chef de Groupe and unit leaders beyond the existing CSV lists (there is no attendance CSV).

## Phase 10: hardening (2026-12-29)

Security, accessibility, mobile and load-size fixes: see the top of `docs/AUDIT.md`, which also lists what is still open and not verified. Runbook: `docs/RELEASE.md`. Exit condition (approval to publish) not met: not asked yet.

Added after the audit (2026-12-29): a warning when equipment is overdue, on the item page, the request and answer forms and activity materials (`lateOut` in `src/inventory/calendar.ts`). Browser check on the item page only, with a simulated figure.

## Accueil redesign (branch `accueil-redesign`, 2026-12-29, not committed or deployed)

- New Accueil (replaces the dashboard): photo header, announcement, next activity, next dates, "À faire", one "+ Ajouter" button, statistics closed by default. Sidebar regrouped; phone bottom bar.
- Shared calendar (`/calendar`): activities, task deadlines and loan returns are read from their own records; only standalone events are stored (`calendarEvents`). Announcements (`/announcements`), Mode Terrain, `/admin/home`, opt-in offline storage per device (My account).
- Photos for the group, units and announcements are in `groups/mls/pictures` (signed-in only, consent required), not in `platformAssets`, which is public.
- Checked: typecheck, 88 unit and 178 permission tests, build. Browser on the local app: Accueil as Chef de Groupe, unit leader and CP; Field Mode at phone width; create an announcement and an event; `/admin/home` loads.

Limits
- Announcement categories cannot be configured; two layout presets only; repeated events are edited as a whole series; reminders are in-app only; duplicate detection is in the app, not the rules.
- Deleting an announcement or replacing a photo leaves the old picture stored.
- Not tried: offline reload on a production build or real phone, photo upload, publishing `/admin/home` changes from the page.
- A running `npm run local` may keep older rules after `firestore.rules` changes (saves then fail with "Something went wrong"): restart it.
- To publish later, deploy the rules and `firestore.indexes.json` together with the site.

## UI redesign (branch `ui-redesign`, 2026-12-29, not merged or deployed)

- Presentation only: top bar with categorised menu (replaces the sidebar), design tokens in `src/theme/index.css`, new Accueil (photo header, urgent band, current or next activity, month calendar, news, responsibilities, figures, quick actions), restyled pages. No change to rules, indexes, data layer or dependencies.
- Field Mode no longer replaces the homepage during an activity: it opens at `/dashboard?field=1`.
- Unit and scout-year selectors are in the top bar (`?unit=`, `?year=`).
- New home section id `calendar`.
- Restore point before the redesign: tag `pre-ui-redesign`.
- Checked: typecheck, 91 unit and 178 permission tests, build; browser on the local app as Chef de Groupe, unit leader and CP, at 360 to 1440 px.

Not done or not checked: pinned desktop sidebar (not built); cover photo per activity (covers are per type or unit); photo uploads and header photo display; publishing `/admin/home`; print views; pending and disabled account screens; real phone; French and English reviewed on a sample of pages only.

## Ease-of-use pass (branch `ux-friendly`, 2026-12-30, not deployed)

- Self-hosted fonts (`@fontsource-variable` Atkinson Hyperlegible Next and Bricolage Grotesque), new depth, buttons, fields, tabs and screen transitions in `src/theme/index.css`.
- Computer: the menu is always visible. Phone: unchanged structure, bigger bottom bar.
- Home: "Que voulez-vous faire ?" with four large task buttons under the header.
- Confirmation message after saves and actions (`src/layout/toast.tsx`); show-password box on sign-in.
- My account rebuilt; the computer menu can be shrunk to icons (remembered per device); four-colour stripes removed.
- Profile picture on My account (`groups/mls/avatars/{uid}`, new rules: deploy them with the site; included in backups). The FR/EN switch is on My account and the signed-out screens only.
- Checked: typecheck, unit tests, build; browser as Chef de Groupe at 1280 and 375 px (home, members, stock, activities, taking attendance). Permission tests not rerun (no rules or data changes).

## Profile types (approved 2026-12-30, branch `ux-friendly`, not deployed)

E = view and change, V = view only.

| | Owner | Chef de Groupe | Chef / assistant d’unité | CP / Sizainier |
|---|---|---|---|---|
| Page layout | E | | | |
| Accounts | E all | E chiefs and assistants | Chef d’unité only: E CPs of own Unité | |
| Unités / sous-unités | | E Unités | E sous-unités | |
| Members | | V | E | E names in own sous-unité |
| Private leader notes | | | E | |
| Attendance | | V | E | E own sous-unité |
| Progression | | V | E | V own sous-unité |
| Unité activities and camps | | V | E | |
| Patrouille camps and days | | V | E | E own Patrouille (Troupe only) |
| Budgets and fees | | V | E | |
| Unité equipment | | V | E | V and stock checks |
| Patrouille equipment | | V | V | E |
| Group stock and loans | | E | borrow | |
| Announcements | | to chiefs and Unités, never CPs | to own Unité and CPs | V those sent to them |

- The Chef de Groupe also writes group-wide activities and may move a member to another Unité.
- The owner account sees the admin area and My account only.
- Deploy `firestore.rules` and `firestore.indexes.json` with the site.
- Checked: typecheck, 94 unit and 184 permission tests, build; browser as owner, Chef de Groupe, Chef d’unité, assistant and CP.

Decided 2026-12-30: who owns a piece of equipment is fixed when it is added; nobody can change it (lending is unaffected).

Open: the rules let CPs of one Unité read each other’s Patrouille equipment (the screens hide it); a CP given a task on a Unité activity can tick it but not open it.
- Lists are cut up by branche (Louveteaux, Louvettes, Éclaireurs, Éclaireuses, Routiers, Pionnières, MDG) for the Chef de Groupe and owner, and by sizaine / patrouille / équipe for Unité chiefs (`src/members/sections.ts`). Colours: Meute yellow, Troupe green, Clan red, MDG orange.
- The Chef de Groupe opens Members, Attendance and Progression as Unité cards (`src/members/UnitPicker.tsx`). The Unités page (`/group`) is one tree of collapsible cards: MDG, branche, Unité (chiefs, assistants), sizaine / patrouille (CP, members), with the edit buttons inside each card. The local seed has 8 Unités of 40 fictional members. The Chef de Groupe can search a name there to see the member's Unité and sizaine / patrouille. There is no button to retire or restore a Unité or sous-unité (not wanted by the owner).
- News leads the home page. One place per action: add buttons live in the home page's quick actions, navigation in the side menu only (no repeating tabs; /admin opens on accounts). After a save, the toast is joined by a yellow highlight of what changed (`src/layout/toast.tsx`); it is deliberately not an animation, so it shows with Windows animations off.
- Announcements are signed (authorUid / authorName / authorRole, checked by the rules), coloured by priority, listed oldest first, and may carry a `target` page of the site. A Unité's chiefs and assistants write to their CPs only. Any leader with access may now read another's profile picture. On a wide screen the home news takes half the width. Rules tests `reservations` fail just after local midnight (they mix local and UTC days); `TZ=UTC` passes.
- Announcement rows show only picture, name, date and message (priority = edge colour). The title is no longer typed: it is the start of the message. They disappear after a chosen time (default one week, also when none is stored), and nobody sees their own on the home page or in reminders. The pin option is gone, since the list is strictly by date.
