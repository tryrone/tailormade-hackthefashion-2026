# TailorMade · HackTheFashion Global ’26

Private judging source snapshot for the Try-On Commerce entry. This snapshot contains the mobile and staging backend source, a limited admin dependency, and the native staging project. It excludes the experimental VTON gallery, personal recordings, development history and generated build output.

## Flow to review

In TailorMade, start a custom request, choose a garment reference, then select **Try on this garment**. Check the My Fit or explicitly chosen standard model and approve sending those two images to Clothsy. Open the full-screen result, then **Continue to tailor quote**. The try-on is a style preview, not a fit guarantee. Advancing to the quote form does not submit a purchase.

Build 23 captures a new 768 × 1152 front-facing image from the chosen 3D model. The staging backend keeps the Clothsy key server-side, checks authorization and consent, and returns the result of the API request. See `apps/mobile/src/SelectedClothsyPanel.tsx`, `apps/mobile/src/body3d/scene.js`, and `supabase/functions/clothsy-selected/index.ts`.

## Local source checks

Use Node 22.12+ or 24, npm, and on macOS install Xcode and CocoaPods.

```sh
npm ci
npm run typecheck -w @tailormade/mobile
npx vitest run tests/clothsy-selected.test.ts tests/clothsy-selected-db.test.ts tests/try-on-demo.test.ts
npm run build:body-guide
```

For a native simulator build, install CocoaPods from `apps/mobile/ios` and select the **TailorMadeStaging** scheme in the workspace. The project signing team is intentionally not bundled; set your own only if building for a physical device. Use `apps/mobile/.env.example` for public configuration and `APP_ENV=staging EXPO_PUBLIC_CLOTHSY_SELECTED=true` when bundling. No private credentials are packaged.

For a separate live deployment, use a local Supabase stack (localhost is permitted by the staging config) or the authorized TailorMade staging project. On a new local stack apply migrations in order. Deploy the selected Clothsy function only to the intended backend. Set the private Clothsy key and eligible test account server-side, never in the client. The contact for live judge access is the application submitter; do not use the live staging project with arbitrary accounts.

## Third-party assets

The body-model source assets use CC0; see `scripts/body-model/LICENSE.ASSETS.md` and `scripts/body-model/PROVENANCE.md`. The bundled Three.js library carries its license in `apps/mobile/src/body3d/THREE-LICENSE.txt`. Navigation icon and font notices accompany their respective assets. The brand illustration provenance is in `apps/mobile/assets/expressive/README.md`. The competition video and garment fixture must be reviewed separately for image rights before publication.

## Browser fallback for judges

The fallback signs into a dedicated, time-limited staging account, with
server-side account and expiry checks. It accepts a garment image, discloses its
standard 3D model frame, and invokes Clothsy only after consent. The browser
quote preview is read-only and cannot create orders.

To reproduce the restricted export, configure a local `apps/mobile/.env.local`
with the verified public staging URL and its public Supabase anon key. This file
must not be committed. Set `CLOTHSY_SELECTED_JUDGE_USER_ID` and
`CLOTHSY_SELECTED_JUDGE_UNTIL` only in the staging backend. No Clothsy key, judge
login, or other server credentials belong in the repo or browser assets.

```sh
node scripts/export-hackthefashion-judge.mjs /tmp/tailormade-judge-site /tmp/tailormade-judge-binding.json
```

The sample garment and model are both synthetic, described in
`docs/fixtures/hackthefashion/README.md`. Use the organizer-only test access
instructions from the submitter to try the live deployment.
