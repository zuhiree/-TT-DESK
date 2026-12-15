# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A2 — PS2 games on the phone, started from TT Desk: COMPLETED** (scope note: sending games with progress and a checksum check moved to A6, which handles all copying to the phone).
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

TT Desk now finds PS2 game files on the phone (internal storage and SD card), recognises real PS2 discs by reading the disc's own boot file (SYSTEM.CNF → disc ID such as SLUS-20946), checks whether a real PS2 BIOS file is on the phone (report only), lists the games in the Game Library and on the PlayStation page, and starts a game in ARMSX2 or NetherSX2 inside a TT Desk window. Games stay **Not tested** with a **Try** button until you mark them **It works** (then **Play**) or **It doesn't work**.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone) |
| A1 | Device capability scan (any phone) + emulator detection + console readiness pages | 2026-12-15 | Completed (needs a check with a real phone) |
| A2 | PS2 games on the phone: find + identify, BIOS check, library entries, start in the emulator, your test results | 2026-12-15 | Completed (needs a check with a real phone, a PS2 emulator, your own game and BIOS) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A3 — Controllers.** Detect gamepads connected to the computer (Gamepad API), show a live tester, and forward the gamepad to the phone as a real Android gamepad through scrcpy's UHID messages, so PS2 games (and every Android game) can be played with a controller. Splits into A3a (detection + tester, no phone needed) and A3b (forwarding to the phone).

Alternative if you prefer more consoles first: **A4** (Xbox 360 / original Xbox games, same flow as A2).

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| A3 | Controllers: detect PC gamepads (Gamepad API), live tester, forward to the phone as a real gamepad (scrcpy UHID) | A1 | A controller + your phone |
| A4 | Xbox 360 and original Xbox games: same flow as A2 for aX360e / hakuX (no BIOS needed) | A2 | Test on your phone |
| A5 | PS3 games: firmware file check, same flow for ARMSX3 | A2 | Test on your phone |
| A6 | External drive library + sending games: detect the drive on the computer, list its games, copy to the phone with progress and checksum verification (also from the computer), missing-drive handling | A2 | An external drive |
| T05 | Storage Manager (read-only): computer drives, phone storage | — | — |
| T06 | Performance Center: phone temperature/battery while playing, CPU/RAM | — | — |
| T07 | Hardening before credentials: whitelist renderer-writable settings; `safeStorage` | — | — |
| T08–T10 | TT Live Studio (manual keys → Android game to RTMPS → PC capture) | T07 | Your stream keys |
| T11 | Console Hub extras: open official PS Remote Play / Xbox apps on the phone | — | — |
| T16 | Routing engine across all methods | A2–A6 | — |
| T18 | OAuth sign-in for streaming platforms | T08 | Developer apps |
| T19 | Security review, Windows CI tests, release notes, builds | all | — |
| Deferred | T04 Steam on PC, T12/T13 emulators on PC, T14 PC-to-phone streaming, T15 Windows games on the phone | — | You chose Android-only console games; kept for later |

## Files modified in this session (A2)

New:
- `src/main/discs.js` — pure: ISO 9660 reading (2048- and raw 2352-byte sectors), SYSTEM.CNF parsing (PS2 / PS1 / PS3 told apart), PS2 BIOS header check, device scan command, safe `am start` builder (allow-listed emulator packages, VIEW/MAIN only, shared-storage paths only, quoted arguments)
- `src/main/games.js` — `GameScanner`: lists files over adb, reads only the few sectors needed (`adb exec-out dd`), checks BIOS candidates, launches with fallback to the next known activity
- `test/gaming-discs.test.js` — 12 tests (synthetic ISO images, raw CD images, BIOS check, launch command validation, scanner against an in-memory device, allow-list in step with the catalog)
- `test/iso-helper.js` — builds tiny synthetic ISO images for tests (no real games)

