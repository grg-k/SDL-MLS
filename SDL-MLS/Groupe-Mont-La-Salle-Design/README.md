> **Historical document.** The original handoff, written before the app was built. Roles, layout and features have changed since: see `app/README.md`.

# Groupe Mont La Salle — developer handoff

This package prepares the project for future development. It contains a clickable layout mockup, design tokens, page/route specifications, Firestore data model, configuration contract and deployment/security acceptance criteria. It contains no live backend, authentication, real member data, or deployed app.

## Open first
- Open `prototype.html` in a desktop or mobile browser. Navigation and the FR/EN preview switch show the proposed layouts; controls and sample records are illustrative only.
- Read `DESIGN_AND_REQUIREMENTS.md` for the full brief and acceptance criteria.
- Review `database-model.json`, `site-config.example.json`, and `design-tokens.json` before coding.
- See `assets/README.md` for the exact supplied logo filenames and target paths.

## Critical decisions
- Website: Groupe Mont La Salle, French and English, one scout group, leaders only.
- Separate the operational group manager from the platform owner. The Chef de Groupe has full operational administration; the developer/platform owner alone controls platform appearance, content, assets, optional layout, global settings and release configuration through /admin.
- /admin is not simply a hidden route. Protect its data and writes using database-enforced access controls. A leader must never be able to promote their own account or access platform settings.
- Firebase Spark + classic static Firebase Hosting, Firestore, Auth (no billing activation). No Functions, App Hosting, paid file store, SMS or payment gateway. Free limits can suspend functions/usage, and future pricing changes must be checked before deployment.
- Logo colors are a visually sampled palette, not pixel-verified brand specifications. Original logo files were visible in the conversation but could not be transferred into the workspace. Add their exact original bytes under assets/ at the paths documented before final implementation.

## Development order
1. Confirm the logo assets and review all mockups.
2. Initialize a private repository and minimal static app in the free environment; deploy a sample-data shell early.
3. Implement and test authentication, Firestore rules/indexes, initial platform owner setup and separate group administration. Never onboard real users before testing deny-by-default permissions.
4. Implement the configuration system and /admin layout; then operational modules one by one.
5. Verify bilingual, responsive, accessibility, export, backup, currency, attendance and permissions behavior.
6. Obtain explicit authorization for publishing and release.
