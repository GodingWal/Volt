# VOLT

> **Move with intent.**

Volt is a gym member-access platform: it connects a gym's membership system to
its existing door-access hardware, so membership status controls entry, access
is logged, and cancellations revoke access automatically. Members use the Volt
mobile app (and the customer website) to manage access, log activities, see
live stats and streaks, follow friends, message them, and discover spots and
programs.

The business plan — positioning, pricing, and the path to a first design-partner
gym — lives in [LAUNCH_PLAN.md](LAUNCH_PLAN.md). The current build state,
including what is real, what is still mock-backed, and what blocks a release,
lives in [STATUS.md](STATUS.md).

## Stack

- Expo SDK 57 / React 19.2 / React Native 0.86
- React Navigation 7 (native-stack, drawer, bottom-tabs)
- `react-native-maps` (Google Maps provider)
- `expo-location` for live tracking
- Mobile data: `volt-api`-backed auth/profile/access/social, with `AppContext`
  mock seed data as the fallback for fitness/social surfaces (see STATUS.md)
- Backend: `volt-api/` — Fastify + TypeScript + Prisma (Postgres, with an
  in-memory store for local dev)
- Website: `volt-web/` — Next.js 14 + TypeScript, using `volt-api` as the
  source of truth

## Quick start

```
npm run setup          # clean, locked install for app + API
npm run dev:local      # API + Expo LAN QR code (recommended)
npm run dev:tunnel     # API + Expo tunnel QR code
npm run dev:web        # API + customer website on http://localhost:3001
npm run dev:all        # API + Expo + website together
npm run start          # Expo dev server only
npm run ios            # iOS simulator
npm run android        # Android emulator
```

`dev:local` detects the computer's private LAN address, starts the API when it
is not already running, injects `EXPO_PUBLIC_API_URL`, and starts Expo with a QR
code. This avoids manually copying an IP address into CMD or PowerShell.

Do not run `npm audit fix --force` in this Expo project. It can replace the
SDK-pinned dependency set with incompatible major versions. If dependencies
are damaged, run `npm run setup` to restore the checked-in lockfiles.

iOS/Android only — web preview of the mobile app is not supported (the customer
website is `volt-web/`, a separate Next.js app).

## Brand

- **Name:** VOLT
- **Tagline:** "Move with intent."
- **Default palette:** Voltage (electric lime on near-black). 4 palettes ship: Voltage, Magma, Subzero, Paper. See `src/theme/colors.js`.
- **Typography:** Space Grotesk (display / body) + JetBrains Mono (numbers, labels, deltas). System fallbacks until web fonts ship.
- **Radii:** never exceed 8px — sharp corners are the brand.

## Environment

Configure secrets via env vars (preferred) or `app.json -> expo.extra`. **Never commit real keys.**

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Google Places API for live POI search |
| `EXPO_PUBLIC_API_URL` | Backend API base URL (must be `https://` outside dev) |
| `EXPO_PUBLIC_IOS_GOOGLE_MAPS_KEY` | Native iOS Google Maps key |
| `EXPO_PUBLIC_ANDROID_GOOGLE_MAPS_KEY` | Native Android Google Maps key |

For native map keys, set them in `app.json` (`ios.config.googleMapsApiKey`, `android.config.googleMaps.apiKey`) at build time via EAS secrets.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run lint` | Run ESLint over `src/` and `App.js` |
| `npm run lint:fix` | Auto-fix lint issues |
| `npm run format` | Format with Prettier |
| `npm run format:check` | Verify formatting in CI |
| `npm test` | Run Jest unit tests |
| `npm run test:ci` | Jest with coverage, no watch |
| `npm run dev:web` | Start API + customer website (`volt-web`) |
| `npm run dev:all` | Start API + Expo + website together |
| `npm run test:web` | Run volt-web unit tests |
| `npm run build:web` | Production build of volt-web |
| `npm run test:all` | Mobile + backend + web test suites |

## Project structure

```
src/
  components/       Reusable UI primitives (BrandStrip, Caps, Mono, etc.)
  data/             Mock seed data (fallback where an API client is not wired yet)
  i18n/             Centralized user-facing strings
  navigation/       Stack / Drawer / Tab definitions + linking
  screens/          Screen-level components
  services/         Network and device access (location, places, http)
  state/            React Context providers (auth, app data)
  theme/            Colors, spacing, typography, shadows + 4 palettes

volt-api/           Fastify + TypeScript backend (auth, memberships, door
                    access, social) — see volt-api/README.md
volt-web/           Next.js customer website — see volt-web/README.md
```

## Backend (door access API)

`volt-api/` is a Fastify + TypeScript service owning auth, memberships,
door authorization, provider adapters (Mock, Kisi), webhooks, and audit events.
The mobile app never talks to locks directly. See `volt-api/README.md`.

Dev loop (two terminals):

```
npm start                                    # backend on :3000 (seed: member@volt.test / Volt12345!)
EXPO_PUBLIC_API_URL=http://<lan-ip>:3000 npm run start   # mobile, point at backend
```

## Deep linking

URL scheme: `volt://`. See `src/navigation/linking.js` for the route map. Examples:

- `volt://meetup/m1` opens MeetupDetail
- `volt://activity/route1` opens ActivitySummary

## Testing

Pure utility functions live under `src/services/` and are unit-tested in `src/services/__tests__`. Add tests for any new pure logic.

Coverage thresholds are enforced in `jest.config.js` (`npm run test:ci`).

## Persistence

`AppContext` hydrates from `AsyncStorage` (`@volt/v1/*`) on boot and persists
saved spots, submitted spots, recorded routes, meetups, feed extras, and settings.
Seeds in `src/data/` remain the fallback. Use `clearLocalData()` to reset.

## Telemetry

`src/services/telemetry.js` wires `logger.setReporter`. Set `EXPO_PUBLIC_SENTRY_DSN` and install `@sentry/react-native` to forward production errors.
`ErrorBoundary` already logs via `logger.error`.

## Release

`eas.json` ships dev/preview/production profiles.

**Blocker:** `app.json` still carries the all-zeros placeholder EAS project ID
(`extra.eas.projectId` and `updates.url`). Run `eas init` with the real Expo
account and commit the assigned project ID before any `eas build` / `eas submit`
or OTA update can work. See STATUS.md for the full release-blocker list.

## Backend proxy for Places

`fetchNearbyPOIs` tries `GET {EXPO_PUBLIC_API_URL}/places/nearby` first so the
Google key stays server-side. Direct Google fallback remains for dev only.
