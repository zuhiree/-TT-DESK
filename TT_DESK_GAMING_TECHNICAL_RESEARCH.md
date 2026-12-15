# TT Desk Gaming — Technical Research and Feasibility

Research date: 2026-12-15 (§12 added in A1 the same day). Versions and status change often; every entry lists where it was checked. "Decision" says how TT Desk should use the technology. Nothing here has been integrated yet.

---

## 0. Execution methods (the vocabulary used everywhere in TT Desk Gaming)

Every game in the library must be labelled with exactly one of these, and the UI must say **which device runs the game** and **which device encodes the video**.

| Method | Where the game runs | Example |
|---|---|---|
| Native PC | The computer | A Steam game on Windows |
| Compatibility layer | A device whose OS the game was not built for, translated at run time | Windows game on an Android phone through Wine + Box64 |
| Emulation | A device emulating another console's hardware | PS2 game in PCSX2 |
| Android native | The phone/tablet/TV box | An Android game shown in a TT Desk window |
| Console Remote Play | The user's own PlayStation/Xbox at home | PS Remote Play, Xbox remote play |
| PC-to-phone streaming | The computer; the phone only shows video and sends input | Sunshine + Moonlight, Steam Link |
| Cloud gaming | A provider's server | Xbox Cloud Gaming |

Compatibility statuses: **Supported**, **Partially Supported**, **Unsupported**, **Not Tested**. Default is *Not Tested*. A status other than *Not Tested* is only set from a real test or from an official compatibility statement, and the source is stored with it.

---

## 1. Windows games on Android (Wine, Box64, DXVK, Vulkan, Turnip)

**Status.** Winlator is the main open-source Android app combining Wine, Box64/Box86 and a Vulkan graphics stack (DXVK for D3D9–11, VKD3D-Proton for D3D12, Turnip for Adreno GPUs). Upstream (brunodev85) shipped 11.0 in April 2026 and later 11.x builds; several active forks exist (Ludashi, CMOD, WB64, Ajay). Results depend heavily on the phone's GPU and driver (Adreno + Turnip is the best-supported path; Mali/Xclipse vary).

**Fit for TT Desk.** TT Desk is a desktop Electron app. Building and maintaining its own Wine/Box64 Android runtime would be a separate Android project of Winlator's size, with an APK, containers and GPU-driver work. That is not achievable as one task and would duplicate an existing open-source app.

**Decision.** *Integrate as a pathway, not a runtime.* TT Desk will:
1. detect Winlator (or a fork) installed on the connected phone by package name;
2. copy a user-owned, DRM-free game folder to phone storage with progress and checksum;
3. open the compatibility app on the phone (in a TT Desk window) so the user adds/launches the game there;
4. label the game "Compatibility layer — runs on phone", status *Not Tested* until the user records a result.

A "limited working prototype on real hardware" needs your phone and a legally owned, DRM-free Windows game; it cannot be tested in this cloud workspace. Steam games are not DRM-free in general and are excluded from this pathway.

Sources: androidauthority.com/winlator-v11-stable-release-android-pc-emulator-3657643 · github.com/winebox64/winlator · github.com/Stredohori/Winlator-CMOD · github.com/ajay9634/winlator-ajay (archived June 2026)

## 2. Retro gaming

**Status.** RetroArch is the frontend (GPLv3); the libretro API itself is MIT. **Cores have individual licences**, and several (for example Snes9x, Genesis Plus GX, some FB Alpha and MAME variants, Lakka) are **non-commercial**.

**Decision.** *Launch the user's own RetroArch; never bundle cores or BIOS files.* TT Desk scans user-chosen ROM folders, matches systems by extension, and launches RetroArch (`-L core rom` on PC; an intent on Android). If TT Desk ever sells a paid tier, no emulator or non-commercial core may be part of what is paid for. TT Desk will show a legal note: only games and BIOS files the user dumped from hardware they own.

Sources: docs.libretro.com/development/licenses · retroarch.com/?page=cores · libretro.com (Retron5 licence posts)

## 3. PlayStation

| Console | Pathway | Status (Dec 2026) | Licence | Decision |
|---|---|---|---|---|
| PS2 | PCSX2 on PC; ARMSX2 / NetherSX2 on Android (sideload) | PCSX2 mature on PC. ARMSX2 is a PCSX2-based Android fork (1.0 in Oct 2025, GPL-3). | GPL-3 | Launch if installed; user supplies BIOS dumped from own console |
| PS3 | RPCS3 on PC (x86-64 and ARM64); Android forks experimental | RPCS3 alpha builds through 2026 with growing ARM64 support. Android forks (aPS3e, ARMSX3) are experimental; aPS3e had a public GPL compliance dispute with RPCS3. | GPL-2 | Launch RPCS3 on PC if installed; list Android forks as experimental only |
| PS4 | shadPS4 on PC (experimental); official **PS Remote Play** | shadPS4 v0.19–0.20 in late 2026, still incomplete. | GPL-2 | Remote Play first; shadPS4 launch as experimental |
| PS5 | Official **PS Remote Play** only | No PS5 emulator exists. | — | Remote Play only |

**PS Remote Play** official app: Windows 10/11, macOS (Big Sur → Tahoe), Android 9+ (DualShock 4 over Bluetooth on Android 10+, DualSense on Android 12+), iOS, Android TV. Needs the user's own PS4/PS5 and PSN account. Unofficial clients (e.g. chiaki-ng) exist but are not official; TT Desk will not re-implement Sony's protocol.

**Decision.** TT Desk detects the official app on the computer or phone and opens it; it never handles PSN credentials. Console encryption, firmware and DRM are never touched; no BIOS or firmware is distributed.

Sources: playstation.com/remote-play · playstation.com/support/games/playstation-remote-play-on-pc-and-mac · androidauthority.com/armsx2-ps2-emulator-test-build-3592266 · androidcentral.com/gaming/whats-going-on-with-ps3-for-android-emulation · github.com/ARMSX2/ARMSX3

## 4. Xbox

