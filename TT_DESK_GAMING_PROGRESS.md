# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a) → `gaming/a3b-pad-to-phone` (A3b); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**A3b — Send the controller to the phone: COMPLETED** (not yet tested with a real phone and controller).
Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

Every TT Desk device window now has a **controller button** (shown while a controller is connected to the computer). Clicking it creates a real game controller on the Android device for each standard-layout controller on the computer (the same virtual Xbox 360-compatible controller scrcpy's own `--gamepad=uhid` creates) and sends its buttons, triggers, sticks and D-pad whenever they change. One window holds the controllers at a time. Before the first use TT Desk checks that the device allows virtual controllers, because scrcpy ends the window's session if it does not. The Controller Center shows the device's support, which window has the controllers, and a Stop button.

## Completed tasks

| ID | Task | Date | Result |
|---|---|---|---|
| T00 | Audit the existing repository, research feasibility, create the documentation set | 2026-12-15 | Completed |
| T01 | Gaming Center shell + Android game library | 2026-12-15 | Completed (needs a check with a real phone) |
| A1 | Device capability scan (any phone) + emulator detection + console readiness pages | 2026-12-15 | Completed (needs a check with a real phone) |
| A2 | PS2 games on the phone: find + identify, BIOS check, library entries, start in the emulator, your test results | 2026-12-15 | Completed (needs a check with a real phone, a PS2 emulator, your own game and BIOS) |
| A3a | Controller Center: controllers on the computer, live view, button test, drift warning, vibration test | 2026-12-15 | Completed (needs a check with your own controller) |
| A3b | Controllers sent to the phone as real game controllers (scrcpy UHID), per window, with a device support check | 2026-12-15 | Completed (needs a check with your phone and controller) |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**A4 — Xbox 360 and original Xbox games on the phone**, the same flow as A2: find the game files (Xbox 360 ISO / XEX folders, original Xbox ISO), identify them from the disc, list them in the Library and on the Xbox page, and start them in aX360e (or hakuX / X1 BOX for original Xbox) inside a TT Desk window. Needs research first on how each emulator accepts a game from another app. No BIOS needed for aX360e and hakuX.

Alternative: **A6** (external drive + verified copying of games to the phone), which also helps PS2.

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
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

## Files modified in this session (A3b)

New:
- `src/renderer/js/gaming/hidpad.js` — pure: the virtual controller (scrcpy's 80-byte HID descriptor, byte-for-byte; Xbox 360 identity 045e:028e), the 15-byte input report from a controller snapshot (sticks, triggers, buttons, D-pad hat), UHID ids 3–10
- `src/renderer/js/padlink.js` — sends controllers to one window's session: UHID_CREATE per controller, UHID_INPUT only when the state changes, UHID_DESTROY on unplug/stop/switch; releases every button when TT Desk is hidden; device support check and failure memory
- `test/gaming-hidpad.test.mjs` — 6 tests

Changed:
- `src/renderer/js/protocol.js` — `uhidCreate`, `uhidInput`, `uhidDestroy` (byte layouts from scrcpy's serialization tests; 3 new tests in `test/protocol.test.mjs`)
- `src/main/parsers.js`, `src/main/adb.js`, `src/main/main.js`, `src/main/preload.js` — IPC `device:uhid`: one fixed read-only adb check whether `/dev/uhid` can be opened
- `src/renderer/js/controller.js` — the controller button on device windows, on/off state, messages, failure handling (session ended right after sending → turned off for that device)
- `src/renderer/js/ui/controllers.js` — Controller Center "Use with your Android device" box is now live (support, Check again, sent-to window, Stop, Android version note)
- `src/renderer/js/gaming/library.js`, `src/renderer/js/ui/gaming.js` — library "Game controller" field points to the window button
- `src/renderer/js/stream.js` — demo windows keep their last control messages (demo mode only, for checking)
- `src/renderer/js/mock.js`, `src/renderer/js/i18n.js` (23 new strings each language, 2 removed), `src/renderer/css/app.css`
- Tests: `test/session.test.js` (controller messages through a real session socket), `test/gaming-caps.test.js`, `test/main.test.js`, `test/fake-adb.js`, `test/gaming-library.test.mjs`
- The six `TT_DESK_GAMING_*.md` files

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **88 passed, 0 failed** (77 before + 6 report + 3 protocol + 1 support check + 1 session socket) |
| HID descriptor compared byte-for-byte with scrcpy v5.0.1 `hid_gamepad.c` | identical (80 bytes) |
| Strings: every key in English and Arabic, every key used defined | 474/474, 0 missing |
| UI checks for A3b with simulated controllers (25): button hidden without a controller; UHID_CREATE on the window's own session (id 3, 045e:028e, scrcpy name, 80-byte descriptor); neutral first report; nothing sent when idle; A = bit 0x0001; D-pad up+right = hat 2; stick/trigger maxima; everything released when TT Desk is hidden and re-sent when visible; second controller = id 4; Controller Center shows support, window and count; unplug destroys only that controller; Stop destroys the rest; library field; moving to another window destroys on the first and creates on the second; closing the window; non-standard controller refused with a message; TV box "Not supported"; Arabic | **25/25 passed, no page errors** |
| Earlier UI checks re-run | A3a 27/27 (one check updated: the phone box is live now), A2 23/23, A1 20/20, T01 25/25 |
| Real Electron 43.8.13: `device:uhid` allowed by the preload, forwarding module loads | **8/8 passed, no errors in logs** |
| Real phone + real controller | **Not possible here** — see the report |

## Known problems

- Emulator requirements are only those each project publishes; meeting them does not mean games run. aPS3e publishes none we could verify, so it always shows "no published requirements".
- hakuX: package `com.rfandango.haku_x` is now known (from its project); the app-name match is kept as a fallback.
- **Starting a PS2 game directly is untested on a real phone.** ES-DE hands games to these emulators as storage-access (SAF) links; from adb TT Desk can only pass a file path (`file://` for ARMSX2, a plain path for NetherSX2). If the emulator refuses or cannot read it, TT Desk opens the emulator in the same window and asks you to pick the game in its own list. Your first test on the 15T decides whether direct start works.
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
2. Check T01, A1, A2, A3a and A3b with your phone and controller (see the report), then write CONTINUE DEVELOPMENT for the next task (A4 recommended, or say A6).
