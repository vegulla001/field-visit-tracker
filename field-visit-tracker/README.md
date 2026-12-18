# Field Visit Tracker

An offline-first React Native application for a field agent logging shop visits. The app works without a backend, account, API key or store account. The only external connection needed is for installing dependencies and loading the development bundle initially.

## Run

Prerequisites: **Node 22.13+ (22 LTS) or Node 24.3+ (24 LTS)**, npm, and **Expo Go supporting SDK 58** on an Android/iOS device or emulator. This project targets Expo SDK 58 / React Native 0.88.2 / React 19.3.

From this directory:

```sh
npm ci
npm start
```

After dependency installation, `npm start` is the single launch command. Scan the terminal QR code with Expo Go (Android) or the iOS camera, or press `a` / `i` for a configured emulator/simulator. For a physical device, use the same Wi-Fi network as the computer and allow Metro through the firewall. If LAN discovery is blocked, use `npx expo start --tunnel` (internet required for initial load). No separate server process is required.

If Expo Go reports an SDK mismatch, install a compatible Expo Go build or use an SDK 58 development build. Do not blindly upgrade React Native or native packages independently. This is a native mobile app, not an Expo web target.

## What it does

- Today's visits, in reverse chronological order, based on the device's local calendar day.
- Log a visit with shop name, one of four outcomes, and optional note.
- SQLite is authoritative: a visit is committed before the UI reports success or sends it.
- Each visit shows pending, syncing, retry queued or synced.
- The queue includes unsynced visits from earlier days, even though only today's records are shown.
- Retries survive restarts; a process killed during sync replays the same visit ID.
- A local mock endpoint accepts unique visit IDs and stores receipts in a separate SQLite table.
- Network monitoring uses NetInfo. Foreground polling runs every second, plus immediate triggers on save, reconnect, foreground entry, demo-mode changes and manual retry.

## Try the offline flow

1. Launch the app while connected. Select **Offline** under Demo connection (or disable actual connectivity after loading the bundle).
2. Tap **Log a visit**, fill the form, then save. Verify the record is marked Pending.
3. Close/reopen the app (demo selector resets to Normal; real connectivity determines whether sync can run). The visit is still present. To test offline reopening reliably, use a development/standalone build or an already cached Expo Go bundle; Metro may require connectivity to load a fresh development bundle.
4. Restore the connection and choose **Normal**. The simulated first attempt deliberately fails, then automatically retries after two seconds. Watch the record become Synced.
5. Try **API failure**. Save a second visit; retries continue at increasing intervals. Switch back to Normal and tap Retry now or Retry all to bypass the scheduled delay.
6. Save a visit with Normal selected and background the app. Return to it; the foreground worker resumes eligible retries. To test an interrupted request, force-close while a card reads Syncing, then reopen.

Demo modes are deliberately explicit and reset on process restart. All saved visits, status and retry metadata persist. Normal mode fails the first attempt per new visit, not randomly. API failure forces every attempt to fail; Offline pauses the queue. Actual offline connectivity always overrides these controls.

## Structure and tradeoffs

```text
App.tsx              Two screen views, form validation and navigation
src/visit.ts         Domain types, validation, local day bounds, interfaces
src/database.ts      SQLite schema, repository, persistent mock receipts
src/sync.ts          Single-flight synchronization and backoff
src/mockApi.ts       Deterministic local server behavior
src/useVisits.ts     React state, network/AppState events, queue scheduling
tests/               Jest unit tests and on-disk SQL integration test
```

The queue is the visits table itself, not a second copy. New records are pending. The worker atomically claims due records, then sends a payload identified by its client-generated UUID. Only a successful receipt changes the visit to synced. A failed transport stores the attempt count, next retry timestamp and error on the same record; it is never deleted. Backoff is 2, 4, 8, 16, 32 and then 60 seconds per attempt. Manual retry advances the due timestamp for failed/pending records without clearing their attempt count. All due records are processed in creation order, one at a time.

Local mock receipts model a server-side unique idempotency key using SQLite INSERT OR IGNORE. If the server accepts a visit just before the process dies, the next launch recovers the syncing row and replays the same ID; duplicate receipts are ignored. This is a local simulation, not an actual HTTP delivery or remote backup.

For two screens, simple typed state navigation is sufficient; there is no navigation or state-management framework. Android hardware back is handled, including draft discard confirmation. Safe-area layout and accessible controls are included.

## Checks

```sh
npm run check       # TypeScript and Jest
npx expo install --check
npx expo export --platform android --platform ios
```

Verification performed in the build environment (Node 24.24.0):

| Check | Result |
| --- | --- |
| Dependency installation | Passed |
| TypeScript 6.0.3 | Passed |
| Jest | 2 suites, 9 tests passed |
| Expo dependency compatibility | All dependencies up to date |
| Android JavaScript/Hermes export | Passed |
| iOS JavaScript/Hermes export | Passed |
| Native emulator or device execution | Not available; not verified |

The exports validate Metro bundling, not native compilation, installation or interactive UI behavior.

Jest tests the worker without native runtime dependencies. The database test uses Node's built-in SQLite to exercise the actual production SQL with a small async adapter and closes/reopens a file-backed DB. It checks local persistence, retry metadata, recovery and duplicate receipts. This does not substitute for running Expo SQLite on a device.

## Limitations and what I'd do next

- The mock endpoint is entirely local; no HTTP service is deployed. Sync labels mean local mock acknowledgement, not remote backup.
- Sync operates while the app is foregrounded; the OS can suspend work when backgrounded, and nothing is promised after process termination until next launch.
- Uninstalling the app or clearing its data deletes local records.
- Photos and a screen recording were intentionally skipped to focus on reliable core behavior.
- With more time: replace the stub with an authenticated HTTP endpoint enforcing idempotency and timeouts, implement platform-aware background execution and verify interrupted uploads/network transitions on real Android and iOS devices.

## Submission

This is standalone assessment code with no employer code or secrets. A public repository has not been created; the recipient can initialize Git and publish their reviewed version. Suggested first commit: `feat: implement offline-first visit tracker`.

Coding agent usage: the agent was asked to design and implement a compact Expo/TypeScript application, create a durable sync queue, write tests, run checks and prepare this source archive. Review and run it on your own device before submission; do not claim manual device testing unless you have actually performed it.