| Console | Pathway | Status | Decision |
|---|---|---|---|
| Xbox 360 | Xenia Canary on Windows PC (BSD-3 per its ports' READMEs); Android ports **experimental**: aX360e (Play Store beta since Dec 2025), XenDroid/Xendroid+, X360 Mobile (alpha; Android Authority reported security concerns), Xeo | Launch Xenia on Windows if installed; Android ports listed as experimental and not recommended by default |
| Xbox One / Series X|S | Official **Xbox remote play** — on phones now in the web browser at xbox.com/remoteplay (moved out of the Xbox mobile app; see T11 below) | Open the official page (T11) |
| Cloud | **Xbox Cloud Gaming** via the Xbox app or xbox.com/play (Game Pass Essential/Premium/Ultimate; Android 12+; region limits) | Open the official app or URL; label "Cloud gaming — runs on Microsoft servers" |

Sources: xbox.com/consoles/remote-play · xbox.com/xbox-on-mobile · news.xbox.com (cloud gaming out of beta) · github.com/xenia-android/xenia-android · androidauthority.com/ax360e-xbox-360-emulator-3625517 · androidauthority.com/new-xbox-360-emulator-android-3672973

## 5. Steam and PC games

**Detection (no login needed).** Steam stores library locations in `libraryfolders.vdf` (Valve KeyValues text) and one `appmanifest_<appid>.acf` per installed game in each library's `steamapps` folder (name, `installdir`, size, state). Install root: Windows registry `HKCU\Software\Valve\Steam\SteamPath`; macOS `~/Library/Application Support/Steam`; Linux `~/.steam/steam` or `~/.local/share/Steam`.

**Launch.** `steam://rungameid/<appid>` asks the official Steam client to start the game, so Steam keeps handling login, DRM and ownership. TT Desk never reads Steam credentials or bypasses DRM.

**Artwork.** Steam's public CDN serves header/capsule images per app ID; cache locally, show attribution, and fall back to the game name if unavailable.

**External libraries.** A Steam library folder on an external drive is a normal library entry; TT Desk reports "drive missing" when the path is absent instead of deleting anything.

**Proton / Wine on PC.** Only relevant on Linux PCs (Steam handles Proton itself). Not planned for macOS/Windows.

Sources: wiki.archlinux.org/title/Steam · docs.rs/game-detector (Steam parser) · steamcommunity.com discussion on `config/libraryfolders.vdf`

## 6. PC-to-phone streaming

TT Desk's current pipeline goes **phone → computer**. PC-to-phone needs a host on the PC and a client on the phone.

| Option | Licence | Notes |
|---|---|---|
| **Sunshine** (host) + **Moonlight** (client) | GPL-3 (both) | Mature, hardware encoding (NVIDIA/AMD/Intel), web UI for pairing, Moonlight on Android. Official macOS build exists, but Sunshine on macOS has **no virtual gamepad**; Apple Silicon forks (e.g. Lumen) try to fix this. |
| Apollo (Sunshine fork) + Artemis | GPL-3 | Windows-first; automatic virtual display matching the phone's resolution. |
| Steam Remote Play / Steam Link app | Proprietary (Valve) | Works for Steam games; no integration API needed — TT Desk can just point to it. |

**Licence note.** TT Desk is MIT. Sunshine/Moonlight code must not be copied or linked into TT Desk. Running the user's installed Sunshine as a separate program and talking to it over its local web API is aggregation, not a combined work.

**Decision.** TT Desk orchestrates: detects Sunshine on the PC, checks its service is running, helps pair, installs/opens Moonlight on the phone through adb, and shows diagnostics (Wi-Fi band, ping, bitrate). The UI labels these sessions "Runs on PC · encoded on PC". Quality on an older Intel laptop is not promised; it must be measured.

Sources: docs.lizardbyte.dev/projects/sunshine (legal) · github.com/LizardByte/Sunshine · moonlight-stream releases · github.com/ClassicOldSong/Apollo · github.com/orgs/LizardByte/discussions/777

## 7. Live streaming (TT Live Studio)

### 7.1 Destinations

| Platform | Ingest | API / auth | Notes |
|---|---|---|---|
| **YouTube Live** | RTMP/RTMPS from a `liveStream` resource | YouTube Data API v3: `liveBroadcasts.insert` → `liveStreams.insert` → `liveBroadcasts.bind` → `liveBroadcasts.transition`. OAuth by the channel owner's Google account. | Needs a Google Cloud project and OAuth consent setup by the developer (sensitive YouTube scopes need Google verification for public use). |
| **Twitch** | `rtmp(s)://<ingest>/app/<stream_key>`; ingest list from `https://ingest.twitch.tv/ingests` (no auth) | Helix `GET /streams/key` with user token scope `channel:read:stream_key` | Needs a Twitch developer app (client ID). |
| **Kick** | RTMPS URL + stream key from the Creator Dashboard | Public API `api.kick.com/public/v1`, OAuth 2.1 + PKCE on `id.kick.com`; a `streamkey:read` scope and `channel:write` (title/category) are documented by third-party SDKs | docs.kick.com refused automated fetching during this research; scopes must be re-checked there before coding. OBS has no built-in Kick preset, so "Custom RTMPS" is the standard path. |

**Plan.** Phase 1 = manual mode for all three: user pastes server URL + stream key, stored encrypted with Electron `safeStorage`, never logged, masked in the UI. Phase 2 = OAuth sign-in per platform (requires you to register developer apps; desktop apps must use PKCE / loopback redirects and cannot keep a client secret secret).

**Multi-platform at once.** FFmpeg's `tee` output can send one encode to several RTMP servers, but upload bandwidth multiplies. TT Desk will not advertise simultaneous streaming until it is implemented and tested on a real connection.

### 7.2 Capture and encoding

- **Encoder:** FFmpeg as a separate executable (downloaded like adb, checksum-verified). Use an **LGPL build** with hardware encoders (VideoToolbox on Mac, NVENC/QSV/AMF/Media Foundation on Windows). libx264/libx265 make the binary GPL; that is allowed as a separate program but brings source-offer obligations, so the LGPL build is the default.
- **Workflow A (PC game):** Electron `desktopCapturer` + `getDisplayMedia` (screen or window). System audio: Windows loopback works; macOS needs 13+ (and the `NSAudioCaptureUsageDescription` Info.plist key on 14.2+, CoreAudio Tap since Electron 39). **macOS 12: no system audio.** Alternative: FFmpeg captures the screen directly (`avfoundation`, `ddagrab/gdigrab`) for lower CPU.
- **Workflow B (Android game) — the strongest first candidate:** TT Desk already receives the phone's **hardware-encoded H.264** stream. It can be remuxed to FLV/RTMP **without re-encoding** (`-c:v copy`), so the phone does the video encoding and the computer only re-encodes audio (Opus → AAC). To verify: platforms expect a keyframe about every 2 s; the scrcpy server's encoder interval may need setting through its codec-options parameter, and scrcpy 5.1 changed how config packets accompany key frames.
- **Phone camera:** the scrcpy server can capture an Android camera (Android 12+) as a second source.
- **Low-power mode:** 720p30 at 2.5–4 Mbps, hardware encoder only, copy-mode for Android sources.
- **Statistics:** bitrate, FPS, dropped/duplicated frames and speed are read from FFmpeg's `-progress` output — real numbers only.

Sources: developers.google.com/youtube/v3/live/docs · developers.google.com/youtube/v3/live/life-of-a-broadcast · dev.twitch.tv/docs/video-broadcast · help.kick.com/en/articles/7066931 · electronjs.org/docs/latest/api/desktop-capturer · ffmpeg.org/legal.html

## 8. Controllers

- **On the PC:** the Chromium **Gamepad API** (`navigator.getGamepads()`) works in Electron for Xbox, PlayStation, and most USB/Bluetooth pads: detection, live input test, per-game profiles. No native module needed.
- **To the Android device:** scrcpy has supported gamepads since 2.7 by creating a virtual HID gamepad on the device (**UHID**, default) or via AOA over USB; since 3.3 UHID devices are associated with virtual displays. TT Desk's `protocol.js` already defines `UHID_CREATE/INPUT/DESTROY`. Plan: send a standard HID gamepad report descriptor with `UHID_CREATE`, then translate Gamepad API state into HID reports. Old Android versions may lack UHID support. Needs testing on your phone and TV box.
- Button remapping is done in TT Desk before the report is sent; nothing is written to the controller's firmware.

Sources: github.com/Genymobile/scrcpy (README, v2.7 and v3.3 release notes) · ubuntuhandbook.org scrcpy 2.7 article

## 9. Storage, security and monitoring building blocks

| Need | Technology | Notes |
|---|---|---|
| Drives on the computer | Node `fs.statfs` (capacity) + OS listing (`/Volumes`, drive letters) or `systeminformation` (MIT) `fsSize`/`blockDevices` | Read-only; TT Desk never formats or partitions. |
| Phone storage | `adb shell df`, `sm list-volumes` | Already have adb. |
| Transfers | `adb push` per file + SHA-256 compare; resumable = skip files already verified | Integrity manifest per library (`tt-library.json`). |
| Secrets | Electron `safeStorage` (Keychain on macOS, DPAPI on Windows, libsecret/kwallet on Linux; plain fallback must be detected) | The sync API is deprecated (removal planned in Electron 46) — use the async API. Ad-hoc-signed Mac builds may get Keychain re-prompts after updates. |
| CPU / RAM | Node `os` module, or `systeminformation.currentLoad()/mem()` | Real values on all platforms. |
| Temperatures | `systeminformation.cpuTemperature()` | Often unavailable: Windows may need admin rights; macOS needs an extra native package (Intel vs Apple Silicon variants). Show "not exposed" when empty. |
| GPU usage | NVIDIA via `nvidia-smi`; others limited | Show only when available. |
| FPS | Android: frame stats via `dumpsys` (to be verified per device); PC: needs a frame-timing tool (e.g. PresentMon on Windows — not yet researched) | Never estimated. |
| Network latency | ICMP/TCP ping to ingest server or phone | Real measurement. |

Sources: electronjs.org/docs/latest/api/safe-storage · systeminformation.io/issues.html · npmjs.com/package/systeminformation

## 10. Platform versions to track

| Component | In TT Desk | Current upstream (Dec 2026) | Action |
|---|---|---|---|
| Electron | 43.8.13 | 44.x (drops macOS 12). 43 series EOL January 2027. | Decide macOS 12 support before Jan 2027. |
| scrcpy server | 5.0.1 (pinned, checksum) | 5.0.1 (Oct 2026); **5.1** published very recently (key frames now carry codec config; socket send timeout; gamepad duplicate fix) | Do not upgrade blindly: protocol version string and packet behaviour must be re-tested. |
| Node | 22 | — | Fine. |

Sources: electronjs.org/blog/electron-44-0 · electronjs.org/docs/latest/breaking-changes · en.wikipedia.org/wiki/Scrcpy · newreleases.io (scrcpy v5.1)

## 11. Things TT Desk will never do

Bypass Steam/console/PSN/Xbox authentication, DRM, encryption or ownership checks; distribute games, BIOS, firmware, keys or non-commercial cores; claim a game works without a recorded test; show a Play button without a verified execution method; format, partition or erase drives; store passwords; log stream keys or tokens.

## 12. Console emulators on the Android device (A1)

Direction chosen by the user: console games run **on the phone**; TT Desk on the computer is the interface. TT Desk does not contain or modify any emulator: it detects the emulator apps installed on the phone, compares the phone with each project's **published** minimum, opens the emulator in a TT Desk window, and (from A2) starts games in it. It must work on any Android phone, so nothing is tied to one model.

Phone capabilities are read in one `adb shell` call: `ro.soc.*`, `ro.board.platform`, `ro.product.cpu.abilist`, SDK/release, `MemTotal`, the `GLES:` line of `dumpsys SurfaceFlinger` (GPU vendor and model), `pm list features` (Vulkan version encoded as major<<22 | minor<<12 | patch), the `atomics` CPU flag (ARMv8.1), `df -k /sdcard`, and `pm list packages`.

| Emulator | Console | Android package | Source / licence | Published requirements used by TT Desk |
|---|---|---|---|---|
| ARMSX2 | PS2 | `come.nanodata.armsx2` | Google Play; PCSX2-based, GPL-3.0 | 64-bit ARM ("for ARM64 platforms"). Mali support improved in 2026 releases. |
| NetherSX2 | PS2 | `xyz.aethersx2.android` | github.com/Trixarian/NetherSX2-patch; patch of the closed-source AetherSX2 | Android 8.0+, 64-bit ARM |
| ARMSX3 | PS3 | `com.armsx3.play` | Google Play; RPCS3-based, GPL-2.0 | Minimum: Android 11, 64-bit ARMv8.1, Snapdragon 865/870 or Mali-G57-class GPU (Adreno 650 with Vulkan 1.1), 8 GB RAM. Recommended: Android 13, Snapdragon 8 Gen 2 / Adreno 740, 12 GB RAM. Supports the MaliSX2 driver for Mali-G31…G720 (Dec 2026). |
| aPS3e | PS3 | `aenu.aps3e` | Google Play | None verified → always "no published requirements" |
| hakuX | Original Xbox | `com.rfandango.haku_x` (from the project; app-name match kept as fallback) | github.com/rfandango/hakuX | 64-bit ARM + Vulkan; no BIOS, MCPX or HDD image needed (README) |
| X1 BOX | Original Xbox | `com.izzy2lost.x1box` | no verified download page | Android 8.0+; needs the user's own Xbox BIOS, MCPX ROM and HDD image |
| aX360e | Xbox 360 | `aenu.ax360e` (paid), `aenu.ax360e.free` | Google Play (paid) + github.com/aenu1/ax360e (free) | Android 9+, Vulkan, 64-bit ARM |
| XenDroid | Xbox 360 | `xendroid.compose` | no verified download page | Android 10+; README: Snapdragon 8 Gen 2+ with Adreno 740+, lower Adreno 7xx untested (treated as "unknown"), other GPUs outside its stated support |

Not listed on purpose: X360 Mobile (Android Authority reported security concerns, June 2026) and unknown "Mali" forks of other emulators (Android Authority advised caution).

Rules TT Desk follows:
- A requirement the phone does not report stays **unknown** (shown as "?"), never assumed.
- RAM check allows 15% because Android reports less than the box size (an 8 GB phone shows about 7.3 GiB).
- Mali GPUs: Valhall generation (G57/G68/G77/G78/G310…G925) counts as "G57 or equivalent"; Bifrost (G31/G51/G52/G71/G72) does not; G76 is unknown.
- Meeting a minimum is not a compatibility result: games stay "Not tested" until played.
- First test phone, Xiaomi 15T: Dimensity 8400 Ultra, Mali-G720 MC7, 12 GB RAM (GSMArena). Expected from the tables above: ARMSX2/NetherSX2 meet; ARMSX3 meets its minimum but not the recommended tier; aX360e meets its listed minimum; XenDroid is outside its stated GPU support. To be confirmed on the phone.

Answered in A2 — see §13.

Sources: apkcombo.com/armsx2-ps2-emulator/come.nanodata.armsx2 · androidauthority.com (ARMSX2 Play release, ARMSX2 Mali update, ARMSX3 Play release, ARMSX3 MaliSX2 support, XenDroid, hakuX, X360 Mobile, Mali emulation tips) · cafebazaar.ir/app/com.armsx3.play (ARMSX3 requirements) · cafebazaar.ir/app/aenu.ax360e.free · alternativeto.net/software/ax360e · alternativeto.net/software/xendroid (README requirements) · apkpure.net (NetherSX2 Android 8.0+, XenDroid package) · github.com/Trixarian/NetherSX2-patch · apkcombo.com/x1-box/com.izzy2lost.x1box · gsmarena.com/xiaomi_15t-review-2889.php

## 13. Starting a PS2 game from TT Desk (A2)

**Reference.** ES-DE (the Android frontend) publishes how it starts each emulator in `resources/systems/android/es_find_rules.xml` and `es_systems.xml` (read from the GitHub mirror RetroDECK/ES-DE, commit `15e1b23`, 2026-09-26). TT Desk copies only package/activity names and intent shapes, no code.

| Emulator | Packages / activities (ES-DE find rules) | How ES-DE passes the game |
|---|---|---|
| ARMSX2 | `come.nanodata.armsx2/com.armsx2.MainActivity`, `com.armsx2/.MainActivity`, `com.armsx2.nightly/com.armsx2.MainActivity`, `come.nanodata.armsx2/kr.co.iefriends.pcsx2.MainActivity`, `come.nanodata.armsx2.debug/kr.co.iefriends.pcsx2.MainActivity` | action VIEW, data = the game (SAF link) |
| NetherSX2 / AetherSX2 | `xyz.aethersx2.android/.EmulationActivity`; Turnip builds `xyz.aethersx2.tturnip/…` and `xyz.aethersx2.cturnip/xyz.aethersx2.android.EmulationActivity` | clear task + clear top, action MAIN, extra `bootPath` = the game (SAF link) |
| ARMSX3 (for A5) | `com.armsx3/com.armsx2.Main` | — |
| aPS3e (for A5) | `aenu.aps3e(.premium)/aenu.aps3e.EmulatorActivity` | — |
| aX360e, XenDroid (for A4) | `aenu.ax360e(.free)/aenu.ax360e.EmulatorActivity`, `xendroid.compose/.EmulatorHostActivity` | — |

ES-DE's PS2 extensions: .bin .chd .ciso .cso .dump .elf .gz .m3u .mdf .img .iso .isz .nrg.

**What TT Desk does over adb.** It has no storage-access grant of its own, so it passes `file:///…` (ARMSX2) or the plain path (NetherSX2) with `am start --display <TT Desk window's display>`. Whether the emulator accepts that depends on its version and on whether it has "All files access" (NetherSX2 asks for it). If `am start` reports that the activity does not exist, the next known activity is tried; if the hand-over fails, the emulator is opened in the window instead (scrcpy START_APP on that display) so the user can pick the game. **Status: implemented, not yet tested on a real phone.**

**Recognising a PS2 disc.** ISO 9660: the primary volume descriptor is in sector 16 ("CD001" at byte 1); raw CD images use 2352-byte sectors with the 2048 data bytes at offset 24 (Mode 2 Form 1) or 16 (Mode 1). The root directory record sits at byte 156 of the descriptor (extent LBA at +2, size at +10, little-endian). A PS2 disc's SYSTEM.CNF has `BOOT2 = cdrom0:\SLUS_209.46;1` → disc ID SLUS-20946; PS1 discs use `BOOT =`; PS3 discs have `PS3_DISC.SFB`. TT Desk reads at most 1 + 1 + 8 + 1 sectors per disc with `adb exec-out dd`.

**PS2 BIOS check.** A PS2 BIOS image is 4 MB (some 8 MB) and starts with a ROMDIR table whose first entries are `RESET` and `ROMDIR`. TT Desk checks the first 16 KB of 4/8 MB `.bin` files for that pattern and reports the file; the BIOS folder itself is chosen in each emulator's setup wizard (NetherSX2's default is `Android/data/xyz.aethersx2.android/files/bios`; ARMSX2 asks for BIOS, games and data folders).

