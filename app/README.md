# Groupe Mont La Salle

Private web app for the leaders of one scout group, in French and English. There are no parent accounts, payments or automatic e-mails.

**Status:** runs on local emulators with fictional data. Nothing is deployed and no Firebase project exists.

## What it does

| Area | Contents |
|---|---|
| Home | News, what is on now, month calendar, responsibilities, figures, quick actions, Field Mode |
| Members | Lists by branche or sizaine / patrouille / équipe, profiles, transfers, leader notes, CSV import and export |
| Réunions | Trimestre programme, objectives, and each meeting's file: timing, games, material |
| Attendance | One sheet per meeting, history and rates |
| Progression | Milestones and badges per member |
| Activities and camps | Programme, materials, budget (USD and LBP kept apart), menu, participants, documents (Drive links), tasks, bilan, templates |
| Equipment | Stock, reservations, loans between Unités, returns, stock checks, history |
| Treasury and library | Placeholders, not built yet |
| Calendar and announcements | Shared calendar; signed announcements sent to chiefs, Unités or CPs |
| Unités | Unités and sous-unités, their chiefs, CPs and members, and account access |
| Admin (`/admin`) | For the platform owner: accounts, home page, appearance, menu, images, lists, activity types, data and backups, version history |

## Who can do what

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

The Chef de Groupe also writes group-wide activities and may move a member to another Unité. The owner account sees the admin area and My account only. These limits are enforced by `firestore.rules`, not by the screens.

The three branches are Meute (8–12, Sizaine), Troupe (12–17, Patrouille) and Clan (17+, Équipe). Each Unité is all boys or all girls.

## Run it on your computer

Needs Node 22.18 or later and a Java 21 JDK.

```powershell
npm ci
```

```powershell
npm run local
```

The app opens on http://localhost:5173 with fictional accounts (`scripts/dev-accounts.json`). Data is reset at each start.

| Command | Does |
|---|---|
| `npm test` | Unit tests |
| `npm run test:rules` | Permission tests (stop `npm run local` first: same ports) |
| `npm run build` | Typecheck and production build |

## Built with

React, TypeScript, Vite, Tailwind, React Router, Zod and Firebase (Auth, Firestore, Hosting) on the free Spark plan. No billing account and no server code.

| Folder | Contents |
|---|---|
| `src/pages` | Screens, by module |
| `src/data` | Reading and writing Firestore |
| `src/auth`, `src/config`, `src/i18n` | Roles, site settings, French and English texts |
| `firestore.rules` | Permissions |
| `tests` | Unit and permission tests |

## Other documents

| File | For |
|---|---|
| [PROGRESS.md](PROGRESS.md) | History, decisions, known limits |
| [docs/RELEASE.md](docs/RELEASE.md) | Publishing and routine care |
| [docs/OWNER_SETUP.md](docs/OWNER_SETUP.md) | Creating and recovering the owner account |
| [docs/BACKUP.md](docs/BACKUP.md) | Backup and restore |

The plans and the audit in `docs/` are historical records.
