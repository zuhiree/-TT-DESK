# TT Desk Gaming — Progress Tracker

Last updated: 2026-12-15
Working branches: `gaming/00-audit` (T00) → `gaming/01-gaming-center` (T01) → `gaming/a1-device-scan` (A1) → `gaming/a2-ps2-games` (A2) → `gaming/a3a-controllers` (A3a) → `gaming/a3b-pad-to-phone` (A3b) → `gaming/a4-xbox-games` (A4) → `gaming/a5-ps3-games` (A5) → `gaming/a6a-drives` (A6a) → `gaming/a6b-copy-verify` (A6b) → `gaming/t07-hardening` (T07a) → `gaming/t07b-stream-keys` (T07b) → `gaming/t08a-go-live` (T08a) → `gaming/t08b-stream-sound` (T08b) → `gaming/t06-performance` (T06) → `gaming/t08c-reconnect` (T08c) → `gaming/t11-console-apps` (T11) → `gaming/t16a-routing` (T16a); each builds on the previous. `main` is untouched.
Rule: one task per session, then stop and wait for **CONTINUE DEVELOPMENT**.

## Current project status

**T16a — One answer to "how does this game run?" shared by every page: COMPLETED** (tested in the demo and in the real app).

**One decision per game (T16a).** A new module, `src/renderer/js/gaming/route.js`, decides for every game how it runs and the one thing you can press: **Show window** (already running), **Play** (verified: an installed Android game, or a console game you marked as working), **Try** (a real way to start it that nobody has confirmed, or that you marked as not working), or no button with the reason. The reasons are: device not connected, the game is on another device, no emulator TT Desk can start it in, the installed emulator cannot take a game folder, or TT Desk cannot run games this way yet.
- The Game Library, the details panel, Android Gaming, the PlayStation and Xbox pages and Gaming Home all ask this module; none decides on its own. A test reads the Gaming Center's code and fails if a page decides Play/Try by itself.
- PC, compatibility-layer and PC-to-phone methods can never get a button until they are built, even if a game says "works".
- The console pages' buttons (open an emulator, Google Play, the project's page, PS Remote Play, the Xbox pages) also come from the same module, and one handler runs them.
- The details panel of console games now shows a **Launch status** line too ("Can be tried — not confirmed to work yet", "You marked it as not working; you can try again", or the reason).
- Fixed on the way: a game folder whose emulator cannot take folders would have said "no emulator installed"; it now names the emulator and says it cannot take folders.

**T11 — PS5 / PS4 / Xbox Series / Xbox One through the makers' official apps and pages: COMPLETED** (tested in the demo and in the real app; needs a check with your phone, console and accounts).

**PS5 / PS4 / Xbox Series / Xbox One (T11).** These consoles still cannot run on Android, and the cards say so first. Under that, each card now lists the makers' own ways to play them on the phone, each with a real action:
- **PlayStation 4 / 5 → PS Remote Play** (`com.playstation.remoteplay`, Remote Play): streams your own PS5/PS4. TT Desk detects whether it is installed. If installed, **Open in a window** opens it in a game window ready for TT Live Studio. If not, **Google Play (on the device)** opens its store page on the phone. The card lists Sony's requirements: console on or in rest mode, same account, at least 15 Mbps recommended. It also says the controller TT Desk sends (a virtual Xbox 360 pad) may not be recognised there.
- **PlayStation App** (`com.scee.psxandroid`) is listed as a companion app.
- **Xbox One / Series → Xbox Cloud Gaming** (xbox.com/play, Cloud gaming, Game Pass Essential/Premium/Ultimate, 20 Mbps recommended) and **Xbox remote play** (xbox.com/remoteplay, your own console with remote features on). Microsoft moved these out of its mobile app to the web. **Open on the phone** opens the page in the phone's browser in its own TT Desk game window, ready for TT Live Studio. A second click brings that window to the front instead of opening another.
- On phones older than Android 12 (Microsoft's minimum for these pages), the card warns but does not block.
- The **Xbox app** (`com.microsoft.xboxone.smartglass`) is listed as a companion only.
- Gaming Home's legend now shows Remote Play and Cloud gaming as "Through the official apps".
- Sign-in, console pairing and subscriptions stay entirely in Sony's and Microsoft's apps and pages; TT Desk never touches them.

**T08c — Keep a stream going through short network drops: COMPLETED** (tested end to end: the local RTMP server was killed mid-stream and brought back; the stream reconnected by itself).

Direction set by you on 2026-12-15: console games (PS2, PS3, Xbox, Xbox 360) run **on the Android phone** inside emulator apps; TT Desk on the computer is the interface (library, window, controls). It must work with **any** Android phone, not one model; the first test phone is a Xiaomi 15T (Dimensity 8400 Ultra, Mali-G720).

**Streams survive short drops.** When a stream that has been live loses its connection (broken or reset connection, refused, timed out, name not found, or no data leaving for 12 seconds), TT Desk keeps the game window and its sound running, shows **RECONNECTING** with the reason, the attempt (of 6), the time off air and the next try, and connects again after 1, 2, 4, 8, 15 and 15 seconds (about 45 seconds in all). Each new connection starts with a fresh stream header and a keyframe. Back on air, the card says how many times it reconnected and how long it was off air. If the server rejects the stream (for example a wrong key) or it was never live, TT Desk does not retry and says why. Stop works at any moment. ffmpeg also gives up on a network write after 10 s, and a connection that sends nothing for 20 s is abandoned, so a dead network never leaves TT Desk waiting for minutes.

**Performance Center** (Gaming Center): every 2 seconds while the page is open, TT Desk reads what the phone reports in one adb command — Android's own **thermal status** (none … shutdown, Android's scale) and the temperature sensors the phone lists (`dumpsys thermalservice`), the **battery** (level, charging, temperature, voltage), **processor** load (between two readings of `/proc/stat`) and each core's speed with any cap below its maximum, **memory** in use, and **graphics** load where the format is known (Adreno). It also shows the **frames per second** TT Desk receives for each open window. Warnings come first (Android's status light/moderate → warning, severe or worse → alert; battery ≥ 40/45 °C; processor held back; memory or battery low). Anything the phone does not report is said plainly — nothing is estimated. Small charts show the last 3 minutes.

