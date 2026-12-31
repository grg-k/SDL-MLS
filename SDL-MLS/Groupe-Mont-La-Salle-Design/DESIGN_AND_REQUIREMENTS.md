> **Historical document.** The original handoff, written before the app was built. Roles, layout and features have changed since: see `app/README.md`.

# Design & implementation specification
## Groupe Mont La Salle — V1

### Product boundary
Private operations portal for one Scout group; language French and English. Leaders only, with unit and sub-unit scopes. No public scout roster, payment processing, parent accounts or automatic emails in V1. Data is illustrative until real implementation. This document supersedes the previous earthy-color plan.

### Visual system
Use the supplied group logo as primary identity. Visually approximate brand colors from the given artwork: group blue #064B83, cedar green #107E3F, red #E51D25 and gold #F7B600. Use blue for navigation, primary actions and headings, green for positive states and scout details, gold for emphasis/warnings, red sparingly for critical or negative states. Background is very light blue-gray #F3F6F9; panels white, text deep navy #142B40. Keep yellow text off white and use dark text on gold. The palette is provisional until exact source pixels can be verified. The crest is compact; use horizontal group wordmark in sign-in or wide branding. The Scouts du Liban vertical logo belongs in an appropriate identity/footer context, not every page. Keep the originals transparent, preserve aspect ratio, and never stretch or recolor them.
Type: system sans-serif, 14–16px normal text, 24–32px page title. 8px spacing grid. Panels: 14px radius, thin border, subtle shadow. Icons accompany labels. Cards/tables should be compact and clear rather than sales-page-style. Desktop sidebar 240px, compact on small tablets; mobile top header plus expandable navigation. Provide accessible keyboard navigation, strong focus, text labels with statuses, touch targets at least 44px where practical, and no meaning from color alone.

### Routes and page layouts
| Route | FR / EN | Layout and primary operation |
| --- | --- | --- |
| /login | Connexion / Sign in | Logo, language switch, Google/email sign-in, approved account notice; pending and disabled states. |
| /dashboard | Tableau de bord / Dashboard | Header and unit filter; active members, period attendance, low-stock alerts, event registrations; attendance by unit, upcoming events, quick actions. |
| /members | Membres / Members | Unit/sub-unit filters, search, roster, statuses, new member and import; mobile cards. |
| /members/:id | Fiche membre / Member profile | Overview, unit/sub-unit, progression, attendance statistics/history, events; edit and archive as authorized. No medical documents or sensitive notes. |
| /attendance | Présences / Attendance | Session list/date and unit filters, create regular meeting or event session. |
| /attendance/:sessionId | Feuille de présence / Attendance sheet | Member rows/cards with Present, Absent, Late, Excused, Unmarked; optional absence reason; bulk mark; clear draft/finalized state; explicit save/correct workflow. |
| /inventory | Intendance / Inventory | Shared and unit tabs, category/condition/stock filters, available/total, alert, location, expiry, add equipment. |
| /inventory/:itemId | Fiche matériel / Item detail | Quantity, location, condition, threshold, expiration; transaction history; check out/return quantities. |
| /events | Camps et activités / Camps & events | Upcoming/past list, creation with date, place, scope, optional capacity, event type. |
| /events/:id | Détail activité / Event detail | Registrants, consent flags, separate USD/LBP fee balances, check-in/session link, PDF/CSV roster export. |
| /progression | Progression / Progression | Unit, member, rank and badge filters; unit-specific ranks, awarded/in progress, award date; link to member profile; track by badge catalog. |
| /group | Gestion du groupe / Group management | Group leader operational dashboard. Manage units, sub-units, members, role assignments within group, approved leader accounts and normal operational settings, exports. No platform appearance or global app controls. |
| /account | Mon compte / My account | Profile, language, sign out, account security. |
| /admin | Administration technique / Platform administration | Developer/platform-owner-only overview; shortcuts to structure, users, data, design, content, modules, media and releases. |
| /admin/organization | Structure / Organization | Full units, sub-units, ordering, branch catalogs, member records, management and reversible archiving. |
| /admin/access | Accès / Access | Administer operational roles and account approval/disable; no arbitrary self-promotion. Platform ownership transfer is a separately protected bootstrap/recovery operation. |
| /admin/data | Données / Data | Search/filter records across operational modules, inspect audit metadata, bulk import/export, archive/recovery workflows. No arbitrary raw rule/database access from browser. |
| /admin/appearance | Apparence / Appearance | Bilingual site name, approved palette roles, text scale, density, sidebar style, logos, dashboard order, presets; preview and validate contrast; publish versioned config. |
| /admin/navigation | Navigation / Navigation | Reorder visible allowed modules, labels FR/EN, show/hide optional modules for permitted roles; cannot grant access or remove auth/admin safety controls. |
| /admin/media | Médias / Media | Choose original branding assets, preview, replace small non-sensitive brand images, select versioned static assets, add bilingual alt text; reject unsupported formats/oversized uploads; no member-image library in V1. |
| /admin/content | Contenu & catalogues / Content & catalogs | Localized UI text overrides, allowed catalog values (inventory types, absence reasons, event types, badges, applicable milestone stages). Review missing translations and references before removal. |
| /admin/releases | Versions & sauvegardes / Releases & backups | Draft/preview/publish config changes, versions/diff/rollback, export validated backup data, status/quotas checklist, developer audit events; no billing or arbitrary hosting deploy credentials. |

