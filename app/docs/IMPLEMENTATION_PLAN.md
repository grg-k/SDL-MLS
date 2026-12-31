> **Historical document.** It records the plan or review as of its date, not the app today. See [README.md](../README.md) and [PROGRESS.md](../PROGRESS.md).

# Groupe Mont La Salle: implementation plan

Status: **approved 2026-12-28**, all five defaults in section 7 accepted. Current state: see `../PROGRESS.md`.
Source files: `SDL-MLS/Groupe-Mont-La-Salle-Design/`.

## 1. Infrastructure

**Choice: Firebase Spark** (Auth, Firestore, classic Hosting). No billing account.

| Limit (official docs, read 2026-12-28) | Value | Effect here |
|---|---|---|
| Firestore reads / writes / deletes | 50K / 20K / 20K per day | Enough for one group if queries are paginated |
| Firestore storage, egress | 1 GiB, 10 GiB per month | Fine |
| Hosting storage, transfer | 10 GB, 360 MB per day | Lazy-load routes and charts; cache assets by hash |
| Password reset emails | 150 per day | Fine |
| Cloud Functions | Blaze only | No server code at all |
| Cloud Storage | Official pages disagree | Not used |
| Managed backups, restore, TTL | Billing required | We build export and restore |
| Firestore location | Permanent once chosen | Decide before project creation |

