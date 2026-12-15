# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a) → `gaming/a3b-pad-to-phone` (A3b) → `gaming/a4-xbox-games` (A4) → `gaming/a5-ps3-games` (A5); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A5 — PS3 games on the phone: COMPLETED** (not yet tested with a real phone, emulator and game).
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

The game search now also finds PS3 games: disc images (ISO with PS3_DISC.SFB) and game folders (disc layout with PS3_GAME, or hard-disk layout), named and identified from their PARAM.SFO (title and title ID), and the official PS3 system software file PS3UPDAT.PUP with its version (only reported; installed inside the emulator; TT Desk never provides it and links to PlayStation's official page). PS3 games appear on the PlayStation page and in the Library, and **Try** starts them in ARMSX3 or aPS3e. For PS3, ES-DE passes plain file paths, which TT Desk can do over adb, so direct start is more likely to work than for PS2/Xbox.

All four console families with Android emulators (PS2, PS3, Xbox, Xbox 360) are now covered.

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
| A5 | PS3 games on the phone: ISO and game folders via PARAM.SFO, system software file check, start in ARMSX3 / aPS3e | 2026-12-15 | Completed (needs a check with a real phone, emulator, system software and your own game) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A6 — External drive library and verified copying to the phone.** Detect a drive plugged into the computer, list the console games on it (same identification as on the phone: PS2, PS3, Xbox, Xbox 360), and copy a chosen game to the phone with a progress bar, free-space check before starting, and a checksum check after copying (SHA-256 on both sides), including whole PS3 game folders. Handles a drive that is unplugged mid-copy. Never formats, partitions or deletes anything on the drive. Needs an external drive to confirm.

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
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

## Files modified in this session (A5)

Changed:
- `src/main/discs.js` — PARAM.SFO reader (format as in RPCS3's PSF loader), PS3 check (category DG/HG with PS3_SYSTEM_VER), game folder for a PARAM.SFO, PS3UPDAT.PUP header ("SCEUF", as in RPCS3's PUP loader) and version text (entry 0x100); `PARAM.SFO` and `*.pup` in the search; aPS3e action and the PS3 emulators in the allow-list
- `src/main/games.js` — PS3 discs read PS3_GAME/PARAM.SFO; PS3 game folders; system software files with version; `firmware.ps3` in the result
- `src/renderer/js/gaming/consoles.js` — launch recipes: ARMSX3 (no action, `path` extra with the plain path; Play build assumed to share the activity), aPS3e (own action; ISO as `iso_uri`, folder as plain `game_dir`); `launchSpec(em, pkg, kind)` with a folder variant
- `src/renderer/js/gaming/library.js` — game folders use the emulator's folder recipe
- `src/renderer/js/ui/gaming.js` — PS3 games block on the PlayStation page with the system software status and a button to PlayStation's official page; PS3 details
- `src/renderer/js/mock.js` (demo PS3 games and system software file, invented; demo launches recorded), `src/renderer/js/i18n.js` (9 new strings each language)
- Tests: `test/iso-helper.js` (sub-folders in ISO images, PARAM.SFO and PUP builders), `test/gaming-discs.test.js` (+4), `test/gaming-consoles.test.mjs`, `test/gaming-library.test.mjs` (+1)
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **98 passed, 0 failed** (93 before + 4 PS3 + 1 library) |
| Strings: every key in English and Arabic, every key used defined | 490/490, 0 missing |
| PS3 UI checks (13): PS3 card lists a disc and a folder game with title IDs; system software found with version 4.93 and install note; Try with aPS3e; folder game sent with `game_dir` (plain path), ISO with `iso_uri`; second game in the same emulator replaces the first window; Library count; folder and disc details; TV box: no games, system software missing, official page button opens Sony's page; Arabic | **13/13 passed, no page errors** |
| Earlier UI checks re-run | A4 17/17, A3b 25/25, A3a 27/27, A2 23/23 (PlayStation count now 5), A1 20/20, T01 25/25 |
| Real Electron 43.8.13: `games:scan` allowed; a valid PS3 launch passes validation and stops only at adb (no device); an unknown action is refused before adb | **9/9 passed, no errors in logs** |
| Real phone, real emulator, real game | **Not possible here** — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX: package `com.rfandango.haku_x` is now known (from its project); the app-name match is kept as a fallback.
- **Starting a PS2 game directly is untested on a real phone.** ES-DE hands games to these emulators as storage-access (SAF) links; from adb TT Desk can only pass a file path (`file://` for ARMSX2, a plain path for NetherSX2). If the emulator refuses or cannot read it, TT Desk opens the emulator in the same window and asks you to pick the game in its own list. Your first test on the 15T decides whether direct start works.
- **Starting Xbox / Xbox 360 games directly is untested on a real phone**, like PS2: ES-DE hands these emulators storage-access links; TT Desk passes a file path (aX360e: `file://` in its `game_uri` extra). If refused, the emulator opens in the window instead.
- **PS3 direct start is untested on a real phone.** Folders go to ARMSX3/aPS3e as plain paths (as ES-DE does); aPS3e gets ISOs as a `file://` link where ES-DE uses a storage-access link. ARMSX3's Google Play build is assumed to use the same activity as the GitHub build (unverified; if not, the emulator opens instead).
- PS3: PSN packages (.pkg) and games installed inside an emulator are not listed. Whether a dump works depends on the emulator (some need decrypted dumps or key files); TT Desk does not check this.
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
2. Check T01–A5 with your phone and controller (see the report), then write CONTINUE DEVELOPMENT for the next task (A6 recommended).