### Operational permissions
| Area | Platform owner | Chef de Groupe | Chef d'unité | CP / Sizainier |
| --- | --- | --- | --- | --- |
| Platform settings & /admin | Full | None | None | None |
| Group operations | Full | Full | Assigned unit | Approved limited sub-unit |
| Units & membership | Full | Full | Assigned units/sub-units | View minimum roster |
| Inventory | Full | Full | Assigned inventory; shared read and configured loans | Assigned basic checks |
| Attendance | Full | Full | Own unit | Own sub-unit sessions |
| Events/registration | Full | Full | Assigned events | Attendance only if scoped |
| Fees & consent | Full authorized operational scope | Full | Assigned events | None |
| Progression | Full | Full | Assigned members | No award writes |
| Leader approvals & roles | Full | Operational roles only | None | None |
| Export/backup | Config/full authorized records | Operational group export | Own unit export | Restricted |

Separate platformOwner from groupLeader. The platform owner may administratively access all group records because the user requested developer control; this is a highly privileged account requiring strong protection, with auditable access and no shared credentials. Group leader remains the full operational administrator. Role checks and scope apply in Firestore rules, not just route navigation. Pending and disabled identities cannot read operational documents. Platform-owner role is bootstrapped out of band; no ordinary client-side role mutation can grant it. Use explicit approve/disable, deny by default, immutable ownership and field validation. Test all roles and anonymous/cross-unit attempts.

### Developer-only configurable platform
Create a small controlled configuration system, not an arbitrary website editor or code execution facility. Define versioned JSON config with schema validation. A draft can be previewed before publish; version snapshots, diff and rollback to a known-good version. UI and database enforce approved component IDs and layouts. Supported configuration:
- Brand title FR/EN, logo references, colors, sizing presets, density and sidebar layout.
- Dashboard widget order, visibility and defaults using allowlisted widget IDs, not custom code.
- Navigation order and optional module visibility by role; never bypass access policy.
- Bilingual allowed UI overrides, reference catalogs and feature flags, with protected keys.
- Image/asset choice or small brand-image replace; alt text and dimensions; remove only after checking references.
- Organization structure, operational data and leader access with destructive actions guarded, archive-first and confirmation.
- Data exports, config revision history, metadata/audit log, usage checklist.
The platform owner should not need a code change for these listed changes. New module logic, database migrations, backend/rules changes or arbitrary custom page designs remain development tasks, never browser-editable code. Do not store credentials or allow arbitrary HTML, JavaScript or remote image URL injection.

### Free image-management design
Use supplied logos and permanent assets as versioned static files in the app repository (free hosting). For small replaceable, non-sensitive branding images only, the developer may implement a Firestore asset document with tightly capped compressed raster payload and MIME policy, e.g. 150 KB original image, 10 MB planned aggregate asset budget, restricted owner writes and validated metadata. Base64 increases size; Firestore documents have limits and payloads consume database/egress quota. Use approved raster formats (WebP/PNG/JPEG); no SVG/HTML uploads. Load only active assets and cache by version. Larger assets should be added through the developer repo/release and then selected in /admin. Do not silently introduce paid Cloud Storage, upload services, or automatic billing. The UI mockup shows the intended image management area, not implemented upload. Before build, verify current Firebase image storage plan requirements and quotas.

