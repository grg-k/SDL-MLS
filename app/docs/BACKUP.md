# Backup and restore

The free plan has no automatic backup. This is the only copy of the data besides the live database.

## Make a backup
1. Sign in as Chef / Cheftaine de Groupe, open **My account**, choose **Download the backup**.
2. Keep the file somewhere private (an encrypted drive). It holds personal data about minors.
3. Do this at least monthly, and before any large change.

A Chef d’unité or an assistant has the same button and gets their own Unité only.

Not in the Chef de Groupe’s file: the private leader notes (`memberDetails`), which only the Unité’s own chiefs may read. They are in each Unité’s backup, so keep those too. Also not in any file: sign-in accounts (export them with `npx firebase auth:export accounts.json --project <id>`, also private) and the owner record `platformAccess/{uid}`.

The platform owner cannot download records; `/admin/data` only checks a file.

## Restore

Practise on the emulator first. In one terminal run `npm run local`, then in another:

```sh
npm run restore -- path/to/mls-backup.json --merge
```

`--merge` is needed because the local database already holds fictional data. Without it, a restore refuses to write into a database that is not empty.

Into a real project (this writes over documents with the same path and leaves others alone):

1. Deploy the rules and indexes.
2. Get an access token of a project administrator, for example `gcloud auth print-access-token`, and put it in `FIRESTORE_TOKEN` for that terminal only. Never save it in a file.
3. `npm run restore -- path/to/mls-backup.json --project <id> --yes` (add `--merge` if the database is not empty).
4. In the Firebase console, create `platformAccess/{your uid}` with `role: platformOwner`, `enabled: true`.
5. Records point at accounts by their id. If the accounts were lost too, import them with `firebase auth:import` so that the ids stay the same.

Each restored document counts as one write (20,000 a day on the free plan): a large backup may need two days.

## What is tested
`tests/rules/backup.test.ts` downloads the Chef de Groupe’s backup, empties the emulator, restores it, checks that a second download is identical, and checks that a Unité backup holds that Unité only. A restore into a real project has not been tried: no project exists yet.