## 14. Controllers (A3a, and the plan for A3b)

**On the computer (done in A3a).** TT Desk reads controllers with the W3C Gamepad API inside its own window (Electron 43.8.13 = Chromium 150; the page is a secure context, checked in the real app). Facts the implementation relies on:
- Controllers are exposed only after a button press, and `navigator.getGamepads()` returns a fixed-length array with empty slots.
- The `standard` mapping has 17 buttons (A/B/X/Y order = bottom/right/left/top, bumpers, triggers, View/Menu, stick presses, D-pad, home) and 4 axes; anything else is shown by number. Chromium adds extra buttons after index 16 (for example the DualSense touchpad press).
- Chromium names controllers as `Name (… Vendor: 045e Product: 028e)` on Windows/Linux and `045e-028e-Name` on macOS; TT Desk reads the USB vendor ID from either to name the maker and label the buttons.
- Vibration: `vibrationActuator.effects` lists `dual-rumble` and, since Chrome 126, `trigger-rumble` (Xbox impulse triggers); TT Desk only shows a vibration test for effects the controller lists.

**To the phone (done in A3b).** Read from scrcpy v5.0.1's source (Apache-2.0):
- Messages: UHID_CREATE = type 12, id (u16 BE), vendor (u16), product (u16), name (u8 length + UTF-8, ≤127), descriptor (u16 length + bytes); UHID_INPUT = 13, id, size (u16), data; UHID_DESTROY = 14, id. TT Desk's encoders reproduce scrcpy's serialization tests exactly.
- Gamepad (`app/src/hid/hid_gamepad.c`, `app/src/uhid/gamepad_uhid.c`): an 80-byte descriptor, presented as "Microsoft X-Box 360 Pad" 045e:028e; 15-byte report: left X/Y and right X/Y as 0–65535 (centre 0x8000), L2/R2 as 0–32767, 16 button bits (A 0x0001, B 0x0002, X 0x0008, Y 0x0010, LB 0x0040, RB 0x0080, Back 0x0400, Start 0x0800, Guide 0x1000, LS 0x2000, RS 0x4000), hat 0–8 (1 = up, clockwise). UHID ids 3–10.
- Server (`UhidManager.java`, `Controller.java`): opens `/dev/uhid`, writes UHID_CREATE2/INPUT2; on Android 15+ with a virtual display it associates the devices with that display (`addUniqueIdAssociationByPort`); all devices are closed when the session ends. A failure while opening `/dev/uhid` throws in the control thread, which ends the whole session — hence TT Desk's support check (`( exec 3<>/dev/uhid )` over adb, same user as the server) before the first UHID_CREATE.
- scrcpy's gamepad descriptor has no output report, so games cannot send vibration back.

