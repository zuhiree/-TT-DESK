# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00), `gaming/01-gaming-center` (T01, built on T00). `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**T01 — Gaming Center shell + Android game library: COMPLETED.**
TT Desk now has a Gaming Center window (taskbar button and app-drawer tile). Working sections: Gaming Home, Game Library, Android Gaming, Settings. The other nine sections show an honest "Not available yet" page with no buttons. All existing TT Desk features behave as before.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone on your computer) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**T02 — Controller Center on the PC.** Detect Xbox, PlayStation, USB and Bluetooth controllers with the browser Gamepad API (no native module), show connection status, and a live input tester (every button, trigger and stick with real values). Add it as the working "Controller Center" section. Tests: unit tests for the gamepad state/mapping model; UI check with a simulated gamepad; your own controller for a final check.

## Remaining tasks (proposed order; each is independently testable)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| T02 | Controller Center on the PC: detect gamepads (Gamepad API), live input test, connection status | T01 | A controller to confirm |
| T03 | Forward a PC gamepad to the Android device (scrcpy UHID gamepad) + per-game profile | T02 | Test on your phone / TV box |
| T04 | Steam detection: parse `libraryfolders.vdf` + `appmanifest_*.acf`, list installed games with size and drive, launch via `steam://rungameid/` | T01 | Test on a PC with Steam |
| T05 | Storage Manager (read-only): computer drives + free space, phone storage via adb, missing-drive detection for library paths | T01 | — |
| T06 | Performance Center: live CPU/RAM, phone battery/temperature, Wi-Fi/ADB latency; "not exposed" for missing sensors | T01 | — |
| T07 | Hardening before credentials: whitelist renderer-writable settings; `safeStorage` secret store with tests | — | — |
| T08 | TT Live Studio 1: destinations (YouTube / Twitch / Kick) in manual mode (server URL + stream key, encrypted), validation, LIVE button disabled until valid | T07 | Your stream keys for a real test |
| T09 | TT Live Studio 2: FFmpeg component (download + checksum) and Workflow B — Android game → RTMPS with H.264 copy + AAC audio, live stats | T08 | A test stream to an unlisted/private channel |
| T10 | TT Live Studio 3: Workflow A — PC screen/window capture → hardware encode → RTMPS; microphone; low-power preset | T09 | Test on your computers |
| T11 | Console Hub: detect and open official PS Remote Play / Xbox app / Xbox Cloud Gaming on PC and phone, with honest labels | T01 | Your console accounts stay in the official apps |
| T12 | Retro: RetroArch detection, user ROM folders, launch on PC/phone | T01 | Your own ROMs/BIOS |
| T13 | Emulator pathways: detect + launch PCSX2, RPCS3, Xenia, shadPS4 with user-supplied files; experimental labels | T12 | — |
| T14 | PC-to-phone streaming: Sunshine detection, Moonlight on phone via adb, diagnostics | T01 | Test on your PC + phone |
| T15 | Windows-on-Android pathway: detect Winlator on the phone, push a DRM-free game folder with checksum, open the app | T05 | Your phone + a DRM-free game you own |
| T16 | Smart detection and routing engine (platform, arch, API, method, status with source) | T04, T11–T15 | — |
| T17 | Storage transfers with progress, resume and integrity verification; portable library manifest | T05 | External drive |
| T18 | OAuth sign-in for YouTube / Twitch / Kick (PKCE, loopback) | T08 | Register developer apps |
| T19 | Security review, Windows CI tests, release notes, user guide, known limitations, builds | all | — |

## Files modified in this session (T01)

New:
- `src/renderer/js/gaming/library.js` — pure library model (platforms, execution methods, statuses, Android entries, search/filter, Play rules)
- `src/renderer/js/ui/gaming.js` — Gaming Center window
- `test/gaming-library.test.mjs` — 10 unit tests

Changed:
- `src/renderer/js/ui/taskbar.js` — Gaming Center button next to the apps button
- `src/renderer/js/ui/drawer.js` — "Gaming Center" tile in the app drawer
- `src/renderer/js/main.js` — `?open=gaming[:section]` test/screenshot hook (same mechanism as `?open=settings`)
- `src/renderer/js/icons.js` — 6 generic icons (no brand logos) + Gaming Center tile icon
- `src/renderer/js/i18n.js` — 116 new strings in English and the same 116 in Arabic
- `src/renderer/css/app.css` — Gaming Center styles
- The six `TT_DESK_GAMING_*.md` files

No main-process, IPC, build, dependency or settings-format change.

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` (old 23 + 10 new library tests) | **33 passed, 0 failed** |
| English/Arabic string check (every key in both languages, every key used by the Gaming Center defined) | 332/332 keys in both; 0 missing |
| Demo-mode UI checks in headless Chrome (25 checks): window opens; 13 sections; library lists the demo games and excludes non-games; search and platform chips; details show method, runs-on, encoder, status and reason; Play opens a real game window; running dot and "Show" after launch; Android section; planned sections have no buttons; Settings toggle really changes `gameHints`; opens TT Desk Settings; taskbar button and drawer tile; no-device state; Arabic RTL; TV box shows "Phone Screen"; regression: app window + Phone Screen + Settings still open | **25/25 passed, no page errors** |
| Real Electron 43.8.13 launch (Linux, virtual display, no phone): preload bridge, taskbar, Gaming Center opens, no-device prompt; main and renderer logs | **4/4 passed, no errors in logs** |
| Real Android device | **Not possible here** — please check on your computer (see report) |

## Known problems

- Game detection is by package/app name (the existing TT Desk rule): a few non-games can appear and some games can be missed. System apps are left out of the library (they are game hubs such as "Game Launcher").
- When no device is connected, TT Desk's connect screen covers the desktop (existing behaviour), so the Gaming Center is reached after connecting.
- Renderer may write any setting key, including executable paths (see Audit §4.1). Fix planned in T07.
- CI runs no tests on Windows.
- Electron 43 (needed for macOS 12) reaches end of life in January 2027.
- scrcpy 5.1 exists; TT Desk is pinned to 5.0.1 (fine for now).

## Blocked features (need hardware, accounts or decisions)

- Windows games running on Android: depends on a third-party compatibility app and your phone's GPU; prototype needs your device (T15).
- Game/system audio capture on macOS 12 for live streaming: not provided by the OS.
- OAuth sign-in for streaming platforms: needs developer apps registered by you (T18).
- PS4/PS5/Xbox One/Series games on Android: only through official Remote Play or cloud — never native.
- Any compatibility status other than "Not Tested": needs a real test.

## Decisions waiting for you

1. Keep supporting macOS 12 (stay on Electron 43 after January 2027) or require macOS 13+ (Electron 44+)?
2. Check T01 with your phone (see the report), then approve T02 or pick another task from the list.