**The stream now carries the phone's own sound.** The phone already sends TT Desk its sound as Opus (Android 11+); the relay puts picture and sound into one live Matroska stream with the phone's timestamps (both come from the phone's clock, so they stay in sync), and ffmpeg converts the sound to AAC. If TT Desk is already playing the phone's sound on this computer, the stream shares that capture; otherwise it opens its own for the stream (and hands over if you turn on the computer sound later, since two captures of one phone can take the sound from each other). When there is no phone sound — Android 10 or older, capture refused, a short gap — TT Desk fills in silent frames, so the sound track never stops. The check shows a **Sound** line (never blocks), and the live card shows where the sound comes from with a **level meter**.

**TT Live Studio → Go live**: choose a saved destination and an open game window, press **Check** (destination key readable, window ready, streaming tool found, server answers), then **Go LIVE** — TT Desk asks once, naming the platform, key and window. The phone's H.264 picture is sent as it is (no re-encoding): TT Desk wraps the frames in FLV with the phone's own timestamps and hands them to **your own ffmpeg** (found on the computer or chosen with **Choose ffmpeg…**; TT Desk does not ship or download it), which adds a silent AAC sound track (platforms require one) and publishes to RTMP/RTMPS. Game windows now ask the phone for a keyframe every 2 seconds (YouTube's recommendation). While live: LIVE badge on the game window, clock, bit rate, frames sent, dropped frames, **Stop**; the window's picture size is locked. Closing the window, the server refusing, or the connection dropping ends the stream with a plain reason; ffmpeg's messages are kept with the key removed. One destination at a time.

**TT Live Studio → Stream keys**: add, replace or delete the server address and stream key for YouTube, Twitch, Kick, Facebook or a custom RTMP/RTMPS server. The server address and the key are encrypted together by the operating system's key store (macOS Keychain, Windows DPAPI, GNOME keyring or KWallet on Linux) and kept in `stream-keys.json` (permissions 600) in TT Desk's data folder. The window only ever gets back the platform, the name, the server's host name and dates — there is no channel that returns a saved key, and keys never go to logs, `settings.json` or error messages. Where only weak storage exists (Linux without a keyring), TT Desk refuses to save and says how to fix it. Replacing keeps the saved server or key when that field is left empty; deleting asks first and names the key. Saved keys are not used yet: going live comes in T08.

T07a: TT Desk's window can now only change the settings it has controls for, each with the values those controls offer (for example the bit rate is kept between 1 and 50 Mbps, a choice must be one of its options, pinned items must be app ids). The paths of the programs TT Desk runs (adb, the scrcpy server, scrcpy) and the custom wallpaper file can only be set by TT Desk itself through its file pickers; any other key is dropped and named (never its value) in the log. Game-control profiles are checked too (app id as key, plain data, at most 256 KB). The wallpaper link only serves TT Desk's own copy of the wallpaper; a wallpaper chosen under the old name DroidDesk is copied over once so it keeps showing. Nothing visible changes for you, except that an out-of-range bit rate now shows the value actually saved. This closes Audit §4.1.

A6b: each game found on a drive has **Copy to phone**. TT Desk checks the phone's free space first, copies with a progress bar, speed and time left, then computes SHA-256 of every file on the phone and on the drive and compares them. The copy is written as `<name>.ttpart` and only gets its real name after the check passes, so an emulator never sees a half-copied game. Copies go to `/sdcard/Games/PS2`, `PS3`, `Xbox` or `Xbox360` on the phone. TT Desk never overwrites a game already on the phone and never writes to the drive. If the copy fails (drive unplugged, phone full, files differ) or you cancel, TT Desk says why and offers to remove its unfinished copy; it removes it only after you confirm, and only that `.ttpart` file or folder. One copy runs at a time.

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
| T07a | Settings locked down: the window may only save listed settings with checked values; program paths and the wallpaper file only through TT Desk's own pickers; control profiles checked; wallpaper link fenced | 2026-12-15 | Completed |
| T07b | TT Live Studio → Stream keys: add/replace/delete, encrypted by the OS key store, never returned to the window, refused without real secure storage | 2026-12-15 | Completed (tested with a real GNOME keyring; needs a check on your Mac/Windows) |
| T08a | Go live: one game window → one saved destination through your own ffmpeg; pre-flight check; 2-second keyframes; silent AAC track; live stats; Stop | 2026-12-15 | Completed (end to end with a local RTMP server; needs a real stream from you) |
| T08b | The phone's sound in the stream: Opus → AAC, in sync, shared or own capture, silence filler, Sound line and level meter | 2026-12-15 | Completed (end to end with a fake phone; needs your phone) |
| T06 | Performance Center: thermal status and sensors, battery, CPU load and speeds, memory, GPU (Adreno), frames per second per window, warnings, 3-minute charts | 2026-12-15 | Completed (needs a check with your phone) |
| T08c | Streams reconnect after short drops: 6 attempts with growing waits, stall and connect time limits, RECONNECTING state with off-air time, totals | 2026-12-15 | Completed (tested with a local server going away and back) |
| T11 | PS5/PS4 and Xbox Series/One through the makers' own Remote Play / Cloud gaming: detect, open in a game window ready for streaming, Google Play page, honest requirements and warnings | 2026-12-15 | Completed (needs a check with your phone, console and accounts) |
| T16a | One routing decision per game (Show / Play / Try / reason) and per console-page option, used by every Gaming Center page | 2026-12-15 | Completed |

## Current task

None. Waiting for **CONTINUE DEVELOPMENT**.

## Next recommended task

**T09a — Text and picture overlay on a live stream.** Add your channel name, a logo or a "Live from my phone" line on top of the game picture in TT Live Studio, with a live preview and a position/size choice. An overlay means the computer has to re-encode the picture (today the phone's picture is passed through untouched). T09a would measure the cost on your computer and turn the overlay off by itself if the computer cannot keep up. (Alternative: **T16b** — choose a different emulator for one game instead of the whole console, using the T16a route.)

## Remaining tasks (new order, Android-first)

| ID | Task | Depends on | Needs from you |
|---|---|---|---|
| T09–T10 | TT Live Studio: overlays (webcam, text), PC capture | T08c | Your stream keys |
| T16b | Routing: a different emulator for one game; remember the choice per game | T16a | — |
| T18 | OAuth sign-in for streaming platforms | T08 | Developer apps |
| T19 | Security review, Windows CI tests, release notes, builds | all | — |
| Deferred | T04 Steam on PC, T12/T13 emulators on PC, T14 PC-to-phone streaming, T15 Windows games on the phone | — | You chose Android-only console games; kept for later |

## Files modified in this session (T16a)

New:
- `src/renderer/js/gaming/route.js` — `METHOD_STATE` (available / partial / official / not-yet for each of the 7 methods), `gameRoute()` (Show / Play / Try / none + reason, runs on, picture made on, engine, verified, tested, next step), `emulatorActions()` and `remoteActions()` (the buttons of console-page rows; only https pages).
- `test/gaming-route.test.mjs` — 8 tests, including every status × running × device combination against the library rules, and a check that `gaming.js` does not decide Play/Try itself.

Changed:
- `src/renderer/js/ui/gaming.js` — every start button, label, reason and console-page option comes from `route.js` (`routeOf`, `startButton`, `whyText`, `startText`, `optionButtons`, `runOption`); Gaming Home legend from `METHOD_STATE`.
- `src/renderer/js/gaming/library.js` — console game entries say when an installed emulator cannot take a game folder (`emulatorNoFolders`).
- `src/renderer/js/i18n.js` — 6 new texts in English and Arabic.
- The six `TT_DESK_GAMING_*.md` files.

## Tests performed (actual results)

| Test | Result |
|---|---|
| `npm test` | **174 passed, 0 failed** (166 before + 8) |
| Strings | 735/735 in English and Arabic, 0 missing |
| T16a UI in the demo (14): every library game has one button or one reason; Android Gaming, PlayStation and Xbox pages agree with the library for every game (10 games, 8 console rows); "It fails" → still Try with its line; "It works" → Play on every page; Gaming Home legend; every console-page button is a route option and Google Play still opens; Arabic reason and Try; TV box | **14/14** |
| Earlier UI checks re-run | T11 30/30, T08c 9/9, T06 17/17, T08b 6/6, T08a 17/17, T07b 15/15, T07a 7/7, A6b 18/18, A6a 16/16, A5 13/13, A4 17/17, A3b 25/25, A3a 27/27, A2 23/23, A1 20/20, T01 25/25 |
| Real Electron 43.8.13 | **2/2** (legend and routes in the app) + T11 smoke 4/4 |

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
- **Going live (T08a) is untested against real platforms and a real phone.** Tested end to end with a local RTMP server, a fake phone and real H.264. RTMPS was tested only for the connection check.
- Performance Center (T06): what appears depends on the phone — sensor names and how many come from the manufacturer; some phones hide `/proc/stat` or frequency files from adb (then "not readable"); graphics load only on Adreno (Snapdragon) phones. The frame rate is what TT Desk receives, not the game's internal rate. Not yet seen on a real phone.
- Live sound (T08b) is untested with a real phone: whether two captures of one phone coexist, and how much the phone's sound lags its picture, can only be seen on a device. While the stream captures the sound, Android may mute it on the phone unless "Keep playing audio on the device too" (Android 13+) is on. The captured sound is everything the phone plays, not only the game.
- Reconnecting (T08c): about 45 seconds of attempts; whether the viewers see one continuous broadcast or a new one after a drop depends on the platform (YouTube keeps a broadcast open for a while; others may end it). Not tested with real platforms.
- Live: the stream key is on ffmpeg's command line while streaming (other programs running as you could read it in the process list); the phone's encoder decides the bit-rate mode (platforms prefer constant bit rate); whether a phone honours the 2-second keyframe request is device-dependent.
- Stream keys (T07b): tested with a real GNOME keyring on Linux; macOS Keychain and Windows DPAPI are the same Electron calls but not run here. Unsigned Mac builds may make the Keychain ask for permission again after an update. Saved keys are not used until T08.
- Settings the window may change are a fixed list (T07a). A new setting added later must be put on that list; a test fails if the window's code saves one that is not.
- CI runs no tests on Windows.
- Electron 43 (needed for macOS 12) reaches end of life in January 2027.
- scrcpy 5.1 exists; TT Desk is pinned to 5.0.1 (fine for now).
- **T11 untested on a real phone.** Some apps protect their picture from capture (Android's secure-window flag); if PS Remote Play does, its TT Desk window stays black and it cannot be streamed — only the phone's own screen shows it. Whether PS Remote Play and the Xbox pages work on a phone's second (virtual) display, and whether they accept TT Desk's virtual Xbox 360 controller, can only be checked on your phone.
- Xbox pages on phones without a separate-window display (for example TV boxes) open on the main screen through the Phone Screen window, which is not offered to TT Live Studio.

## Blocked features (need hardware, accounts or decisions)

- Windows games running on Android: depends on a third-party compatibility app and your phone's GPU; prototype needs your device (T15).
- Game/system audio capture on macOS 12 for live streaming: not provided by the OS.
- OAuth sign-in for streaming platforms: needs developer apps registered by you (T18).
- PS4/PS5/Xbox One/Series games on Android: only through official Remote Play or cloud — never native. TT Desk opens the official app/page (T11); sign-in, pairing and subscriptions are yours, in their apps.
- Any compatibility status other than "Not Tested": needs a real test.

## Decisions waiting for you

1. Keep supporting macOS 12 (stay on Electron 43 after January 2027) or require macOS 13+ (Electron 44+)?
2. Check T01–T11 with your phone, controller, external drive and console (see the report), then write CONTINUE DEVELOPMENT for the next task (T09a recommended).