Sources: web.dev "Play the Chrome dino game with your gamepad" (Gamepad API, mapping, haptics) · MDN GamepadHapticActuator.effects · caniuse (trigger-rumble from Chrome 126) · scrcpy v2.7 release notes and doc/gamepad.md.

## 15. Xbox and Xbox 360 games (A4)

**Launch rules** (ES-DE Android `es_systems.xml` / `es_find_rules.xml`, mirror commit `15e1b23`):

| Emulator | Component | How the game is passed |
|---|---|---|
| aX360e | `aenu.ax360e(.free)/aenu.ax360e.EmulatorActivity` | action `aenu.intent.action.AX360E`, string extra `game_uri` |
| XenDroid | `xendroid.compose/.EmulatorHostActivity` | data, no action |
| hakuX | `com.rfandango.haku_x/.LauncherActivity` | action VIEW, data |
| X1 BOX | `com.izzy2lost.x1box/.LauncherActivity` | action VIEW, data |
| Xenra (not added) | `Ali.Xanite(.green)/Ali.Xanite.LauncherActivity`, now `Mohammed.Xanite.android` | data |

ES-DE extensions: Xbox 360 `.iso .xex .zar` and folders; Xbox `.iso .xiso`.

**Disc format (XDVDFS).** 2048-byte sectors. Sector 32 of the game partition holds "MICROSOFT*XBOX*MEDIA" at 0x0 and 0x7EC, the root directory sector at 0x14 and its size at 0x18. Directory entries form a binary tree: left and right offsets (u16, in 4-byte units), start sector (u32), size (u32), attributes (u8, 0x10 = directory), name length (u8), name; empty space is 0xFF. The game partition is at 0 (rebuilt XISO), 0x0FD90000 (XGD2), 0x02080000 (XGD3) or 0x18300000 (XGD1), the order XboxDev's extract-xiso checks them (commit `3f5b62c`). Full Xbox 360 images also contain a small video partition with ISO 9660, so TT Desk checks XDVDFS after ISO 9660.

