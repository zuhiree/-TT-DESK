# TT Desk Gaming — Changelog

All changes made for the TT Desk Gaming project, newest first. The app's own release notes stay in `.github/release-notes.md`.

## 2026-12-15 — A1: Device capability scan + consoles on Android

- New direction: console games run on the Android phone inside emulator apps; TT Desk is the interface. Works with any Android phone.
- **Capability scan** (new IPC `device:caps`): chip, GPU vendor and model, Vulkan version, RAM, CPU architecture, ARMv8.1, free storage and installed apps, in one adb call. Values the phone does not report stay "not reported".
- **PlayStation and Xbox pages are now live.** For PS2, PS3, original Xbox and Xbox 360 they list the Android emulators (ARMSX2, NetherSX2, ARMSX3, aPS3e, hakuX, X1 BOX, aX360e, XenDroid), show whether each is installed, and check the phone against each emulator's published minimum (one ✓ / ✗ / ? chip per requirement). **Open** starts an installed emulator in a landscape TT Desk window; **Google Play** opens the store page on the phone; **Official page** opens the project page in your browser. Emulators the phone is below are not offered. PS4/PS5 and Xbox One/Series are shown as not possible on Android, with the official Remote Play / cloud alternatives.
- **Android Gaming** shows the new "Gaming capabilities of this device" card with a **Check again** button.
- `openApp()` accepts `{ game, name }` (existing callers unchanged).
- 18 new tests (parser + readiness) and an IPC test against a fake device. `npm test`: 51/51.

## 2026-12-15 — T01: Gaming Center shell + Android game library

- New **Gaming Center** window, opened from a new gamepad button next to the apps button in the taskbar, or from the "Gaming Center" tile in the app drawer.
- Navigation with the 13 sections from the brief. Working now: **Gaming Home** (connected device, number of games, games playing now, explanation of the seven ways a game can run), **Game Library**, **Android Gaming** (device facts, games with Play buttons, Open Phone Screen) and **Settings** (game hints toggle, shortcuts to TT Desk window and video settings).
- **Game Library**: the real Android games on the connected device, with search, platform filter, and a details panel. Each game shows how it runs (Android native), which device runs it and which device encodes the picture, compatibility status with its reason, where it is shown (window or Phone Screen), launch status, the device it is installed on, CPU architecture (only if the device reports it), saved keyboard controls, and controller support (not yet). Play opens the game with TT Desk's existing app windows; a running game shows a green dot and a "Show" button.
- Sections not built yet (PC, Steam, PlayStation, Xbox, Retro, TT Live Studio, Storage, Controllers, Performance) show a "Not available yet" page with a description and no buttons.
- New pure module `src/renderer/js/gaming/library.js` (execution methods, statuses, entries, search/filter, Play rules) with 10 unit tests.
- English and Arabic (RTL) strings for everything new.
- No change to the main process, IPC, settings format, build or dependencies. Tests: 33/33.

## 2026-12-15 — T00: Audit and research (documentation only)

- Added `TT_DESK_GAMING_AUDIT.md`: architecture, modules, build and CI, security review and gap analysis of TT Desk 1.3.0 (commit `4f2891f`).
- Added `TT_DESK_GAMING_TECHNICAL_RESEARCH.md`: execution-method vocabulary and feasibility/licensing for Windows-on-Android, retro, PlayStation, Xbox, Steam, PC-to-phone streaming, YouTube/Twitch/Kick streaming, controllers, storage, secrets and monitoring.
- Added `TT_DESK_GAMING_PROGRESS.md` with the task plan (T01–T19).
- Added `TT_DESK_GAMING_USER_GUIDE.md` and `TT_DESK_GAMING_KNOWN_LIMITATIONS.md`.
- No application code, settings, build files or dependencies changed. `npm test`: 23/23 passed before and after.