### Data behavior
- Inventory: categories Kitchen, Cleaning, Field/Camp, Office/Craft, First Aid. Distinguish shared group-owned and unit-owned. Enforce integer stock, total >= available >= 0, and checkout/return transaction consistency; borrowed and returned quantities; capture condition and expiration.
- Attendance: regular/event sessions, unique member/session, draft/unmarked distinct from Absent. Default rate (Present + Late)/(Present + Late + Absent), excused/unmarked excluded. Display exceptions separately, show formula in analytics. Confirm across group policy before launch.
- Events: event scopes, registration status, consent yes/no/pending flag and date; USD and LBP are separate ledgers using integer minor units (USD cents, LBP whole pounds as default convention). Do not sum across currencies or assume exchange rates. Track due and payment amounts independently, not actual payment processing.
- Progression: Promesse, 1ère Étoile, 2ème Étoile, Seconde Classe, Première Classe, Adhésion, Veille, Départ. Define applicability/order per branch rather than one ladder. BDC and specialty badges In Progress/Awarded with date. Editable bilingual catalogs.
- Members: stable identity across transfer, archive not delete history. Snapshot historic unit/sub-unit on attendance, event and progression records. Avoid storing birth date or contact details unless justified and authorized.
- Import/exports: authorized CSV templates, validate required fields, duplicate preview, confirm changes; printable camp/inventory reports; structured backup/export with tested restore plan for authorized data. Do not claim guaranteed full backups from free tier.
- Audit: record actor, timestamp, action and target; append-only where feasible and protect against forged identity. Client-only logs are not tamper-proof; do not claim guaranteed server audit trail without a trusted backend.

### Security design and acceptance
Firebase Authentication and Firestore rules. Use authenticated UID assignments controlled by platform owner/group administrator subject to role boundaries; group identifier fixed in trusted config. Role decisions cannot depend on user-editable profile. Firestore queries must be scoped to rule-compatible paths. Keep private payment/consent docs apart from operational registration where CPs can see attendance. Sensitive data never in public configuration or source history. Public-facing brand config limited to non-sensitive display info. No private offline persistence on shared devices; PWA can cache app shell only by default. Archive and export require explicit user confirmation. Test role access, ownership, field restrictions, races, duplicate rows, validation and all routes on emulator. Protect first platform owner using manual bootstrap + recovery procedure, strong account protection and no shared passwords.

### Publishing and free-budget plan
Preferred architecture: React + Vite + TypeScript, Tailwind, React Router, Firebase JS SDK, Recharts; client-side CSV/PDF generation. Private GitHub repo. Firebase Spark, classic Firebase Hosting for static SPA, Firestore, Auth (Google or email/password; no SMS). No Blaze, Functions, paid storage, App Hosting, domain purchase or hosted PDF service. Free project-provided HTTPS subdomain. Choose database location intentionally, check current plan and restrictions before account setup. Quota-aware queries (pagination, no unnecessary listeners). No credit card or auto-billing. Actual free quotas can interrupt availability; policies can change. Free Firestore quota observed: 1 GiB storage, 50K reads/day, 20K writes/day and 20K deletes/day, 10 GiB outbound/month; verify official documentation at setup. Keep assets small. Never upload real data until verified security and maintain regular authorized backups.
Official references: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans ; https://firebase.google.com/docs/firestore/quotas ; https://firebase.google.com/docs/hosting/quickstart ; https://firebase.google.com/docs/firestore/solutions/role-based-access .

### Build-ready release gates
1. Confirm original logo files, brand palette and design preview.
2. Initialize private repo and minimal sample-only React static skeleton; verify local build.
3. Create Spark project with no billing; configure auth, Firestore rules/indexes/emulators, hosting rewrite; deploy sample-only preview to free HTTPS subdomain.
4. Bootstrap platform owner safely, verify /admin versus /group boundaries, approval and denial tests including direct database attempts.
5. Build configuration schema, controlled presets, asset selection, drafts/diffs/publish/rollback, no secrets in config.
6. Implement operational modules in dependency order: units/members; attendance/inventory; events; progression; dashboard/exports.
7. Test FR/EN strings and exports, phone/tablet/desktop, accessibility, loading/error/empty states, data integrity, finance-free calculations, security and backups.
8. Obtain approval for actual publication and real user onboarding. Production smoke test; document account recovery and version rollback.

No backend/schema/rules have been deployed. Prototype is design-only.