**Game executables.** default.xbe: "XBEH", base address at 0x104, certificate address at 0x118; certificate +8 title ID (shown as two letters and a number, e.g. MS-004), +12 title name (UTF-16, 40 characters). default.xex: "XEX2", optional header count at 0x14 (big-endian), headers at 0x18; key 0x00040006 (execution info) points to a structure whose title ID is at +12.

**Xenra / Xanite.** Reviewers found its first release (August 2025) had no working emulation; Xbox 360 support was added in v0.3.0 and v0.5.0 moved to a new package name. Left out until it has an established track record.

Sources: multimedia.cx "Xbox DVD Filesystem Details" (XDVDFS v0.2) · xboxdevwiki.net XISO · free60.org GDFX · github.com/XboxDev/extract-xiso · Android Authority (aX360e on Google Play, XenDroid, Xanite) · Notebookcheck (Xanite) · newreleases.io (Xenra v0.3.0, v0.5.0).

## 16. PS3 games (A5)

**Launch rules** (ES-DE Android, mirror commit `15e1b23`). System `ps3`, extensions `.iso .ps3` (a `.ps3` folder is a game folder):

| Command (ES-DE label) | Intent |
|---|---|
| aPS3e Directory | `aenu.aps3e(.premium)/aenu.aps3e.EmulatorActivity`, action `aenu.intent.action.APS3E`, extra `game_dir` = plain path |
| aPS3e ISO | same component and action, extra `iso_uri` = storage-access link |
| ARMSX3 Directory or ISO | `com.armsx3/com.armsx2.Main`, no action, extra `path` = plain path |
| aPS3e / ARMSX3 Game Serial | game already installed inside the emulator (not used by TT Desk) |

Plain paths (`%ROM%`) are what TT Desk can pass over adb, so for PS3 the hand-over matches ES-DE except for aPS3e ISOs.

