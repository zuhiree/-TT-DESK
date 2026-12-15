# TT Desk Gaming — Changelog

All changes made for the TT Desk Gaming project, newest first. The app's own release notes stay in `.github/release-notes.md`.

## 2026-12-16 — T09a: text overlay on live streams

- TT Live Studio: **Text overlay on the stream** — your text on the game picture, 6 positions, 3 sizes, with a preview on the chosen window's current picture. The setting is kept. Arabic and every other script are drawn by the window.
- Off by default: the phone's picture is passed through untouched as before. On: this computer re-encodes the picture. The encoder is chosen by a one-second test: Apple VideoToolbox on Mac; NVENC, Quick Sync or AMF on Windows; x264 otherwise. It uses constant bitrate and a keyframe every 2 seconds.
- The check gets an **Overlay** item (encoder and bit rate, or why the stream will go out without it); it never blocks going live.
- When the computer cannot keep up, the overlay is turned off by itself and the stream reconnects with the phone's picture; if re-encoding fails to start, the stream goes on without it. Live Studio says why.
- Only a checked PNG and a position name reach the main process; the picture is a private temporary file, deleted when the stream ends.
- 12 new tests (186/186), 2 of them end to end with the real ffmpeg.

## 2026-12-15 — T16a: one answer to "how does this game run?" on every page

- New `route.js` decides, for every game, the one button it gets — **Show window**, **Play** (verified), **Try** (a real way to start it, not confirmed) — or no button with the reason (device not connected, game on another device, no emulator TT Desk can start it in, the emulator cannot take a game folder, not possible in TT Desk yet).
- Game Library, details, Android Gaming, PlayStation, Xbox and Gaming Home all use it, so they always agree. The console pages' buttons (emulators, Google Play, project pages, PS Remote Play, Xbox pages) come from it too.
- PC, compatibility-layer and PC-to-phone methods cannot get a button until they are built.
- Console game details show a **Launch status** line. A game folder whose emulator cannot take folders now names that emulator instead of saying no emulator is installed.
- 8 new tests (174/174), including a check that no page decides Play/Try on its own.

## 2026-12-15 — T11: PS5/PS4 and Xbox Series/One through the makers' own apps and pages

- The **PlayStation 4 / 5** and **Xbox One / Series** cards still say plainly that these consoles cannot run on Android. They now also list the official ways to play them on the phone, each with a real action. No Play/Try button and no "runs on the phone" claim appear on these cards.
- **PS Remote Play** (Console Remote Play): detected on the phone. **Open in a window** gives a game window ready for TT Live Studio; otherwise **Google Play (on the device)**. The card shows Sony's requirements (console on or in rest mode, same account, 15 Mbps recommended) and an honest controller note. The **PlayStation App** is listed as a companion app.
- **Xbox Cloud Gaming** (xbox.com/play) and **Xbox remote play** (xbox.com/remoteplay): **Open on the phone** opens the page in the phone's browser in its own game window, ready for TT Live Studio; clicking again brings that window forward. The card shows Microsoft's requirements (Game Pass Essential/Premium/Ultimate, 20 Mbps, remote features on the console; Android 12+ with Chrome or Edge) and warns on older Android. The **Xbox app** is listed as a companion. The old text saying the Xbox app does remote play is corrected: Microsoft moved it to the web.
- Gaming Home: Remote Play and Cloud gaming now say "Through the official apps".
- 2 new tests. `npm test`: 166/166.

## 2026-12-15 — T08c: streams reconnect after short network drops

- A stream that has been live and loses its connection (broken/reset connection, refused, timed out, name not found, or no data leaving for 12 s) is **retried automatically**: after 1, 2, 4, 8, 15 and 15 seconds (6 attempts, about 45 s). The game window and its sound keep running.
- **RECONNECTING** card: the reason, attempt n of 6, time off air and the next try counting down; the game window keeps its badge and size lock; the sound meter drops to zero.
- Each new connection starts with a fresh stream header and waits for a keyframe, so the platform gets a clean picture.
- **Back on air**: "Reconnected N time(s), off air … in total"; bytes and frames are counted over the whole stream. The end summary keeps these totals; when the retries run out it says how many times TT Desk tried.
- **No retries** when the stream was never live (a setup problem) or when the server rejects the stream (for example a wrong key).
- ffmpeg gives up on a blocked network write after 10 s (`-rw_timeout`), and a connection that sends nothing 20 s after starting is abandoned, so TT Desk never waits minutes on a dead network.
- Stop, or closing the game window, ends the stream at once, also while waiting to retry. The stream's address (with the key) is dropped from memory when the stream ends.
- 6 new tests, including the real ffmpeg reconnecting after the local RTMP server was killed and restarted. `npm test`: 164/164.