Sources: [pricing](https://firebase.google.com/pricing), [plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans), [Firestore quotas](https://firebase.google.com/docs/firestore/quotas), [Auth limits](https://firebase.google.com/docs/auth/limits), [redirect sign-in](https://firebase.google.com/docs/auth/web/redirect-best-practices), [locations](https://firebase.google.com/docs/firestore/locations).

Alternatives rejected:
- **Supabase free.** Postgres row-level security and constraints suit this data better, but free projects pause after a week of inactivity and have no automatic backups. A scout group has quiet weeks.
- **Cloudflare Workers + D1.** Generous limits, but permissions would live in our own server code and we would have to run authentication ourselves.
(Figures for these two come mainly from third-party summaries.)

**Location:** `eur3` or a single European region. The nearest region, `me-west1`, is in Tel Aviv, which is likely a legal and organisational problem for a Lebanese group.

## 2. Problems found in the handoff, and the fixes

### Must fix before building
1. **Bulk attendance would be denied.** One document per member, each validated with `get()` on the member, exceeds the rules limit of 20 lookups per batch.
   Fix: one sheet document per session holding a `records` map and a `rosterIds` snapshot. Rules check session scope and that record keys are within the roster. One write per save, one read per sheet, no duplicates possible. Cost: rules cannot validate each entry's value, so the client validates on write and tolerates bad values on read. CP/Sizainier sessions are per sub-unit.
2. **Config access contradicts itself.** `platformConfig/current` holds only public brand fields, while full versions are owner-only, so leaders could never read navigation or layout.
   Fix: `platformConfig/public` (anonymous read), `platformConfig/runtime` (approved users), drafts and versions (owner only). The app ships built-in defaults if config is missing or invalid.
3. **Two sources of truth for approval** (`users.status` and `access.enabled`). Fix: only the access document grants anything. Disabling it takes effect on the next request.
4. **Anyone can create an account.** Fix: require a verified email, allow a user to create only their own fixed-shape profile, and add invitations by email so unknown sign-ups stay inert.
5. **Field-level hiding does not exist in Firestore.** Keep the split documents (member vs. details, registration vs. private fees) and never put private fields in a document a CP can read.
6. **Counts across scopes.** A unit leader cannot read other units' registrations, so capacity ("32/40") needs a counter on the event, updated in the same transaction and checked by rules.
7. **Stock integrity.** Every change to `available` must come with a movement document in the same transaction, verified by rules with `getAfter()`.

### Security limits to accept or mitigate
- **Audit log** is written by the client. Rules can force actor and timestamp, and require an entry for role changes, but it is not a tamper-proof server log.
- **Platform owner** can read all data about minors. Require Google sign-in with 2-step verification for that account, enforced by provider in the rules.
- **Quota exhaustion** by anonymous traffic is possible. Add App Check (reCAPTCHA v3) if it needs no billing at setup time. It reduces abuse but does not eliminate it.
- **Backups** are manual JSON exports. A restore must be tested on the emulator before real data.
- **Minors' data** is stored abroad with Google. The group should confirm consent and its obligations (Lebanese Law 81/2018) before onboarding real people.

### Smaller changes
- Sign in with popup, or set `authDomain` to the hosting domain. The default redirect flow fails in Safari and Firefox.
- PDF through print stylesheets, not a PDF library: smaller, and Arabic names render correctly.
- CSV: UTF-8 with BOM, and escape leading `= + - @` to block spreadsheet formula injection.
- Poor signal at camps: unsaved attendance is lost if the tab closes, because private offline storage is off. V1 warns about unsaved changes.
- Small uploaded brand images in Firestore stay as specified (owner only, 150 KB cap).

## 3. Brand colours (measured from the PNG pixels)

| Colour | Group logos | Handoff tokens | Scouts du Liban logo | Contrast on white |
|---|---|---|---|---|
| Blue | `#004990` | `#064B83` | `#004A99` | 8.9 |
| Red | `#E31C24` | `#E51D25` | `#DC0714` | 4.7 |
| Gold | `#FCBA04` | `#F7B600` | none | 1.7 |
| Green | `#0E8644` | `#107E3F` | `#007D32` | 4.7 |

- Use the group-logo values as defaults, editable in `/admin`.
- Never gold text on white. Use dark text on gold.
- Red and green pass on white but not on the `#F3F6F9` background (about 4.3), so use darker variants for small text there.
- The files are PNG, not the WebP the handoff names. Originals stay untouched; optimised WebP copies are generated for the app.
- `Full Logo SDL MLS(1).png` is the crest, `Full Logo SDL MLS.png` the wordmark, `Logo vertical transparent.png` the Scouts du Liban mark.

## 4. Architecture

React, Vite, TypeScript, Tailwind (colours as CSS variables), React Router, Firebase modular SDK, Zod for config and data validation, Recharts (lazy), Vitest, `@firebase/rules-unit-testing`, Playwright.

- Repository root: `sdl_mls/app/`, with its own `git init`. **The home folder `C:\Users\Ralph` is currently a git repository with no commits, covering `.ssh` and other private files. Never commit from there.**
- Text: bundled FR/EN dictionaries, with owner overrides from config. Catalogs (branches, categories, reasons, badges, milestones) live in Firestore and are seeded, not hardcoded.
- `/admin` is a separate lazy-loaded area. Its protection is the rules, not the hidden route.
- Data access goes through one layer per module, so queries always match rule scopes.

## 5. Phases

Each phase ends with tests passing, a demo on the emulators, an updated `PROGRESS.md`, and your go-ahead.

| Phase | Content | Exit test |
|---|---|---|
| 0. Foundation | Tooling, repo, app shell, FR/EN, theme variables, emulators, `PROGRESS.md` | Build and tests pass locally |
| 1. Deployment check | You create the Spark project; verify no billing, region, Auth, App Check; with your approval deploy an empty shell | Free HTTPS URL works |
| 2. Auth and rules | Sign-in, pending/disabled states, invitations, roles, owner bootstrap and recovery | Role matrix tests, including direct database attacks |
| 3. Config and `/admin` core | Schema, draft, preview, publish, rollback, appearance, navigation, content, catalogs, media | Invalid or hostile config rejected |
| 4. Units and members | `/group`, members, transfers, CSV import/export | Cross-unit access denied |
| 5. Attendance | Sessions, sheets, statistics | 40-member bulk mark works within rules |
| 6. Inventory | Stock, loans, returns, checks | Concurrent and over-return tests |
| 7. Events | Registration, capacity, consent, USD and LBP ledgers | CP cannot read fees |
| 8. Progression and dashboard | Awards, widgets, charts | Read count per page measured |
| 9. Admin data and backups | `/admin` organisation, access, data, releases; export and restore | Restore into a clean emulator |
| 10. Hardening and release | Mobile, accessibility, FR/EN completeness, security review, runbook | Your approval to publish |

Development uses fictional data only, on emulators.

## 6. Needed on this computer (Phase 0, all free)

Present: Node 24, npm, git. Missing: a Java 21 JDK (for the emulators; installed in Phase 0). `firebase-tools` will be installed inside the project. A private GitHub remote is optional and created only if you ask.

## 7. Decisions for approval (defaults shown)

1. Firebase Spark, region `eur3`.
2. Only the platform owner can appoint or remove a Chef de Groupe. The Chef de Groupe manages unit and sub-unit leaders.
3. Attendance stored as one sheet per session (section 2, item 1).
4. Measured logo colours replace the handoff tokens.
5. Sign-in: Google and verified email/password, with access by invitation or approval.
