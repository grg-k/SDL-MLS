> **Historical document.** It records the plan or review as of its date, not the app today. See [README.md](../README.md) and [PROGRESS.md](../PROGRESS.md).

# Activities redesign: review and plan

Status: **built 2026-12-29** (all eight stages; see PROGRESS.md). Approved the same day with the choices below. Phases 7 and 8 committed and merged (61 unit, 152 permission tests).

## 1. What exists (Phase 7, uncommitted)

Checked 2026-12-29: typecheck passes, 59 unit tests and 148 permission tests pass.

| Existing | Decision |
|---|---|
| `activities/{id}`: title, one unit or whole group, dates, place, state, capacity | Extend. Same documents and ids |
| Materials lines; reservation or request id is `{activityId}_{lineKey}` | Keep the id scheme, so current reservations stay linked |
| Inventory calendar, loans, needs, returns (`inventoryOps.ts`) | Reuse unchanged. No second stock system |
| `registrations`, `private` (consent, USD and LBP dues), append-only `payments` | Reuse unchanged. The budget reads them and never copies them |
| Attendance sheets | Reuse; add an optional activity id |
| Catalogues and `/admin` draft/publish, `platformAssets` images | Reuse for categories, types, cover images |
| `Activities.tsx` (all activities as stacked cards) | Replaced by planner and workspace, removed only once both work |
| `EventDetail.tsx` | Becomes the Participants tab |

Not built in Phase 7 and included here: editing title, dates and capacity; payment history; waiting-list promotion; attendance link; dashboard registration widgets; printable lists.

No real data exists (no Firebase project). Old values are read with defaults (`planned` to "in preparation", `done` to "completed"), so no migration script is needed.

## 2. Layout

**Planner (`/events`)**
- Top: scout year, unit, "New activity", "Duplicate".
- Category tabs: All, Camps, Réunions, Sorties.
- "In preparation" first, then "Coming", as a timeline by month. Camps are large cards with a cover image and preparation bar; meetings are one-line rows.
- List or calendar switch; search and status filter. Past years and archived activities sit behind the year selector.

**Workspace (`/events/:id`)**
- Header: name, type, dates, place, unit, status, progress, Drive folder.
- Tabs, only those switched on: Overview, Programme, Materials, Budget, Menu, Participants, Documents, Tasks, Bilan.
- On phones the tabs scroll sideways and the header collapses to name and status.

## 3. Data changes

| Where | Change |
|---|---|
| `activities/{id}` | Add `typeId`, `subUnitId`, `sections` (on/off and "ready"), `driveUrl`, `archived`, `sourceId`, `leads`. Status: draft, preparation, scheduled, completed, cancelled. "Ongoing" comes from the dates; scout year (from 1 September) from the start date |
| `activities/{id}/programme/{entryId}` | day, start, end, type, title, description, leads, place, equipment, documents, notes, order |
| `.../budget/{lineId}` | expense or other income, category, currency, estimated, actual, responsible, document link |
| `.../meals/{mealId}` | day, meal type, dish, people, ingredients (quantity per person, unit cost, currency, stock item) |
| `.../documents/{docId}` | title, Drive link, category, section, description |
| `.../tasks/{taskId}` | title, assignee, deadline, done, section |
| `.../review/bilan` | feedback, what worked, problems, recommendations |
| `activityTypes`, `activityTemplates` | owner-written in `/admin` |
| `directory/{uid}` | leader display name and units, so a task can be assigned |
| `sessions/{id}` | optional `activityId` |

One document per entry, so the rules can check each one and two leaders do not overwrite each other. Indexes are added for year and unit queries.

## 4. Rules of single truth

- **Fees:** only in the registration records. Budget income = those totals plus other income lines.
- **Menu cost:** computed from the menu and shown in the budget as one "food estimate" line. It is never stored as an expense. Purchases are entered as actual expenses.
- **Stock:** programme and menu produce requirements only. Reusable equipment needed by several entries counts once, at the highest quantity needed at the same time; consumables add up. Stock changes only on reservation, hand-over, use or return.
- **Currencies:** USD and LBP are separate columns everywhere; never converted.
- **Duplication:** copies programme, budget estimates, menu, materials, document links (marked "reused, same file"), tasks (unticked) and notes. Never registrations, consent, payments, actuals, attendance, loans or consumption. Dates move with the new start date. The copy keeps a link to the source and its Bilan.

## 5. Access

| | Chef de Groupe, owner | Chef d'unité | CP / Sizainier |
|---|---|---|---|
| Own unit's activity | Full | Full | View |
| Own sous-unité's activity | Full | Full | Edit programme, materials list, documents, tasks |
| Group-wide activity | Full | View; own members' registrations and fees | View |
| Budget, consent, fees | Full | Own unit | Never |
| Types, templates, categories, covers | Owner only, in `/admin` | No | No |

## 6. Risks

1. **The rules cannot search.** Overlapping programme entries and double-assigned leaders are warned about by the app, not refused by the database. Invalid times are refused.
2. **Names of leaders.** Assigning tasks needs a directory that lets approved leaders see each other's names, which they cannot today.
3. **Progress.** Counting every section for every card would use many free reads. Instead a leader marks a section "ready", and progress is ready sections over required ones.
4. **Reservations** last at most 21 days, and overdue loans still do not block new ones (open audit item).
5. **Permission rules** grow a lot; every new collection gets allow and deny tests.
6. **Drive.** V1 stores links only and accepts `drive.google.com` and `docs.google.com` addresses; Google's own sharing decides who can open them. Automatic folder creation needs extra Google sign-in permissions and setup, and copying your existing templates may not work with the narrow permission. Postponed until a real project exists.

## 7. Stages

Each ends with tests, a browser check and `PROGRESS.md` updated.

| # | Content |
|---|---|
| 1 | Data model, types, fast creation, planner, workspace shell with Overview and Documents; current materials and participants moved into tabs |
| 2 | Duplication with preview, and templates (extended by each later stage) |
| 3 | Programme, and equipment from programme entries |
| 4 | Budget, including fees |
| 5 | Menu and shopping list |
| 6 | Participants: attendance link, printable lists, waiting list |
| 7 | Tasks, leader directory, dashboard |
| 8 | Bilan, calendar view, archive, `/admin` polish, full regression; remove the old screens |
