# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A1 — Device capability scan + consoles on Android: COMPLETED.**
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

The Gaming Center's PlayStation and Xbox pages now check the connected phone and show, per console, which emulators exist, whether each is installed, whether the phone meets each emulator's published minimum (with the reason for every requirement), and Open / Get buttons. PS4/PS5 and Xbox One/Series are shown as not possible on Android, with the official alternatives.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone) |
| A1 | Device capability scan (any phone) + emulator detection + console readiness pages | 2026-12-15 | Completed (needs a check with a real phone) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A2 — PS2 games on the phone, started from TT Desk.**
1. Find the PS2 game files already on the phone, and send games from the computer or an external drive to the phone with progress and a checksum check.
2. Check that a PS2 BIOS is in place (only report; never provide one).
3. Start a chosen game directly in ARMSX2 or NetherSX2 inside a TT Desk window. This needs a research step first: which launch intent each emulator accepts (ES-DE's Android launch rules are the reference). Where an emulator cannot be started with a game, TT Desk opens the emulator and says so.

Games get the "Emulation — runs on the device" method and stay "Not tested" until you play them.

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| A2 | PS2 games: find/send game files, BIOS check, direct launch in the emulator, library entries | A1 | Test on your 15T with your own PS2 game + BIOS |
| A3 | Controllers: detect PC gamepads (Gamepad API), live tester, forward to the phone as a real gamepad (scrcpy UHID) | A1 | A controller + your phone |
| A4 | Xbox 360 and original Xbox games: same flow as A2 for aX360e / hakuX (no BIOS needed) | A2 | Test on your phone |
| A5 | PS3 games: firmware file check, same flow for ARMSX3 | A2 | Test on your phone |
| A6 | External drive library: detect the drive on the computer, list its games, copy to the phone with verification, missing-drive handling | A2 | An external drive |
| T05 | Storage Manager (read-only): computer drives, phone storage | — | — |
| T06 | Performance Center: phone temperature/battery while playing, CPU/RAM | — | — |
| T07 | Hardening before credentials: whitelist renderer-writable settings; `safeStorage` | — | — |
| T08–T10 | TT Live Studio (manual keys → Android game to RTMPS → PC capture) | T07 | Your stream keys |
| T11 | Console Hub extras: open official PS Remote Play / Xbox apps on the phone | — | — |
| T16 | Routing engine across all methods | A2–A6 | — |
| T18 | OAuth sign-in for streaming platforms | T08 | Developer apps |
| T19 | Security review, Windows CI tests, release notes, builds | all | — |
| Deferred | T04 Steam on PC, T12/T13 emulators on PC, T14 PC-to-phone streaming, T15 Windows games on the phone | — | You chose Android-only console games; kept for later |

## Files modified in this session (A1)

New:
- `src/renderer/js/gaming/consoles.js` — emulator catalog (verified packages, sources, published requirements), requirement checks, console readiness
- `test/gaming-caps.test.js` — 6 tests for the capability parser
- `test/gaming-consoles.test.mjs` — 12 tests for readiness

Changed:
- `src/main/parsers.js` — `deviceCapsCommand()` and `parseDeviceCaps()` (chip, GPU vendor/model, Vulkan version, RAM, ABIs, ARMv8.1, free storage, installed packages)
- `src/main/adb.js` — `caps(serial)`
- `src/main/main.js`, `src/main/preload.js` — new IPC channel `device:caps`
- `src/renderer/js/ui/gaming.js` — live PlayStation and Xbox pages, capability card in Android Gaming, emulation marked "partly available" on Home
- `src/renderer/js/controller.js` — `openApp(pkg, where, opts)` accepts `{ game, name }` so emulators open in a landscape game window (existing callers unchanged)
- `src/renderer/js/mock.js` — demo capabilities (Snapdragon phone, 32-bit TV box)
- `src/renderer/js/i18n.js` — 52 new strings in each language (2 obsolete ones removed)
- `src/renderer/css/app.css`, `test/fake-adb.js`, `test/main.test.js`
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **51 passed, 0 failed** (33 before + 6 parser + 12 readiness; the main-process test now also scans a fake device through IPC) |
| Strings: every key in English and Arabic, every key used defined | 382/382, 0 missing |
| Demo-mode UI checks (20): live PlayStation/Xbox pages; PS2 ready with installed ARMSX2 and **Open** starts it in a landscape TT Desk window; PS3 ARMSX3 meets minimum but not recommended; aPS3e "no published requirements"; Google Play button opens a device window; Xbox 360 ready with aX360e; XenDroid has no Get button (no verified source); hakuX official-page button; PS4/PS5 and Xbox One/Series "not possible" with alternatives; rescan; capability card; 32-bit TV box: everything below minimum with the reason and no Get buttons; no-device prompt; Arabic RTL | **20/20 passed, no page errors** |
| T01 UI checks re-run (regression) | **25/25 passed** |
| Real Electron 43.8.13 launch: Gaming Center, PlayStation page, `device:caps` allowed by the preload | **6/6 passed, no errors in logs** |
| Real phone (your Xiaomi 15T) | **Not possible here** — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX's package name is not verified; TT Desk finds it by its app name.
- The capability scan has only been tested against recorded outputs and a fake device; real phones may print values differently (A1 check on your phone).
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
2. Check T01 + A1 with your phone (see the report), then write CONTINUE DEVELOPMENT for A2.