## 2026-12-15 — T06: Performance Center

- **Performance Center is live** in the Gaming Center: readings from the phone every 2 seconds while the page is open, in one read-only adb command.
- **Heat**: Android's own thermal status in plain words (none, light, moderate, severe, critical, emergency, shutdown — Android's scale) and the temperature sensors the phone lists with their type (processor, graphics, battery, surface…). A sensor is marked warm/hot only when the phone reports it as throttling.
- **Battery**: level, charging, temperature, voltage. **Processor**: load (between two readings), each core's speed against its maximum, resting cores, cores held below their maximum. **Memory**: in use and available. **Graphics**: load on Adreno (Snapdragon) phones; elsewhere it says it cannot be read.
- **Game windows**: frames per second TT Desk receives for each window.
- **Warnings first**: Android's status (light/moderate → warning, severe and above → alert), battery warm/hot (40/45 °C, TT Desk's guidance), processor held back, memory almost full, battery low.
- **3-minute charts** for processor load, hottest sensor and battery temperature.
- Nothing is estimated: what the phone does not report is shown as "not reported" / "not readable".
- 6 new tests (one runs the real command in a Linux shell). `npm test`: 158/158.

## 2026-12-15 — T08b: the phone's sound in the stream

- **The stream carries the phone's sound** (Android 11+): Opus from the phone, converted to AAC 160 kbps 48 kHz stereo by ffmpeg.
- **In sync**: picture and sound are written with the phone's own timestamps into one live Matroska stream (FLV is no longer used inside TT Desk; ffmpeg still sends FLV to the platform). If the two clocks ever differ by more than 3 s, arrival times are used instead.
- **One capture**: if "phone sound on this computer" is on, the stream shares it; otherwise the stream opens its own capture and stops it when the stream ends. Turning the computer sound on during a stream hands the sound over to it; turning it off makes the stream open its own again. TT Desk's own capture is never stopped by the stream.
- **Never without a sound track**: when the phone sends no sound (Android 10 or older, capture refused, a gap), silent 20 ms frames fill in up to just behind the picture; late phone sound is let in as soon as it arrives.
- **Check**: a **Sound** line — from the phone (shared or for the stream), or a silent track with the reason. It never blocks going live.
- **While live**: Sound line with where it comes from and a level meter (from ffmpeg, 5 readings a second).
- 5 new end-to-end and unit tests, including picture and sound through TT Desk's Session code with a fake phone. `npm test`: 152/152.

## 2026-12-15 — T08a: TT Live Studio — go live with a game window

