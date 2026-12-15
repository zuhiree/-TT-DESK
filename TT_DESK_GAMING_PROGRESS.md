# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a) → `gaming/a3b-pad-to-phone` (A3b) → `gaming/a4-xbox-games` (A4) → `gaming/a5-ps3-games` (A5) → `gaming/a6a-drives` (A6a) → `gaming/a6b-copy-verify` (A6b); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A6b — Copy a game from a drive to the phone, verified: COMPLETED.** With A6a (list and identify, read-only) this completes A6.
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

Each game found on a drive now has **Copy to phone**. TT Desk checks the phone's free space first, copies with a progress bar, speed and time left, then computes SHA-256 of every file on the phone and on the drive and compares them. The copy is written as `<name>.ttpart` and only gets its real name after the check passes, so an emulator never sees a half-copied game. Copies go to `/sdcard/Games/PS2`, `PS3`, `Xbox` or `Xbox360` on the phone. TT Desk never overwrites a game already on the phone and never writes to the drive. If the copy fails (drive unplugged, phone full, files differ) or you cancel, TT Desk says why and offers to remove its unfinished copy; it removes it only after you confirm, and only that `.ttpart` file or folder. One copy runs at a time.

The Gaming Center's **Storage Manager** (A6a) shows the phone and the drives. It shows the Android device's storage (free/total and its console games) and the drives connected to the computer (macOS /Volumes without the startup disk, Windows drive letters without the system drive, Linux /media, /run/media and /mnt), updated every few seconds. **Find games** searches a drive with exactly the same identification as on the phone (PS2, PS3, Xbox, Xbox 360, PS2 BIOS, PS3 system software). What was found is remembered (in TT Desk's own folder, never on the drive), so unplugged drives still appear with their last results and can be forgotten. Nothing is ever written to a drive.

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
| A6a | Storage Manager: phone storage, drives on the computer, console games on them (read-only), remembered drives | 2026-12-15 | Completed (needs a check with your own external drive) |
| A6b | Copy to phone: free-space check, progress, SHA-256 check of every file, `.ttpart` until verified, never overwrite, remove the unfinished copy only after confirmation | 2026-12-15 | Completed (needs a check with your phone and external drive) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**T07 — Hardening before any credentials.** TT Desk's window can today change any saved setting, including the paths of the programs TT Desk runs (adb, scrcpy server) — Audit §4.1. T07 limits the window to a fixed list of settings with checked values (the Gaming settings included), keeps program paths changeable only through TT Desk's own file picker, and prepares encrypted storage (`safeStorage`) for the stream keys of TT Live Studio. Small, testable without hardware, and it must come before T08–T10. (Alternative: T06 Performance Center — phone temperature, battery and CPU/RAM while playing.)

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| T06 | Performance Center: phone temperature/battery while playing, CPU/RAM | — | — |
| T07 | Hardening before credentials: whitelist renderer-writable settings; `safeStorage` | — | — |
| T08–T10 | TT Live Studio (manual keys → Android game to RTMPS → PC capture) | T07 | Your stream keys |
| T11 | Console Hub extras: open official PS Remote Play / Xbox apps on the phone | — | — |
| T16 | Routing engine across all methods | A2–A6 | — |
| T18 | OAuth sign-in for streaming platforms | T08 | Developer apps |
| T19 | Security review, Windows CI tests, release notes, builds | all | — |
| Deferred | T04 Steam on PC, T12/T13 emulators on PC, T14 PC-to-phone streaming, T15 Windows games on the phone | — | You chose Android-only console games; kept for later |

## Files modified in this session (A6b)

New:
- `src/main/transfer.js` — the copy manager: checks the drive is still listed and the game is still inside it, checks the phone's free space (with a 64 MB margin), copies with `adb push` to `<name>.ttpart`, reports progress (size on the phone polled every second), computes SHA-256 on both sides, renames on success; never overwrites; Cancel stops adb; removal of the unfinished copy only on request and only of its own `.ttpart` under `/sdcard/Games`
- `test/gaming-transfer.test.js` — 10 tests with an in-memory fake phone (file, folder, mismatch, drive unplugged, phone full, existing game, leftover `.ttpart`, cancel, cleanup limits, no `sha256sum` on the phone)

Changed:
- `src/main/adb.js` — commands can be stopped (used by Cancel)
- `src/main/main.js`, `src/main/preload.js` — IPC `transfer:start`, `transfer:cancel`, `transfer:cleanup`, `transfer:list`, event `transfer:event`
- `src/renderer/js/ui/storage.js` — Copy to phone buttons, copy cards (progress, speed, time left, result, Cancel, Remove with confirmation, Keep, Show in the Game Library)
- `src/renderer/js/ui/gaming.js` — opening the Game Library after a copy searches the phone again
- `src/main/drives.js` — a test-only switch to use temporary folders as drives (`TTDESK_TEST_DRIVES`)
- `src/renderer/js/mock.js` (simulated copies in the demo), `src/renderer/js/i18n.js` (27 new strings each language, 1 removed), `src/renderer/css/app.css`, `test/fake-adb.js` (can act as a phone backed by a temporary folder), `test/main.test.js` (a real copy through IPC and real shell commands)
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **113 passed, 0 failed** (103 before + 10 copy tests); `main.test.js` now also copies a 3 MB game through IPC with real `df`, `stat`, `sha256sum` and `mv` on a temporary folder standing in for the phone, checks the bytes, and checks a second copy is refused |
| Strings: every key in English and Arabic, every key used defined | 542/542, 0 missing |
| Copy UI checks (18): progress card with speed and time left; buttons disabled during a copy; done with SHA-256 result and emulator-folder hint; Show in the Game Library; drive unplugged message; confirmation naming the exact `.ttpart` path; Keep; Remove; PS3 folder destination; Cancel; no-device hint; Arabic | **18/18 passed, no page errors** |
| Earlier UI checks re-run | A6a 16/16 (one check updated: copying is now a button), A5 13/13, A4 17/17, A3b 25/25, A3a 27/27, A2 23/23, A1 20/20, T01 25/25 |
| Real Electron 43.8.13: copy channels allowed by the preload; copies from a non-drive path, a path climbing out of the drive, a folder sent as a file and a missing file all refused | **7/7 passed, no errors in logs** |
| A real copy to your phone from your drive | **Not possible here** — see the report |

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
- **Copying to a real phone is untested.** Tested with a fake phone (a temporary folder and the same shell commands). The SHA-256 check needs `sha256sum` on the phone (toybox has it on Android 6+); if missing, the copy is kept and marked "copied, not checked".
- One copy at a time. A large PS3 folder is checked file by file, which can take minutes after the copy.
- Emulators do not automatically look in `/sdcard/Games/<console>`; if a game does not appear in the emulator, add that folder in the emulator's settings (TT Desk's own game search finds it).
- Folders that contain symbolic links: links are skipped on the computer side, so the check fails if `adb push` copies them.
- If TT Desk is closed during a copy, the `.ttpart` stays on the phone and the next copy of the same game stops with "an unfinished copy is already on the phone" (remove it from there).
- Drives: tested on Linux with a folder standing in for a drive; macOS /Volumes and Windows drive letters are covered by code paths not run here. On Windows every drive letter except the system drive is listed (internal second disks too), because telling removable from fixed drives needs a system call TT Desk does not make yet.
- A drive is recognised again by its name and size; two drives with the same name and size would share remembered results.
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
2. Check T01–A6b with your phone, controller and an external drive (see the report), then write CONTINUE DEVELOPMENT for the next task (T07 recommended).