**PARAM.SFO** (RPCS3 `rpcs3/Loader/PSF.cpp`, commit `33afa21`): little-endian header "\0PSF", version, key-table offset, data-table offset, entry count; 16-byte entries (key offset u16, format u16 — 0x0204 string, 0x0004 raw, 0x0404 integer — length, max length, data offset). PS3 games have CATEGORY DG (disc) or HG (hard disk), a TITLE, a TITLE_ID and PS3_SYSTEM_VER. On a disc it is `PS3_GAME/PARAM.SFO`.

**PS3UPDAT.PUP** (RPCS3 `rpcs3/Loader/PUP.h/.cpp`): magic "SCEUF\0\0\0", then big-endian package version, image version, file count, header length, data length; 32-byte file entries (id, offset, length) from 0x30. Entry 0x100 is the version text; RPCS3 reads it the same way. Sony publishes the file on its PS3 system software page (latest 4.93 when checked) and asks that it be saved as PS3UPDAT.PUP.

Sources: ES-DE `es_systems.xml` / `es_find_rules.xml` · RPCS3 `PSF.cpp`, `PUP.cpp`, `main_window.cpp` · playstation.com PS3 system software update page.

## 17. Drives on the computer (A6a)

- **Where drives appear**: macOS mounts volumes under `/Volumes`, where the startup disk is a symbolic link to `/` (skipped). Windows uses drive letters; the system drive is `%SystemDrive%` (skipped). Linux desktops mount removable media under `/media/<user>` or `/run/media/<user>`; `/mnt` is checked too.
- **Free space** comes from Node's `fs.statfs` (blocks × block size; available blocks for free space), available in the Node versions used by Electron 43 and by the tests (Node 22).
- **Identification** reuses the phone's code: the same probes read sectors through a local reader (`fs` read at an offset) instead of `adb exec-out dd`.
- Telling removable from fixed drives on Windows needs a system query (for example WMI / `Get-Volume`), not used yet; on macOS `diskutil info` could tell internal from external. Both are candidates for later.

## 18. Copying games to the phone, verified (A6b)

