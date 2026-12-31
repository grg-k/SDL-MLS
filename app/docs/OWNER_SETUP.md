# Platform owner: setup and recovery

The app can never create or change a platform owner (`firestore.rules` refuses every write to `platformAccess`). It is done by hand in the Firebase console, by someone with access to the Firebase project.

Locally you do not need any of this: `npm run local` creates a fictional owner.

## First setup (real project, at release time)

1. Turn on 2-step verification for the Google account that will be the owner. Do not share the account.
2. Sign in to the app with **Continue with Google** using that account. It will show "awaiting approval".
3. In the Firebase console, open Authentication and copy that user's **User UID**.
4. In Firestore, create the document `platformAccess/<UID>` with `role` (string) `platformOwner` and `enabled` (boolean) `true`.
5. Press **Check again** in the app.

Owner powers work only when signed in with Google. The same account signed in with a password gets nothing.

## Recovery and handover

- **Lost access:** recover the Google account. If impossible, repeat the steps above with another account and set the old document's `enabled` to `false`.
- **Suspected compromise:** set `enabled` to `false` first (effective immediately), then disable the user in Authentication.
- Keep at least one other trusted person as a member of the Firebase project, so the console is never locked out.
