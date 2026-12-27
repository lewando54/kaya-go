# Kaya — Baduk / Go Client for OGS

Natywna aplikacja mobilna (iOS & Android) do gry i nauki Go/Baduk zbudowana w **React Native + Expo (Dev Build)** jako w pełni kliencki, darmowy (\$0) klient **Online-Go.com (OGS)** z trybem offline **Guest-first**.

## Stack

- **Expo SDK 58 (Dev Build, New Architecture)** + **Expo Router**
- **Unistyles v3** (`react-native-nitro-modules`) — natywna estetyka Washi / Łupek / Kaya (bez zbędnych gradientów)
- **React Native Skia** + **Reanimated** + **Gesture Handler** — 60/120fps Goban (9×9, 13×13, 19×19) z zoom/pan, touch-offset preview i Confirm Move
- **`goban-engine`** (Apache-2.0, headless) — 100% zgodności reguł z OGS (Japanese, Chinese, AGA, Korean, NZ, Ing + 6 systemów zegarów + Rengo + Tsumego)
- **Zustand** + **TanStack React Query** + **Axios** (single-flight refresh, retry na `429`) + **Socket.IO v4**
- **WebRTC DataChannel** (`react-native-webrtc`) — bezserwerowe 1:1 P2P przez skompresowany QR (`KAYA1:`) z łańcuchem hashy SHA-256 i monitorem fokusu `AppState`
- **Expo SQLite** — persystencja gier lokalnych, offline Tsumego, kolejki synchronizacji, kursu podstaw i snapshotów powiadomień
- **i18next** + `expo-localization` — PL + EN z walidacją kluczy w CI (`npm run i18n:check`)
- **Jest** (unit/integration) + **Maestro** (natywne E2E)

## Konfiguracja środowisk i OAuth2 OGS

| Branch | `APP_ENV` | App ID | App Return Scheme | Redirect URI w OGS (GitHub Pages `/docs`) | Host OGS |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `dev` | `dev` | `com.kaya.go.dev` | `kaya-dev://auth/callback` | `https://<user>.github.io/<repo>/oauth-dev.html` | `https://beta.online-go.com` |
| `staging` | `staging` | `com.kaya.go.staging` | `kaya-staging://auth/callback` | `https://<user>.github.io/<repo>/oauth-staging.html` | `https://beta.online-go.com` |
| `main` | `prod` | `com.kaya.go` | `kaya://auth/callback` | `https://<user>.github.io/<repo>/oauth-prod.html` | `https://online-go.com` |

1. Włącz darmowe **GitHub Pages** na repozytorium (`Settings → Pages → Source: Branch main, Folder: /docs`), aby opublikować statyczne mostki OAuth2 z katalogu `docs/` (`oauth-dev.html`, `oauth-staging.html`, `oauth-prod.html`).
2. Zarejestruj publiczną aplikację OAuth2 (`Public`, `Authorization code`, puste `Client secret`, `No OIDC support`) na `https://beta.online-go.com/oauth2/applications/` z Redirect URIs z tabeli powyżej (dla `dev` i `staging`) oraz na `https://online-go.com/oauth2/applications/` (dla `main`).
3. Skopiuj `.env.example` do `.env` i wpisz `EXPO_PUBLIC_OGS_CLIENT_ID` oraz `EXPO_PUBLIC_OGS_REDIRECT_URI`.
4. Zbuduj Dev Client: `npm run ios` lub `npm run android`.

## Komendy weryfikacji

```bash
npm run lint
npm run typecheck
npm run i18n:check
npm run test:coverage
maestro test .maestro/
```