- **Transfer**: `adb push <local> <remote>` copies files and folders over USB or Wi-Fi ADB. It shows no machine-readable progress when not on a terminal, so TT Desk polls the size on the phone every second (`stat -c %s` for a file, `du -sk` for a folder) and derives speed and time left.
- **Free space**: `df -k /sdcard` (1K blocks, "Available" column) before starting; a 64 MB margin is kept.
- **Checking**: Android's toybox has `sha256sum` (Android 6+). TT Desk runs it on the phone over every file of the copy (`find … -type f -exec sha256sum {} +`) and hashes the drive's files with Node's `crypto`; the lists must match exactly (same files, same hashes, nothing extra or missing).
- **Atomic finish**: the copy is written as `<name>.ttpart` and renamed with `mv` (same folder, same file system) only after the check, so a game never appears half-copied under its real name.
- **Cancel**: the adb process is killed (AbortSignal); the `.ttpart` is left until the user chooses to remove it.
- **Unplugged drive**: detected when the drive is no longer in the current list after a failed push.
- **Why `/sdcard/Games/<console>`**: shared storage readable by the emulators (they ask for a folder through Android's file picker) and already searched by TT Desk's game scan. Android/data folders of the emulators are not reliably writable over adb on Android 11+.

## 19. Settings allow-list (T07a)

- **Why**: TT Desk treats its window (renderer) as untrusted — it is sandboxed and talks to the main process only through allow-listed channels — so the main process must also check the values it receives. TT Desk's renderer could save any key, and three keys are paths of programs the main process runs; one is a file the `ddicon://` protocol serves back to the renderer.
- **How**: `settings:set` passes the patch through `checkSettingsPatch()` — one rule per key (choice lists, booleans, number ranges with clamping, app-id lists, `{x,y}` layouts clamped to 0–1, adb serials as printable non-space text, structured gaming data). Unknown and main-only keys are dropped; values are rebuilt, not copied, so extra nested properties do not survive. Only own keys of plain objects are read, so `__proto__` cannot reach `Object.assign` on the store.
- **Keeping it in sync**: a test scans the renderer source for every literal key passed to `settings:set` / `saveSettings` / the Settings page helpers and fails if one has no rule; another fails if a default setting is neither allowed nor main-only. The demo records every change it saves and the UI test checks all of them against the real rules.
- **Wallpaper**: `wallpaper:choose` already copied the picked image to `userData/wallpaper.<ext>`; the protocol now serves only that file pattern in that folder (`isOwnWallpaper`). DroidDesk-era wallpapers (in the old `appData/DroidDesk` folder) are copied over once at start.
- **Next (T07b)**: secrets go to a separate encrypted file through `safeStorage.encryptString`; on Linux `safeStorage.getSelectedStorageBackend()` returning `basic_text` means no real encryption, so TT Desk will refuse to store keys there.

## 20. Stream keys in the operating system's key store (T07b)

- **API**: Electron 43 has both the old synchronous `safeStorage` calls and the async ones (`isAsyncEncryptionAvailable`, `encryptStringAsync`, `decryptStringAsync`). Electron's documentation marks the synchronous API deprecated and says it will be removed in Electron 46, so TT Desk uses the async API from the start. `decryptStringAsync` can ask for re-encryption (`shouldReEncrypt`, key rotation); TT Desk then re-encrypts and saves.
- **Back ends**: macOS Keychain, Windows DPAPI; on Linux `getSelectedStorageBackend()` names the password manager (`gnome_libsecret`, `kwallet`, `kwallet5`, `kwallet6`), `basic_text` when none is found — then items are protected only by a hardcoded password, so TT Desk treats it as not secure — and `unknown` before the app is ready.
- **What is encrypted**: the server URL and the key together (some platforms give account-specific server URLs, and users sometimes paste the key into the URL); only the host name is kept in clear for display.
- **Testing**: on the Linux test machine, without a keyring the real app reports `basic_text` and refuses; with GNOME Keyring started in a D-Bus session and `--password-store=gnome-libsecret`, it reports `gnome_libsecret`, encrypts and decrypts for real. macOS and Windows use the same Electron calls; not run here.
- **Platform server URLs** are not prefilled: they differ per account or change over time (for example Kick and some Twitch ingest servers), so TT Desk asks for the URL shown on the platform's own streaming page.

## 21. Going live from a phone window (T08a)

- **Platform requirements used**: YouTube's encoder settings page recommends a keyframe every 2 seconds and says not to exceed 4; audio AAC or MP3; RTMP/RTMPS; constant bit rate recommended. YouTube's ingest error list includes "Please provide one audio stream" — so a sound track is always sent (silent until T08b).
- **Keyframes from the phone**: scrcpy's encoder sets `KEY_I_FRAME_INTERVAL` to 10 s by default and applies user codec options after its defaults, so `video_codec_options=i-frame-interval=2` overrides it. Only game windows ask for it, to leave other windows as they were.
- **Why FLV in between**: piping raw H.264 into ffmpeg loses the phone's timing (ffmpeg guessed 25 fps; keyframes arrived 2.6 s apart instead of 2.0 s in a test). Wrapping each frame in an FLV tag with the phone's timestamp gave keyframes exactly 2.00 s apart at the server.
- **ffmpeg details found by testing (6.1.1)**: the FLV input needs a small probe (`-probesize 65536 -analyzeduration 300000`) or nothing is sent for ~5 s; `-fflags +nobuffer` must not be used — it dropped the frames read while probing (the first 2 s); `-shortest` makes ffmpeg end when the video ends (the silent source is endless); with stream copy, `-progress` reports no frame count, so the relay counts frames itself and treats "live" as ffmpeg reporting output time and bytes sent.
- **Test server**: `ffmpeg -listen 1 -i rtmp://127.0.0.1:PORT/app/key -c copy out.flv` accepts one publisher and records it; `ffprobe` checks codecs, size, duration and keyframe times. It accepts a single connection, so the pre-flight's connection test goes to a stand-in on the same port first.
- **Not done yet**: the phone's sound (T08b: Opus from the phone → AAC), reconnecting after drops, checking the real keyframe interval before going live, passing the key to ffmpeg some way other than its command line.

## 22. The phone's sound in the stream (T08b)

- **Why Matroska inside TT Desk**: the phone's sound arrives as Opus. Classic FLV cannot carry Opus, so the relay now writes a live Matroska stream (H.264 + Opus, unknown sizes) that ffmpeg's matroska demuxer reads from a pipe; ffmpeg copies the video and converts the sound to AAC for RTMP/FLV. Tested: a 1 kHz tone arrived at about −24 dB, aligned with the picture.
- **Silence**: the 3-byte Opus packet `F8 FF FE` (CELT, fullband, 20 ms) decodes to digital silence (measured −91 dB); the relay uses it to keep the sound track continuous, so ffmpeg never waits for sound.
- **Sync**: scrcpy's video and audio timestamps are both in microseconds; two TT Desk sessions on the same phone gave timestamps on one clock in the tests, so both tracks use the first video keyframe as zero. A tone that started 3.00 s after it was found at 3.02 s in the received stream.
- **Level meter**: `astats` + `ametadata=mode=print` — through ffmpeg's info log, because the `file=` option of ametadata buffers its output (nothing arrived for tens of seconds). With `-nostats` the info log is quiet apart from startup lines, which are kept only with the key removed.
- **Captures**: TT Desk captures the phone's playback the way scrcpy does (Android 11+); scrcpy's default source captures the whole output and may stop it on the phone, and "audio dup" (Android 13+) keeps it playing. Two captures at once were not tested on hardware; TT Desk shares one.

## 23. Phone performance readings (T06)

- **Thermal status**: Android's `ThrottlingSeverity` (hardware/interfaces/thermal AIDL): NONE 0, LIGHT 1, MODERATE 2, SEVERE 3, CRITICAL 4, EMERGENCY 5, SHUTDOWN 6 — "severe" is where the user experience is largely impacted. `dumpsys thermalservice` (ThermalManagerService.dumpInternal) prints `Thermal Status: N`, `Cached temperatures:` and, when the HAL is ready, `Current temperatures from HAL:` with one `Temperature{mValue=…, mType=…, mName=…, mStatus=…}` per line (tab-indented).
- **Sensor types**: `TemperatureType` — UNKNOWN −1, CPU 0, GPU 1, BATTERY 2, SKIN 3, USB_PORT 4, POWER_AMPLIFIER 5, BCL_VOLTAGE 6, BCL_CURRENT 7, BCL_PERCENTAGE 8, NPU 9, TPU 10, DISPLAY 11, MODEM 12, SOC 13, WIFI 14, CAMERA 15, FLASHLIGHT 16, SPEAKER 17, AMBIENT 18, POGO 19. The three BCL types are battery-current-limiter values, not temperatures: not shown as °C.
- **CPU**: load from two `/proc/stat` readings (busy = total − idle − iowait); speeds from `scaling_cur_freq`, the allowed maximum `scaling_max_freq` and the hardware maximum `cpuinfo_max_freq` (kHz). An allowed maximum below the hardware maximum means the phone is holding the core back (heat or a power mode — the files do not say which).
- **Battery**: `dumpsys battery` gives the temperature in tenths of °C and the voltage in mV.
- **GPU**: only `/sys/class/kgsl/kgsl-3d0/gpu_busy_percentage` (Adreno, "NN %") is read; other GPUs expose vendor-specific files whose formats were not verified, so they are not read.
- **Checked here**: the command runs in a real POSIX shell on Linux (same /proc formats) and its output parses; the Android-only parts were checked against representative outputs built from the formats above.

## 24. Reconnecting a live stream (T08c)

- **Detection**: ffmpeg exits with an error when the RTMP connection breaks (broken pipe, connection reset, refused). A connection can also die silently (no error, writes block); `-rw_timeout` (a generic I/O option, in microseconds) makes ffmpeg give up on a blocked write, and TT Desk also watches ffmpeg's progress: no bytes leaving for 12 s while live → the connection is ended. ffmpeg's RTMP `-timeout` option was not used: it is for listening and implies `-rtmp_listen 1`.
- **Connect time limit**: a new connection to an unreachable address can wait for the operating system's TCP timeout (minutes); TT Desk abandons an attempt that has sent nothing after 20 s.
- **What is retried**: only after the stream has been live, and only network-type failures. A rejected publish (for example `NetStream.Publish.BadName`) or a TLS failure is not retried.
- **Each attempt**: a new ffmpeg with a new Matroska header; the relay waits for the next keyframe (at most 2 s away with the 2-second keyframe interval), so the platform's new segment starts cleanly.
- **Tested**: the local test server (`ffmpeg -listen 1`) killed with SIGKILL during a live stream and a new one started on the same port; the relay reconnected and the new server received H.264 + AAC beginning with a keyframe.


## T11 — PS5/PS4 and Xbox Series/One on the phone (checked 2026-12-15)

What exists today, and what TT Desk does with it. None of these run the game on the phone; the method is labelled on every card.

| Option | How it reaches the phone | Method (where the game runs / who encodes) | Package or address | What TT Desk does |
|---|---|---|---|---|
| PS Remote Play | Sony's Android app | Console Remote Play (your PS5/PS4 / your console) | `com.playstation.remoteplay` | Detects it; opens it in a game window (streamReady, 2-second keyframes); else opens its Google Play page on the phone |
| PlayStation App | Sony's companion app (friends, store; can start Remote Play) | — (companion) | `com.scee.psxandroid` | Detects it; opens it in a normal window; else its Google Play page |
| Xbox Cloud Gaming | Web page in the phone's browser | Cloud gaming (Microsoft's servers) | https://www.xbox.com/play | Opens the page in a new game window (blank virtual display + `am start -a VIEW`), streamReady |
| Xbox remote play | Web page in the phone's browser (moved out of the Xbox mobile app) | Console Remote Play (your Xbox) | https://www.xbox.com/remoteplay | Same as above |
| Xbox app | Microsoft's companion app (friends, Game Pass, store) | — (companion) | `com.microsoft.xboxone.smartglass` | Detects it; opens it in a normal window; else its Google Play page |

