> **Historical document.** It records the plan or review as of its date, not the app today. See [README.md](../README.md) and [PROGRESS.md](../PROGRESS.md).

# Intendance redesign: review and plan

Status: **approved 2026-12-29** with the defaults of section 3. Step 0 done (Phase 6 committed). Step 1 built and tested, see section 5.

## 1. What exists today (Phase 6, uncommitted)

Kept: integer quantities with measures, one record per shared item, movement written with every stock change and verified by rules, offers and loans needing both sides, live updates, archive instead of delete.

Missing or weak against the new brief:

| Gap | Consequence |
|---|---|
| No date-based reservations | A walk-up loan can take what was promised for a camp |
| Offers hold nothing | The same stock can be offered twice; only acceptance checks it |
| No operation id | A resent or double-submitted entry can be recorded twice |
| Return date optional | Nothing can be overdue or planned around |
| One item type | Consumables and reusable equipment behave the same |
| History lacks activity, resulting figures, person's name | No group-wide or filtered history |
| Checks do not correct stock | Verification is only a note |
| Unit leaders list only own and group items | Others' equipment cannot be chosen |
| Camps and activities module not built (Phase 7) | Nothing to integrate with yet |

Data migration: none needed. No Firebase project and no real data exist; only the seed changes.

## 2. What the free tier can and cannot enforce

