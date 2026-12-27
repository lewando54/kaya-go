# Kaya — Baduk / Go Client for OGS

A native mobile app (iOS & Android) for playing and learning Go/Baduk, built with **React Native + Expo (Dev Build)**. It is a fully client-side, free (\$0) client for **Online-Go.com (OGS)** with a **guest-first** offline mode.

## Stack

- **Expo SDK 58 (Dev Build, New Architecture)** + **Expo Router**
- **Unistyles v3** (`react-native-nitro-modules`) — Washi / Slate / Kaya visual identity, with native **Liquid Glass** on iOS 26+ and **Material You** on Android
- **React Native Skia** + **Reanimated** + **Gesture Handler** — a 60/120 fps goban (9×9, 13×13, 19×19) with zoom/pan, touch-offset preview and Confirm Move
- **`goban-engine`** (Apache-2.0, headless) — 100% rules parity with OGS (Japanese, Chinese, AGA, Korean, NZ, Ing + 6 clock systems + Rengo + Tsumego)
- **Zustand** + **TanStack React Query** + **Axios** (single-flight token refresh, retry on `429`) + OGS's official WebSocket client (`GobanSocket`)
- **WebRTC DataChannel** (`react-native-webrtc`) — serverless 1:1 P2P over a compressed QR code (`KAYA1:`), with a SHA-256 hash chain and an `AppState` focus monitor
- **Expo SQLite** — persistence for local games, offline Tsumego, sync queues, the fundamentals course and notification snapshots
- **i18next** + `expo-localization` — Polish and English, with key parity enforced in CI (`npm run i18n:check`)
- **Jest** (unit/integration) + **Maestro** (native E2E)

## Environments and OGS OAuth2 setup

| Branch | `APP_ENV` | App ID | App return scheme | Redirect URI registered on OGS (GitHub Pages `/docs`) | OGS host |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `dev` | `dev` | `com.kaya.go.dev` | `kaya-dev://auth/callback` | `https://<user>.github.io/<repo>/oauth-dev.html` | `https://beta.online-go.com` |
| `staging` | `staging` | `com.kaya.go.staging` | `kaya-staging://auth/callback` | `https://<user>.github.io/<repo>/oauth-staging.html` | `https://beta.online-go.com` |
| `main` | `prod` | `com.kaya.go` | `kaya://auth/callback` | `https://<user>.github.io/<repo>/oauth-prod.html` | `https://online-go.com` |

OGS only accepts `http(s)://` redirect URIs, so the app uses static HTTPS bridge pages that forward the authorization code to the app's custom scheme.

1. Enable the free **GitHub Pages** on the repository (`Settings → Pages → Source: Branch main, Folder: /docs`) to publish the static OAuth2 bridges from the `docs/` directory (`oauth-dev.html`, `oauth-staging.html`, `oauth-prod.html`).
2. Register a public OAuth2 application (`Public`, `Authorization code`, empty `Client secret`, `No OIDC support`) at `https://beta.online-go.com/oauth2/applications/` using the Redirect URIs from the table above (for `dev` and `staging`), and at `https://online-go.com/oauth2/applications/` (for `main`).
3. Copy `.env.example` to `.env` and set `EXPO_PUBLIC_OGS_CLIENT_ID` and `EXPO_PUBLIC_OGS_REDIRECT_URI`.
4. Build the Dev Client: `npm run ios` or `npm run android`.

## Running on a physical iPhone without a paid Apple Developer account

The app only uses **local** notifications, so no Push Notifications entitlement is required and a free **Personal Team** can sign it:

1. Open `ios/KayaDev.xcworkspace` in Xcode and select your Personal Team under *Signing & Capabilities*.
2. If the bundle identifier is already taken, change it to a unique one (for example `com.<your-name>.kaya.dev`).
3. Select your iPhone and press **Run**. Then trust your Apple ID on the device under *Settings → General → VPN & Device Management* and enable *Developer Mode*.
4. Free provisioning profiles expire after 7 days — simply run again from Xcode.

## Verification commands

```bash
npm run lint
npm run typecheck
npm run i18n:check
npm run test:coverage
maestro test .maestro/
```

## Branching and CI/CD

| Branch | Pipeline |
| :--- | :--- |
| `dev` | ESLint, TypeScript, i18n parity, Jest with coverage |
| `staging` | Everything above + Android x86_64 APK build + Maestro E2E on an emulator |
| `main` | Full verification + optional EAS OTA update / native build (only when `EXPO_TOKEN` is configured) |
</Content>
