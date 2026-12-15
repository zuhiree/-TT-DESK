# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A3a — Controllers on the computer: COMPLETED.**
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

The Gaming Center's **Controller Center** is now live. It lists the game controllers connected to the computer (USB or Bluetooth), shows each one's maker and USB ID, layout and vibration support, draws the controller with live buttons, triggers and sticks, runs a button test (every button, both triggers, all four directions of both sticks), warns about a stick that moves while untouched, and tests vibration (including trigger vibration where the controller reports it). Sending the controller to the phone is A3b.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone) |
| A1 | Device capability scan (any phone) + emulator detection + console readiness pages | 2026-12-15 | Completed (needs a check with a real phone) |
| A2 | PS2 games on the phone: find + identify, BIOS check, library entries, start in the emulator, your test results | 2026-12-15 | Completed (needs a check with a real phone, a PS2 emulator, your own game and BIOS) |
| A3a | Controller Center: controllers on the computer, live view, button test, drift warning, vibration test | 2026-12-15 | Completed (needs a check with your own controller) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A3b — Send the controller to the phone.** TT Desk creates a virtual game controller on the Android device through scrcpy's UHID messages (the same way scrcpy's own `--gamepad=uhid` works, available since scrcpy 2.7) and sends the computer controller's buttons, triggers and sticks to it, so Android games and the PS2 emulators see a real controller. Includes: one controller per player, start/stop per game window, what happens when a controller is unplugged, and a clear message on phones whose Android has no UHID support. Needs your phone and a controller to confirm.

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| A3b | Controllers to the phone: virtual HID gamepad on the device via scrcpy UHID, per game window | A3a | A controller + your phone |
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

## Files modified in this session (A3a)

New:
- `src/renderer/js/gaming/gamepads.js` — pure: controller name/USB-ID parsing (Windows/Linux and macOS formats), maker and button labels (Xbox, PlayStation, Nintendo, generic), vibration support, snapshots, dead zone, drift check, button test
- `src/renderer/js/ui/controllers.js` — the Controller Center page: controller tabs, live picture, axis bars, button test, drift warning, vibration tests; runs only while the page is open
- `test/gaming-gamepads.test.mjs` — 8 tests

Changed:
- `src/renderer/js/ui/gaming.js` — Controller Center is a live page (removed from the "not available yet" list); the live view stops when you leave the page or close the window
- `src/renderer/js/i18n.js` — 36 new strings in each language (1 obsolete removed)
- `src/renderer/css/app.css`
- The six `TT_DESK_GAMING_*.md` files
- No main-process, IPC, settings or build changes.

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **77 passed, 0 failed** (69 before + 8 controller tests) |
| Strings: every key in English and Arabic, every key used defined | 450/450, 0 missing |
| Controller Center UI checks with simulated controllers (27): empty state; Xbox controller with maker, USB ID, layout, vibration; button press lights the picture and counts in the test; half trigger = half bar; stick moves; full test completes; reset; vibration call; drift warning shows and clears; second controller (DualSense) with PlayStation labels, touchpad as extra button, trigger vibration sent to the right controller; non-standard controller by numbers; unplug; leaving and returning to the page; Arabic | **27/27 passed, no page errors** |
| Earlier UI checks re-run (regression) | A2 23/23, A1 20/20, T01 25/25 |
| Real Electron 43.8.13 (Chromium 150): Gamepad API available in TT Desk's window (secure context), Controller Center shows the no-controller state | **8/8 passed, no errors in logs** |
| Real controller | **Not possible here** (no controller in this environment) — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX: package `com.rfandango.haku_x` is now known (from its project); the app-name match is kept as a fallback.
- **Starting a PS2 game directly is untested on a real phone.** ES-DE hands games to these emulators as storage-access (SAF) links; from adb TT Desk can only pass a file path (`file://` for ARMSX2, a plain path for NetherSX2). If the emulator refuses or cannot read it, TT Desk opens the emulator in the same window and asks you to pick the game in its own list. Your first test on the 15T decides whether direct start works.
- Compressed games (CHD/CSO/ZSO/GZ…) are not opened: they are listed only when they sit in a folder named like PS2/AetherSX2/NetherSX2/ARMSX2, and their disc ID is unknown.
- The BIOS check reports what is on the phone; TT Desk cannot set the emulator's BIOS folder. The emulators' own app folders under Android/data may not be readable over adb on every phone.
- The game scan checks at most 150 disc files and 20 BIOS candidates per search, 5 folders deep.
- Controller Center was tested with simulated controllers only. Button order and labels depend on how your computer's system reports each controller; controllers without the standard layout are shown by number.
- Controllers appear only after a button is pressed on them (browser privacy rule), and only while TT Desk's window is visible.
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
2. Check T01, A1, A2 with your phone and A3a with your controller (see the report), then write CONTINUE DEVELOPMENT for the next task (A3b recommended, or say A4).
