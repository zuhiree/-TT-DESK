# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a) → `gaming/a3b-pad-to-phone` (A3b) → `gaming/a4-xbox-games` (A4); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A4 — Xbox 360 and original Xbox games on the phone: COMPLETED** (not yet tested with a real phone, emulator and game).
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

One game search now finds PS2, Xbox and Xbox 360 games on the phone. Xbox and Xbox 360 discs are recognised from their own file system (XDVDFS, all four known layouts), which also gives the title ID and, for original Xbox games, the game's real name; extracted Xbox 360 games (a folder with default.xex) are found too. The Xbox page lists them per console, the Game Library has an Xbox filter, and **Try** starts a game in aX360e or XenDroid (Xbox 360) or hakuX or X1 BOX (Xbox) in a TT Desk window, with ES-DE's launch rules. PS3 games (A5) and Xbox One/Series (not possible) have no games block.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone) |
| A1 | Device capability scan (any phone) + emulator detection + console readiness pages | 2026-12-15 | Completed (needs a check with a real phone) |
| A2 | PS2 games on the phone: find + identify, BIOS check, library entries, start in the emulator, your test results | 2026-12-15 | Completed (needs a check with a real phone, a PS2 emulator, your own game and BIOS) |
| A3a | Controller Center: controllers on the computer, live view, button test, drift warning, vibration test | 2026-12-15 | Completed (needs a check with your own controller) |
| A3b | Controllers sent to the phone as real game controllers (scrcpy UHID), per window, with a device support check | 2026-12-15 | Completed (needs a check with your phone and controller) |
| A4 | Xbox 360 and original Xbox games on the phone: find + identify (XDVDFS, title ID), library, start in aX360e / XenDroid / hakuX / X1 BOX | 2026-12-15 | Completed (needs a check with a real phone, emulator and your own game) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A5 — PS3 games on the phone**, the same flow: find PS3 games (disc ISO with PS3_DISC.SFB, or a game folder with PS3_GAME/USRDIR/EBOOT.BIN), read the game's name and ID from PARAM.SFO, check that the official PS3 system software file is on the phone (report only; TT Desk never provides it), list them, and start them in ARMSX3 or aPS3e in a TT Desk window. Needs research first on how each accepts a game (ES-DE lists ARMSX3 `com.armsx3/com.armsx2.Main` and aPS3e `aenu.aps3e/aenu.aps3e.EmulatorActivity`).

Alternative: **A6** (external drive library + verified copying of games to the phone).

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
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

## Files modified in this session (A4)

Changed:
- `src/main/discs.js` — XDVDFS (volume at sector 32 of the game partition; partitions at 0 / 0xFD90000 / 0x2080000 / 0x18300000 as in XboxDev's extract-xiso), directory tree, default.xbe certificate (title ID like MS-004 + title name), default.xex execution info (title ID); `.xiso` and `default.xex` in the search; launch command accepts no action (XenDroid), aX360e's own action, and string extras with a path or file URI; allow-list adds the four Xbox emulators
- `src/main/games.js` — `scanAll()`: one search for PS2, Xbox and Xbox 360 (Xbox checked after ISO 9660, because full Xbox 360 images start with a small video partition); extracted Xbox 360 folders
- `src/main/main.js` — `games:scan` returns all consoles
- `src/renderer/js/gaming/consoles.js` — launch recipes for aX360e, XenDroid, hakuX, X1 BOX (ES-DE)
- `src/renderer/js/gaming/library.js` — file name kept next to the name from the disc
- `src/renderer/js/ui/gaming.js` — one games search for all consoles; games block on the Xbox 360 and Xbox cards; details by console (title ID, file name, how it was recognised); emulator choice per console
- `src/renderer/js/mock.js` (demo Xbox / Xbox 360 games, invented), `src/renderer/js/i18n.js` (8 new strings each language, 1 removed, 1 reworded)
- Tests: `test/iso-helper.js` (synthetic XDVDFS images, XBE, XEX), `test/gaming-discs.test.js` (+5), `test/gaming-consoles.test.mjs`, `test/main.test.js`
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **93 passed, 0 failed** (88 before + 5 Xbox: XDVDFS, XBE/XEX, launch commands, scan of XISO + XGD1 + XGD3 images + extracted folder, launch) |
| Strings: every key in English and Arabic, every key used defined | 481/481, 0 missing |
| Xbox UI checks (17): Xbox 360 and Xbox cards list games with title IDs and disc names; Try with aX360e installed; no start button and a note when no Xbox emulator is installed; Try opens a named window; Library Xbox filter; details by console; button to the Xbox page; folder game; It works; search by title ID; TV box; Arabic | **17/17 passed, no page errors** |
| Earlier UI checks re-run | A3b 25/25, A3a 27/27, A2 23/23 (selectors renamed), A1 20/20, T01 25/25 (Library now also has an Xbox chip) — the A3b run caught a demo answer lost during this task, fixed before commit |
| Real Electron 43.8.13: Xbox page, `games:scan` allowed | **8/8 passed, no errors in logs** |
| Real phone, real emulator, real game | **Not possible here** — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX: package `com.rfandango.haku_x` is now known (from its project); the app-name match is kept as a fallback.
- **Starting a PS2 game directly is untested on a real phone.** ES-DE hands games to these emulators as storage-access (SAF) links; from adb TT Desk can only pass a file path (`file://` for ARMSX2, a plain path for NetherSX2). If the emulator refuses or cannot read it, TT Desk opens the emulator in the same window and asks you to pick the game in its own list. Your first test on the 15T decides whether direct start works.
- **Starting Xbox / Xbox 360 games directly is untested on a real phone**, like PS2: ES-DE hands these emulators storage-access links; TT Desk passes a file path (aX360e: `file://` in its `game_uri` extra). If refused, the emulator opens in the window instead.
- Xbox 360 games in other formats (Games on Demand / XBLA packages, .zar, compressed images) and extracted original Xbox folders are not found; only ISO/XISO images and Xbox 360 folders with default.xex.
- Compressed games (CHD/CSO/ZSO/GZ…) are not opened: they are listed only when they sit in a folder named like PS2/AetherSX2/NetherSX2/ARMSX2, and their disc ID is unknown.
- The BIOS check reports what is on the phone; TT Desk cannot set the emulator's BIOS folder. The emulators' own app folders under Android/data may not be readable over adb on every phone.
- The game scan checks at most 150 disc files and 20 BIOS candidates per search, 5 folders deep.
- Controller Center was tested with simulated controllers only. Button order and labels depend on how your computer's system reports each controller; controllers without the standard layout are shown by number.
- Controllers appear only after a button is pressed on them (browser privacy rule), and only while TT Desk's window is visible.
- **Controllers on the phone are untested on real hardware.** On Android 15+ scrcpy ties the virtual controllers to the window's display; on older Android they may act on whichever app has focus (click inside the game window once). Whether each game or emulator reacts to the virtual Xbox 360 controller must be tried.
- If a device refuses the virtual controller even though `/dev/uhid` opens, scrcpy ends that window's session; TT Desk then turns sending off for that device and says so.
- Only standard-layout controllers are sent; no vibration from the phone back to the controller (scrcpy's virtual controller has no output report).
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
2. Check T01–A4 with your phone and controller (see the report), then write CONTINUE DEVELOPMENT for the next task (A5 recommended, or say A6).