- **Go live** card in TT Live Studio: choose a saved destination and an open game window, **Check**, then **Go LIVE** (asks once, naming the platform, key and window).
- **Pre-flight check** (must pass, valid 2 minutes, one stream per check): the saved key can be read; the window is open, H.264, asks for a keyframe every 2 seconds and has a picture; the streaming tool is found and supports the server's protocol; the server answers a connection (TCP, or verified TLS for rtmps) — nothing is sent.
- **Your own ffmpeg**: found in the usual places or chosen with **Choose ffmpeg…**; TT Desk does not ship or download it. Its path is main-process only.
- **No re-encoding**: the phone's H.264 frames are wrapped in FLV with the phone's timestamps and copied by ffmpeg; a silent AAC stereo track is added because platforms require a sound track (the phone's sound: T08b).
- **Game windows ask for a keyframe every 2 seconds** (scrcpy codec option `i-frame-interval=2`); other windows keep scrcpy's default.
- **While live**: LIVE badge on the game window, clock, bit rate, frames sent, dropped frames, **Stop**. The window's picture size is locked so the stream's resolution stays the same. If the connection falls behind, frames are dropped until the next keyframe.
- **Ending**: Stop, closing the game window, closing TT Desk, or a failure (server refused / rejected / unreachable / connection lost / no keyframe for 10 s) — each with a plain reason. ffmpeg's last lines are available under **Details**, with the stream key replaced by `[stream key]`.
- One destination at a time.
- 11 new tests, including the full chain fake phone → Session → relay → real ffmpeg → local RTMP server (keyframes exactly 2 s apart, H.264 + AAC received). `npm test`: 147/147.

## 2026-12-15 — T07b: TT Live Studio — stream keys saved encrypted

- **TT Live Studio is live** (first part): a **Stream keys** list where you add, replace or delete the server address and stream key for YouTube, Twitch, Kick, Facebook or a custom RTMP/RTMPS server.
- **Encrypted by the operating system** (Electron `safeStorage`, async API): macOS Keychain, Windows DPAPI, GNOME keyring or KWallet on Linux. The server address and key are encrypted together; only the platform, name, server host name and dates are kept in clear. File `stream-keys.json` in TT Desk's data folder, permissions 600.
- **Never shown again**: the window has no way to read a saved key back; it sees platform, name, host and date. Keys are never written to logs, `settings.json` or error messages. The key field is emptied after every save attempt.
- **No weak storage**: on Linux without a keyring (`basic_text`) TT Desk refuses to save and explains how to fix it.
- **Replace** keeps the saved server or key when that field is left empty; **Delete** asks first and names the key.
- Checks: server must be `rtmp://` or `rtmps://` with a host and no user/password; key printable without spaces (up to 1,024 characters); name up to 60 characters; at most 20 keys.
- Saved keys are not used yet: going live comes in T08.
- A key the system can no longer decrypt (key store reset) is reported clearly and can be deleted.
- 11 new tests; also tested in the real app with and without a GNOME keyring. `npm test`: 136/136.

## 2026-12-15 — T07a: Settings locked down

- **The window can only change the settings it has controls for**, with the values those controls offer: choices must be one of their options, switches true/false, the bit rate is kept between 1 and 50 Mbps, pinned items and desktop positions must be app ids (positions kept on screen), the last device must look like an adb serial, game test results and preferred emulators are checked. Anything else is dropped; the log names the refused keys, never their values.
- **Program paths** (adb, scrcpy server, scrcpy) and the **custom wallpaper file** can only be set by TT Desk itself (Components → Choose, and the wallpaper picker). Closes Audit §4.1: a page shown in TT Desk can no longer point TT Desk at another program.
- **Game-control profiles** must be saved under an app id (or TT Desk's screen id) as plain data of at most 256 KB; prototype keys are refused.
- **Wallpaper link**: serves only TT Desk's own `wallpaper.<png|jpg|jpeg|webp>` in its data folder. A custom wallpaper chosen under the old name DroidDesk is copied over once at start so it keeps showing.
- Settings: the bit rate field shows the value actually saved.
- A6b fix: a drive unplugged just after **Copy to phone** is pressed now says "the drive was disconnected" instead of a raw file error; the unplug test no longer depends on timing.
- 12 new tests (one reads the window's code to make sure every setting it saves is allowed). `npm test`: 125/125.

## 2026-12-15 — A6b: Copy a game from a drive to the phone, verified

- **Copy to phone** on every game found on a drive (single files and whole PS3 folders). Destination: `/sdcard/Games/PS2`, `PS3`, `Xbox` or `Xbox360` on the phone, keeping the game's file or folder name.
- **Before copying**: the drive must still be connected and the game still inside it; the phone needs the game's size plus 64 MB free; a game with the same name already on the phone is **never overwritten**; an unfinished copy left on the phone stops the copy until it is dealt with.
- **While copying**: progress bar, copied/total, speed and time left; **Cancel** stops adb at once.
- **After copying**: SHA-256 of every file on the phone (`sha256sum`) and on the drive are compared. The copy is called `<name>.ttpart` until the check passes, then renamed, so an emulator never sees a broken game. If the phone has no `sha256sum`, the copy is kept and shown as "copied, not checked".
- **When it fails** (drive unplugged, phone full, files differ, adb error) or is cancelled, TT Desk says why and asks before removing its unfinished copy — the question names the exact path, and only that `.ttpart` under `/sdcard/Games` can be removed. **Keep it** leaves it.
- **When it works**: where the game is on the phone, the folder to choose in the emulator if it asks, and **Show in the Game Library** (searches the phone again).
- Nothing is written to the drive. One copy at a time.
- 10 new tests with a fake phone, plus a real copy through IPC in `main.test.js`. `npm test`: 113/113.

## 2026-12-15 — A6a: Storage Manager — drives on the computer and the games on them

- **Storage Manager is live.** The Android device's storage (free and total space, number of console games) and the drives connected to this computer with their free space, refreshed every few seconds.
- **Find games** on a drive uses the same identification as on the phone: PS2, PS3, Xbox and Xbox 360 games, PS2 BIOS files and the PS3 system software file. Results are grouped by console with the game ID, size and where the file is on the drive.
- **Remembered drives**: what was found is kept in TT Desk's own settings folder. An unplugged drive still appears with when it was checked and what was on it; **Forget** removes that memory.
- **Read-only**: TT Desk never writes to, formats, partitions or erases a drive. The startup disk / system drive is not listed; trash, system and hidden folders are not searched; a scan only accepts a drive from the current list.
- Copying a game to the phone is the next step (A6b).
- 5 new tests on a temporary folder with synthetic game images. `npm test`: 103/103.

## 2026-12-15 — A5: PS3 games on the phone

- The game search now also finds **PS3 games**: disc images (ISO with PS3_DISC.SFB) and game folders (disc layout with PS3_GAME, or hard-disk layout). Their **name and title ID** come from PARAM.SFO; PARAM.SFO files of other consoles are ignored.
- **PS3 system software**: TT Desk finds PS3UPDAT.PUP files, checks the header and shows the version (for example 4.93). It only reports; the file is installed inside the emulator. If none is found, the card explains where to get it and has a button to PlayStation's official PS3 system software page. TT Desk never provides it.
- **PlayStation page**: a PS3 games block like PS2's; **Game Library**: PS3 games under PlayStation with their own details.
- **Starting a game** with ES-DE's rules: ARMSX3 gets the plain path in a `path` extra (folders and ISOs); aPS3e gets its own action with a plain `game_dir` path for folders or an `iso_uri` link for ISOs. Same validation as the other consoles.
- 5 new tests (PARAM.SFO, system software file, launch commands, scan of a PS3 ISO + two folder layouts + system software file, folder recipe). `npm test`: 98/98.

## 2026-12-15 — A4: Xbox 360 and original Xbox games on the phone

- **One game search** now finds PS2, Xbox and Xbox 360 games on the phone and SD card (`games:scan` returns all consoles).
- **Xbox and Xbox 360 discs** are recognised from the disc's own file system (XDVDFS) in all four known layouts (rebuilt XISO and full XGD1/XGD2/XGD3 images). The game file on the disc tells them apart: default.xbe = Xbox, default.xex = Xbox 360. TT Desk reads the **title ID** (for example MS-004, 4D5307E6) and, for Xbox games, the **game's name** stored on the disc.
- **Extracted Xbox 360 games** (a folder with default.xex) are found and named after their folder.
- **Xbox page**: the Xbox 360 and Xbox cards list their games (title ID, size, status), with **Try**/**Play**, an emulator choice when several are installed, **Find games again**, and a note when no emulator that can start games is installed.
- **Game Library**: Xbox filter; details show the console, title ID, file name and how the game was recognised.
- **Starting a game** uses ES-DE's launch rules: aX360e (its own action + `game_uri`), XenDroid (game as data), hakuX and X1 BOX (open-file request). Same safety checks as PS2: only these emulator packages, known actions, shared-storage paths, quoted arguments.
- Not added: Xenra (formerly Xanite), whose first release reviewers found to have no working emulation and which has since changed package name.
- 5 new tests with synthetic Xbox and Xbox 360 images. `npm test`: 93/93.

## 2026-12-15 — A3b: Controllers sent to the phone

- **Controller button** on every device window (visible while a controller is connected to the computer). Click it to send your controllers to that window; click again to stop. Only one window holds the controllers at a time; sending to another window moves them.
- On the device, each standard-layout controller becomes a **real game controller**: the same virtual Xbox 360-compatible controller as scrcpy's `--gamepad=uhid` (HID descriptor identical to scrcpy 5.0.1). Buttons, triggers, both sticks and the D-pad are sent whenever they change; nothing is sent while idle. Up to 8 controllers.
- Plugging a controller in or out while sending adds or removes its virtual controller. When TT Desk is hidden, every button is released on the device.
- **Support check** (new IPC `device:uhid`): before the first use TT Desk checks over adb that the device lets it open `/dev/uhid`, because scrcpy ends the window's session if creating the controller fails. If that still happens, TT Desk turns sending off for that device and explains why; **Check again** in the Controller Center allows another try.
- **Controller Center**: "Use with your Android device" shows the device's support, which window has the controllers and how many, a **Stop sending** button, and what Android does with them on that version.
- Game Library: the "Game controller" field now points to the window button.
- 11 new tests (report, protocol bytes, support check, messages through a real session socket). `npm test`: 88/88.

## 2026-12-15 — A3a: Controller Center (controllers on the computer)

- **Controller Center is live.** It lists every game controller connected to the computer by USB or Bluetooth, with a tab per controller.
- For each controller: name, maker (from the USB vendor ID), USB ID, layout (standard or not), number of buttons and axes, and vibration support.
- **Live view**: a controller picture with the face buttons labelled for the controller family (A/B/X/Y, ✕/○/□/△, Nintendo B/A/Y/X), bumpers, triggers (filling as you pull them), sticks that move, D-pad, View/Menu (Create/Options), and the home button; extra buttons (such as the DualSense touchpad) and stick values as bars and numbers. Controllers without the standard layout are shown by button and axis number.
- **Button test**: every button, both triggers fully, and all four directions of both sticks; shows what is left and says when everything responded. **Reset test** starts again.
- **Drift warning** when a stick reports movement for over a second while nothing is touched.
- **Test vibration** and **Test trigger vibration**, only when the controller reports them.
- Using the controller in games on the phone is described as the next update (no button).
- New pure module `gaming/gamepads.js` with 8 tests. No main-process, IPC, settings or build changes. `npm test`: 77/77.

## 2026-12-15 — A2: PS2 games on the phone, started from TT Desk

- **Game scan** (new IPC `games:scan`): looks for disc images (ISO, BIN, IMG, MDF, NRG) in the phone's storage and SD cards, 5 folders deep, and reads only the disc's first sectors over adb to find its boot file. Real PS2 discs are recognised by SYSTEM.CNF and get their disc ID (for example SLUS-20946); PS1 and PS3 discs, DVD videos and other images are skipped. Compressed images (CHD, CSO, ZSO, GZ…) are listed only when they are in a PS2-named folder.
- **BIOS check**: 4 MB / 8 MB `.bin` files are checked for the PS2 BIOS header (RESET + ROMDIR). TT Desk only reports what it finds and where; it never provides a BIOS.
- **PlayStation page**: the PS2 card now lists the games on the phone with their disc ID and size, the BIOS status, a choice of emulator when both ARMSX2 and NetherSX2 are installed, **Find games again**, and how to add games (drop your own files onto a TT Desk window).
- **Game Library**: PS2 games appear under a new PlayStation filter, with a details panel (emulation, runs in ARMSX2/NetherSX2 on the phone, picture encoded on the phone, disc ID, how it was recognised, file location).
- **Try / Play**: a game that nobody has confirmed gets **Try**, never Play. After playing you choose **It works** (status Supported, tested by you, button becomes Play) or **It doesn't work** (Unsupported, Try stays); **Clear** removes your result. Results are saved per phone and file.
- **Starting a game** (new IPC `emu:launch`): TT Desk opens a new window (its own Android display), then starts the emulator with the game on that display, using ES-DE's launch rules (ARMSX2: open-file request; NetherSX2: `bootPath`). Only known emulator packages, two intent actions and files on shared storage are accepted; every argument is quoted. If the emulator refuses, the emulator itself opens in the window and TT Desk tells you to pick the game there. On Android 9 and older the game opens on the Phone Screen.
- More emulator package names recognised (ARMSX2 builds, NetherSX2 Turnip builds, ARMSX3 `com.armsx3`, aPS3e premium, hakuX `com.rfandango.haku_x`).
- 18 new tests (synthetic ISO and raw CD images, BIOS check, launch validation, scanner, library rules, catalog), plus an IPC test that scans a synthetic disc on a fake device. `npm test`: 69/69.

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
