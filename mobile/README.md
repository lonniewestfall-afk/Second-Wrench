# Second Wrench native app

This folder is the iOS and Android app. The live website stays at the repository root and is unchanged by this project.

The app uses the same diagnostic trees as [secondwrench.co](https://secondwrench.co). It does not invent HVAC advice. Checks run offline after install.

Public flags stay off: advanced repairs, catalog, referrals, and AI chat.

Contact: [support@secondwrench.co](mailto:support@secondwrench.co)

## Sync content from the website

From the repository root, install website dependencies once (`npm install`). Then:

```bash
cd mobile
npm install
npm run sync
```

`npm run sync` copies the current engine files, extracts the live Terms / Privacy / Safety pages, and rebuilds the app icon from the brand mark.

## Test on an iPhone right away

1. Install **Expo Go** from the App Store.
2. On a computer in this folder, run `npx expo start`.
3. Scan the QR code with the iPhone Camera app and open it in Expo Go.

This is a real native build path, not a website wrapper. Expo Go is enough for private testing with family before TestFlight is available.

## Store builds after D-U-N-S and organization accounts clear

Create an Expo account, then from `mobile/`:

```bash
npx eas-cli@latest login
npx eas-cli@latest build --profile preview --platform ios
npx eas-cli@latest build --profile testflight --platform ios
npx eas-cli@latest submit --profile testflight --platform ios
npx eas-cli@latest build --profile internal --platform android
npx eas-cli@latest build --profile production --platform android
npx eas-cli@latest submit --profile production --platform android
```

- `preview` makes an internal iOS build for registered devices.
- `testflight` makes an App Store build for TestFlight.
- `internal` makes an Android APK for private install.
- `production` makes a Play Store AAB.

Bundle ID and package: `co.secondwrench.app`  
Display name: Second Wrench  
Organization: Second Wrench LLC

## Checks

```bash
npm test
npm run lint
npm run typecheck
npm run export
```