Rules allow 10 document lookups per write, 20 per transaction, 1,000 expressions per request, no loops and no queries ([quotas](https://firebase.google.com/docs/firestore/quotas)). No server code (Cloud Functions need Blaze). Cloud Storage needs Blaze ([FAQ](https://firebase.google.com/docs/storage/faqs-storage-changes-announced-sept-2024)).

| Requirement | Approach | Limit |
|---|---|---|
| No overlapping over-allocation | One booking calendar per item: day number to quantity booked. Rules check each day of a booking against total minus unusable, written out day by day. Walk-up loans book days too | Bookings of at most 21 days (measured, section 5) |
| Never lend what is not there | Checkout also checks physical availability, as today | None |
| Overdue loans | Stock stays unavailable until return is confirmed; later bookings are shown "at risk" | Rules cannot refuse a future booking because an earlier loan is late |
| Damage or loss after a booking | Booking is flagged "shortage" for the leader to resolve | It cannot be prevented or reassigned automatically |
| Idempotency | The form creates the operation id; rules accept each id once | None |
| Batch checkout and return | One transaction per line, each safe to retry | Not all-or-nothing; failed lines are listed |
| Connection lost | Transactions fail visibly and can be retried | No offline stock operations |
| Notifications | Worked out from live data, in the app | No email or push; seen when the app is opened |
| Photos | Compressed in the browser (about 40 KB), stored in Firestore, one per item | One small photo |
| Truthfulness | Each entry is attributed and permanent | Rules cannot know a leader counted correctly |

If the calendar prototype fails, the fallback is shorter bookings or per-day documents with weaker checking. It comes back to the owner before anything is built on it.

## 3. Changes proposed to the brief or to earlier decisions

1. **Requests.** The design agreed earlier starts from a free-text need; the brief asks for a request naming equipment. Proposal: one form that does both. Pick a listed item (goes to its owner) or type anything (goes to the units chosen). Other units see only items their owner marked "can be lent".
2. **Approval.** Own and shared items: none. Group stock: none unless the item is marked "needs approval", then the Chef de Groupe approves and confirms the return. Otherwise the borrower records the return, as today.
3. **Approvers.** The owning units' leaders and the Chef de Groupe. No separate list of named approvers.
4. **Valuable equipment.** One record per object (quantity 1, its own code and history) instead of asset lists inside a quantity record.
5. **Activities.** Build the core now (title, dates, place, units, materials). Registration, consent and fees stay in Phase 7.
6. **Meetings** use the existing attendance sheets; a materials list can be attached to one.
7. **CP / Sizainier** stays limited to viewing and checking.

## 4. Phases

Each ends with tests, a browser check, `PROGRESS.md` updated, and a go-ahead.

| Step | Content | Exit test |
|---|---|---|
| 0 | Commit Phase 6 as the baseline | Clean tree |
| 1 | Booking calendar prototype, operation ids | Simultaneous and overlapping bookings refused by rules alone |
| 2 | Item types, condition, lending settings, unique items, photo; item page; history page with filters | Individual history correct after rename, transfer, archive |
| 3 | Requests, partial approval, reservations, collection, returns, overdue, notifications | Partial return, damaged, missing, overdue, duplicate submit |
| 4 | Stock verification with corrections; quick actions on the dashboard | Correction while equipment is out |
| 5 | Activities core and materials lists: reserve, departure, return, cancel, reuse | Cancel releases only unused bookings |
| 6 | Mobile, French/English, full security matrix | The brief's test list |

Global settings (categories, approval defaults, photos on or off) go into `/admin` with the step that introduces them.

## 5. Step 1 results (2026-12-29)

- **The calendar works.** Rules alone refuse over-booking, a booking without its calendar entry (and the reverse), extra or missing days, and emptying the calendar. Simultaneous bookings cannot exceed stock.
- **Length limit.** 31 days exceeds the 1,000-expression limit; 25 fit, 28 do not. Set to **21** to leave room for the lending checks of step 3. Longer needs are two bookings. Any rule added to bookings must keep the longest-booking test passing.
- **Repeat safety.** Every stock entry carries an operation id (`src/data/inventoryOps.ts`); the screens keep it until the entry succeeds. A retry after leaving the screen is a new entry.
- **Not yet done:** no reservation screen; walk-up loans and offers do not book days; no partial release; no "shortage" flag after damage. All belong to step 3.

## 6. Step 2 results (2026-12-29)

- Two item types (reusable, consumable). "Used" is for consumables, "repaired" for equipment; "missing" for both. The type cannot change afterwards.
- A marked object (number or marking) is a record of its own with quantity 1.
- Fields: condition (good, worn, to replace), person responsible (free text: leaders cannot read other accounts).
- One photo per item, compressed in the browser, in `inventory/{item}/photo/main`. `/admin` can switch photos off.
- History entries keep the item's name, owners, resulting figures and the person's name, all checked by rules. Renames, transfers, location, condition and archiving are recorded with before and after. History page reads the latest 300 entries.
- **Moved to step 3:** lending settings ("can be lent", "needs approval"), which have no effect until requests can name an item.
- Not verified: the collection-group indexes (the emulator does not require them).

## 7. Step 3 results (2026-12-29)

- Every reservation and loan of a listed item holds its days in the item's calendar, checked by rules. The separate booking records of step 1 are gone. All operations fit the rule limit at 21 days.
- A request names a listed item (its owners reserve all, part or nothing; one answer per request) or describes a need (offer, then acceptance). Then: reserved, handed over, returned in parts, or cancelled.
- "Can be lent" (units' items) and "needs approval" (group stock) are item settings. Taking now requires a return date.
- In-app reminders (`src/inventory/notices.ts`) on the dashboard and the inventory page.
- Not built: flagging later reservations as "at risk" when a loan is overdue; a shortage is shown on the item page only; reminders have no read state (answers show for 7 days); no `/admin` default for the approval settings.
- App-only check (not rules): archiving a reserved item.

## 8. Steps 4 to 6 results (2026-12-29)

- Step 4: stock check page (`/inventory/verify`) with attributed `correct` movements, refused if the figures changed meanwhile; quick update on the dashboard.
- Step 5: activities (the events module) with a materials list. Own, shared and free group equipment is reserved; other equipment is requested; lines in words are "to bring". Hand over, return all, cancel, and copying a previous list. The list itself never changes stock.
- Step 6: phone width (375px) without overflow, French and English, access refused to signed-out, disabled and unapproved accounts.
- Still open: activity registration, consent and fees (Phase 7); late returns do not flag later reservations; editing an activity's title or dates; photos from a real phone camera and the real database indexes are untested until a Firebase project exists.

