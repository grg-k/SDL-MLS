# Release and operations runbook

Nothing is deployed. Publishing needs the owner's approval. No billing account: if a step asks for one, stop.

Release from branch `ux-friendly`, or merge it into `main` first: `main` is behind. The last full audit ([AUDIT.md](AUDIT.md), 2026-12-29) predates the redesigns and the current profile types; review the permissions again before real people's data.

## Before real people's data

- The group confirms it may keep this data about minors (parents' consent, Lebanese Law 81/2018; data is stored by Google abroad) and decides who may see it.
- Decide how long records of members who left are kept. The app archives and never deletes; erasing someone is done by hand in the Firebase console.
- Name a second person who can administer the Firebase project.

## First release

1. Create a Firebase project on the free Spark plan. Create Firestore (choose a European region; it cannot be changed later). In Authentication, enable Google and e-mail/password, and keep "one account per e-mail".
2. Copy `.env.example` to `.env.local` and fill in the web app's settings. This file is not committed.
3. Check: `npm ci`, `npm test`, `npm run test:rules`, `npm run build`, `npm audit`.
4. Rules and indexes first: `npx firebase deploy --only firestore --project <id>`. Wait until the indexes are built.
5. Try the site on a preview address: `npx firebase hosting:channel:deploy preview --project <id>`. Add that domain under Authentication > Authorized domains.
6. Make yourself owner ([OWNER_SETUP.md](OWNER_SETUP.md)), then run the checks below with fictional people only. A new project starts empty:
   - As owner: in `/admin/content`, use **Load starter values**.
   - As owner: in `/admin/access`, appoint a test Chef de Groupe.
   - As Chef de Groupe: create the Unités, then appoint their chiefs and assistants. Chiefs create the sous-unités; a Chef d’unité appoints the CPs.
7. App Check (optional, only if free): register a reCAPTCHA v3 key for the site's domains, put it in `VITE_APPCHECK_SITE_KEY`, rebuild, watch the App Check metrics for a few days, then turn on enforcement for Firestore.
8. With approval: `npx firebase deploy --only hosting --project <id>`.

## Checks on the preview

These cannot be tested on the emulators.

- [ ] Google sign-in (popup) and e-mail sign-up with the verification message.
- [ ] No "Content-Security-Policy" errors in the browser console.
- [ ] Every screen open to Chef de Groupe, Chef d’unité, assistant and CP loads, with no missing-index error.
- [ ] The owner account reaches the admin area and My account only.
- [ ] An announcement reaches only those it is sent to.
- [ ] A profile picture and an announcement photo upload and display.
- [ ] A second Google account that was not invited sees nothing.
- [ ] Phone (Android and iPhone): menu, attendance, a photo from the camera.
- [ ] Turn the connection off and on: the offline notice appears and pending changes are saved.
- [ ] Download a backup and restore it into a second, empty test project ([BACKUP.md](BACKUP.md)).

## Updating

Run the checks in step 3, make a backup, deploy rules before hosting. Open tabs running the old version show "this screen could not be opened" at worst; **Reload** fixes it.

**Undo a site release:** Firebase console > Hosting > release history > Rollback. Rules are not rolled back with it: redeploy them from the previous commit. Data is not rolled back at all: that is what backups are for.

## Routine

| When | Do |
|---|---|
| Weekly in season | Look at pending accounts and overdue loans. |
| Monthly | Download a backup. Check usage against the free limits in the console. |
| Each September | Disable accounts of leaders who left; move members who changed unit; update the owner and second administrator. |

## If something goes wrong

- **A leader's account is misused:** disable their access at `/admin/access` (immediate), then the user in Authentication.
- **The owner account is compromised:** set `platformAccess/<uid>.enabled` to `false` in the console.
- **Data leaked or wrongly shared:** disable the accounts involved, save the audit log (a backup), inform the group's responsible people and the families concerned.
- **Daily limit reached:** the site stops until the next day. Look in the console for what is reading so much; App Check reduces outside abuse.
- **Data damaged:** stop edits, restore from the last backup into a test project first.
