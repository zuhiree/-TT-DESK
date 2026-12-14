# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branch: `gaming/00-audit` (main is untouched)
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**Phase 0 — Audit and research: COMPLETED.**
No application code has been changed. TT Desk 1.3.0 behaves exactly as before.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**T01 — Gaming Center shell + Android game library.** Add a "Gaming" entry (taskbar and app drawer) that opens a Gaming Center window inside TT Desk with the left navigation from the brief. The first working section is **Game Library**, filled with the real Android games on the connected device (from the existing app list and `isGameApp()`), each with platform "Android", execution method "Android native — runs on the device", status "Supported" (it already runs in TT Desk windows), and a Play button that uses the existing `openApp()`. Sections not built yet show an honest "Coming in a later update" panel with no buttons. English and Arabic strings. Tests: library model unit tests, demo-mode UI check, `npm test` still 23+/23+.

## Remaining tasks (proposed order; each is independently testable)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| T01 | Gaming Center shell + Android game library | — | — |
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

## Files modified in this session

- `TT_DESK_GAMING_PROGRESS.md` (new)
- `TT_DESK_GAMING_CHANGELOG.md` (new)
- `TT_DESK_GAMING_AUDIT.md` (new)
- `TT_DESK_GAMING_TECHNICAL_RESEARCH.md` (new)
- `TT_DESK_GAMING_USER_GUIDE.md` (new)
- `TT_DESK_GAMING_KNOWN_LIMITATIONS.md` (new)

No source, build or configuration file was changed.

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm ci` on Linux, Node 22.23.5 (Electron binary download skipped) | OK |
| `npm test` before writing the documents | 23 passed, 0 failed |
| `npm test` after writing the documents | 23 passed, 0 failed |
| Renderer demo mode in headless Chrome | Loads; connect screen and taskbar render; no JavaScript errors |
| Real Electron + real Android device | Not possible in this environment |

## Known problems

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
2. Approve T01 as the next task, or pick another one from the list.