Changed:
- `src/main/main.js`, `src/main/preload.js` — IPC channels `games:scan` and `emu:launch`
- `src/renderer/js/gaming/consoles.js` — launch recipes for ARMSX2 and NetherSX2 (from ES-DE's Android rules), more package names (ARMSX2 builds, NetherSX2 Turnip builds, `com.armsx3`, `aenu.aps3e.premium`, hakuX `com.rfandango.haku_x`), `launchSpec()`, `gameLaunchers()`
- `src/renderer/js/gaming/library.js` — emulated game entries, `LAUNCH.EMULATOR`, `canTry()` (Try vs Play), test records, search by disc ID / file location
- `src/renderer/js/controller.js` — `openEmulatorGame()`: new TT Desk window → virtual display → `am start` on that display; if the emulator refuses, the emulator opens in the window instead and TT Desk says so
- `src/renderer/js/ui/gaming.js` — PS2 games block on the PlayStation page (games, BIOS status, emulator choice, Find games again, how to add games), PS2 games in the Game Library with their own details panel and It works / It doesn't work / Clear
- `src/renderer/js/mock.js` — demo PS2 scan (invented titles, no real games) and launch
- `src/renderer/js/i18n.js` — 33 new strings in each language
- `src/renderer/css/app.css`, `test/fake-adb.js`, `test/main.test.js`, `test/gaming-library.test.mjs`, `test/gaming-consoles.test.mjs`
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **69 passed, 0 failed** (51 before + 12 disc/scanner + 4 library + 2 catalog; the main-process test now also scans a synthetic PS2 disc on a fake device through IPC and launches it) |
| Strings: every key in English and Arabic, every key used defined | 415/415, 0 missing (one dynamic key, `supportCups1–3`, was already like that) |
| Demo-mode UI checks for A2 (23): PS2 games listed with disc IDs; **Try** (never Play) while not tested; Try opens the game in a new TT Desk window named after the game; running game shows **Show** and does not open twice; Library PlayStation chip and filter; details (emulation, runs in ARMSX2 on the device, disc ID, path, how it was recognised); It works → Supported + Play; It doesn't work → Unsupported + Try; Clear; search by disc ID; Find games again; TV box: no games + BIOS guidance; Arabic | **23/23 passed, no page errors** |
| A1 UI checks re-run (regression) | **20/20 passed** |
| T01 UI checks re-run | **25/25 passed** (one check updated: the Library now also has a PlayStation chip in demo mode) |
| Real Electron 43.8.13: Gaming Center, PlayStation page, `games:scan` and `emu:launch` allowed by the preload, launch refused without an emulator | **9/9 passed, no errors in logs** |
| Real phone, real emulator, real game | **Not possible here** — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX: package `com.rfandango.haku_x` is now known (from its project); the app-name match is kept as a fallback.
- **Starting a PS2 game directly is untested on a real phone.** ES-DE hands games to these emulators as storage-access (SAF) links; from adb TT Desk can only pass a file path (`file://` for ARMSX2, a plain path for NetherSX2). If the emulator refuses or cannot read it, TT Desk opens the emulator in the same window and asks you to pick the game in its own list. Your first test on the 15T decides whether direct start works.
- Compressed games (CHD/CSO/ZSO/GZ…) are not opened: they are listed only when they sit in a folder named like PS2/AetherSX2/NetherSX2/ARMSX2, and their disc ID is unknown.
- The BIOS check reports what is on the phone; TT Desk cannot set the emulator's BIOS folder. The emulators' own app folders under Android/data may not be readable over adb on every phone.
- The game scan checks at most 150 disc files and 20 BIOS candidates per search, 5 folders deep.
- The capability scan and the game scan have only been tested against recorded outputs, synthetic discs and a fake device; real phones may behave differently (check on your phone).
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
2. Check T01 + A1 + A2 with your phone (see the report), then write CONTINUE DEVELOPMENT for the next task (A3 recommended, or say A4).