Requirements shown on the cards, from the makers:
- **PS Remote Play**: console on or in rest mode, signed in to the same account, at least 15 Mbps recommended by Sony. Sony supports DualSense / DUALSHOCK 4 in the app, so TT Desk's virtual Xbox 360 controller may not be recognised there (untested).
- **Xbox Cloud Gaming**: Game Pass Essential, Premium or Ultimate (select free-to-play games with a free Microsoft account), at least 20 Mbps recommended. Source: news.xbox.com "Getting started with Xbox Cloud Gaming" (Dec 2025).
- **xbox.com/play on Android**: Android 12.0 or later, Microsoft Edge or Google Chrome 85+. Source: support.xbox.com "Supported browsers for cloud gaming on the web". TT Desk warns (does not block) below Android 12 (SDK 31).
- **xbox.com/remoteplay**: remote features turned on on the console. Source: xbox.com/xbox-on-mobile ("stream games … at xbox.com/play or play games installed on your console remotely at xbox.com/remoteplay").

Not done, on purpose:
- No sign-in, pairing, account or subscription handling: these stay inside Sony's and Microsoft's apps and pages.
- No claim that these windows can always be streamed: an app that sets Android's secure-window flag shows black in a captured display (TT Desk says so on the card). Untested with PS Remote Play.

Sources: play.google.com (com.playstation.remoteplay, com.scee.psxandroid, com.microsoft.xboxone.smartglass) · playstation.com/remote-play · support.xbox.com/help/games-apps/cloud-gaming/supported_browsers · news.xbox.com/en-us/2025/12/19/getting-started-with-xbox-cloud-gaming · xbox.com/en-US/xbox-on-mobile


## T16a — routing rules (2026-12-15)

`src/renderer/js/gaming/route.js` is the only place that turns a library entry into an action. Order of the rules (first match wins):
1. Method not implemented in TT Desk (`native-pc`, `compat-layer`, `pc-to-phone`, or unknown) → no action, `method-not-yet`.
2. No launch recipe → console game: `emulator-no-folders` when an installed emulator cannot take the game's folder, else `no-emulator` (next step: the console page); anything else `no-launch`.
3. Launch kind other than an Android app or an emulator hand-over → `no-launch`.
4. No device connected → `no-device`; the launch belongs to another device → `other-device`.
5. Running → **Show** (whatever the status: the window exists).
6. Status supported/partial → **Play**.
7. Console game in an installed emulator, not tested or marked as failing → **Try**.
8. Otherwise → `no-launch`.

The unit tests check this against the older `canPlay`/`canTry` rules for every status × running × device combination (they agree, except that a running game is always shown) and read `ui/gaming.js` to make sure it does not decide Play/Try itself. Console-page rows use `emulatorActions()` / `remoteActions()`; web options must be `https://`.


## T09a — overlay and re-encoding (2026-12-16)

- **Why re-encode.** An overlay changes the pixels, so the phone's H.264 cannot be passed through; ffmpeg decodes it, draws the overlay (`overlay` filter, `eof_action=repeat` for a one-frame picture) and encodes again. Without an overlay nothing changes (stream copy).
- **Why the window draws the text.** ffmpeg's `drawtext` needs a font file and libfreetype, and shapes Arabic only with extra libraries (fribidi/harfbuzz) that many builds lack. Chromium's canvas shapes every script, so the window draws the text into a transparent PNG and ffmpeg only places the picture. The main process checks the PNG (signature, IHDR size ≤ 4096, ≤ 2 MB) and never puts user text in ffmpeg's arguments.
- **Platform settings used.** YouTube's live encoder settings page asks for a keyframe every 2 seconds (never more than 4) and constant bitrate (CBR). TT Desk forces a keyframe every 2 s (`-force_key_frames expr:gte(t,n_forced*2)`, plus `-g 120`) and uses CBR at 2.5 / 4 / 6 Mbps for ≤480p / ≤720p / larger. 6 Mbps stays within Twitch's usual 6000 kbps and YouTube's 1080p ranges. Sources: support.google.com/youtube/answer/2853702; Restream's summary of Twitch settings (support.restream.io).
- **Encoders.** An encoder listed by `ffmpeg -encoders` may still not work (no GPU, missing driver). TT Desk tries each candidate for one second with the exact stream settings:
  - Mac: `h264_videotoolbox`, then `libx264`.
  - Windows: `h264_nvenc`, `h264_qsv`, `h264_amf`, then `libx264`.
  - Linux: `h264_nvenc`, then `libx264`.
  - The first that works is remembered for that ffmpeg. Seen here: this ffmpeg 6.1.1 lists NVENC, but its test encode failed (no NVIDIA card) and x264 was used.
- **Keeping up.** ffmpeg's `-progress` gives `out_time_us`, the position of what has been encoded and sent. The relay knows how much picture the phone has sent. Lag over 3 s for 8 s, or frames dropped because ffmpeg's input queue is full (> 8 MB), means the computer is too slow. The overlay is then turned off and the connection restarted with stream copy, counted as a reconnection. An encoder/filter error before anything is sent turns the overlay off without counting a reconnection.
- **Not verified here:** VideoToolbox, NVENC, Quick Sync and AMF on real machines (the test encode decides on the user's computer); behaviour with a real platform's ingest server.
