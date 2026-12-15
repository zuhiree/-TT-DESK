# TT Desk Gaming — Known Limitations

Last updated: 2026-12-15 (A6a). Limits of the platforms and technologies found during the audit and research, plus limits of the features built so far.

## Gaming Center today (T01)

- Only Android games on the connected device are in the library. Other platforms are planned.
- Games are recognised by package and app name. Some non-games can appear and some games can be missed; built-in system apps are left out.
- "Supported" for an Android game means it is installed on the device and runs there natively. Whether a particular game shows correctly inside a TT Desk window still depends on the game and the phone maker (some apps block secondary displays or screen capture).
- With no device connected, TT Desk's connect screen covers the desktop, so the Gaming Center is used after connecting.

## Consoles on the Android phone (A1)

- TT Desk checks requirements that each emulator's makers publish. Passing them does not mean a game will run; failing one means the makers do not support that phone.
- Values a phone does not report (some TV boxes, older Android) are shown as unknown.
- Most Android console emulators were built for Snapdragon/Adreno first. MediaTek/Mali phones (such as the Xiaomi 15T) are improving in 2026 but some emulators (for example XenDroid) list Adreno only.
- PS3 and Xbox 360 emulation on Android is experimental: few games, high heat and battery use, flagship phones recommended.
- Playing through TT Desk adds video encoding on the phone (to send the picture to the computer); a USB cable is better than Wi-Fi.

## PS2 games (A2)

- **Direct start has not been tested on a real phone yet.** Launchers such as ES-DE hand games to ARMSX2/NetherSX2 through Android's storage-access links; TT Desk, working over adb, passes the file's path instead. Depending on the emulator version and its storage permission it may refuse or fail to open the file. TT Desk then opens the emulator in the window so you can pick the game yourself.
- Only uncompressed disc images are identified from the disc. Compressed images are listed by folder name only and have no disc ID.
- Each search checks at most 150 disc files and 20 BIOS candidates, up to 5 folders deep.
- TT Desk reports a BIOS it finds but cannot set the emulator's BIOS folder; that is done in the emulator. Files inside other apps' private folders may not be visible over adb on some phones.
- Sending games from the computer uses the existing drop-to-window copy (to the phone's Download folder) without a progress bar or checksum; verified copying comes with the external-drive library (A6).
- One emulator window at a time: starting another game in the same emulator closes the previous game window.
- "Supported" for a PS2 game only ever comes from your own "It works" on that phone.

## Drives on the computer (A6a)

- Searched 5 folders deep and at most 50,000 entries per drive; very large drives may be cut short (TT Desk says so).
- On Windows, every drive letter except the system drive is listed, including internal second disks.
- A drive is recognised again by its name and size.
- Drives that the computer cannot read (for example some Mac or Linux file systems on Windows) do not appear or show no games.

## Copying games to the phone (A6b)

- **Not yet tested with a real phone and drive** — tested with a fake phone (a temporary folder answering the same shell commands) and simulated copies in the window.
- The check needs `sha256sum` on the phone (part of Android's toybox since Android 6). Without it the copy is kept and shown as "copied, not checked".
- One copy at a time. Checking a large PS3 folder reads every file again on both sides, which takes extra minutes.
- Speed depends on the USB cable and port; Wi-Fi connections are much slower for multi-gigabyte games.
- Games go to `/sdcard/Games/<console>`. Emulators do not look there by themselves; add the folder in the emulator if the game is not listed.
- Folders containing symbolic links: links are not copied from the computer side, so the check fails if `adb push` copies them.
- If TT Desk closes during a copy, the `.ttpart` stays on the phone; the next copy of that game stops until it is removed. The phone's file manager can delete it (TT Desk only removes it from the copy card).
- A game whose name already exists on the phone is never overwritten; rename or remove the one on the phone first.

## PS3 games (A5)

- Starting a game directly is untested on a real phone. Game folders are passed as plain paths (as ES-DE does), which TT Desk can do; aPS3e receives ISOs as a `file://` link.
- ARMSX3's Google Play build is assumed to use the same start screen as its GitHub build; if not, the emulator opens without the game.
- PSN packages (.pkg) and games installed inside an emulator are not listed. Some emulators need decrypted dumps or key files; TT Desk does not check this.
- The PS3 system software must be installed inside each emulator; TT Desk only reports whether the file is on the phone.
- PS3 emulation on Android is experimental and needs a powerful phone (see the emulators' minimums on the PlayStation page).

## Xbox and Xbox 360 games (A4)

- Starting a game directly is untested on a real phone. aX360e receives the game as a `file://` link in its `game_uri` extra; if it or another emulator refuses, it opens without the game and you pick it there.
- Only ISO/XISO images and extracted Xbox 360 folders with default.xex are found. Games on Demand / Xbox Live Arcade packages, .zar archives, compressed images and extracted original Xbox folders are not.
- Xbox 360 titles show their title ID; the game's name is read only from original Xbox discs.
- Xbox 360 emulation on Android is experimental: many games will not start or will run slowly.

## Controllers on the computer (A3a)

- TT Desk sees controllers through the browser engine's Gamepad API: a controller appears only after one of its buttons is pressed, and input is read only while TT Desk's window is visible.
- Which controllers work, and in what button order, depends on the computer's system and drivers. Controllers the system does not map to the standard layout are shown by number, and their maker may be unknown.
- Connection type (USB or Bluetooth), battery level and the DualSense touch surface and motion sensors are not available through this API.
- Vibration tests only appear when the controller reports vibration; some controllers vibrate only with their maker's driver.

## Controllers on the phone (A3b)

- Not yet tested with a real phone and controller.
- Needs the device to let the shell user open `/dev/uhid` (scrcpy notes that UHID may not work on old Android versions). TT Desk checks this first; some devices may still refuse when the controller is created, which ends that window's session once.
- On Android 15 and newer the virtual controller is tied to the window's display (scrcpy's input-port association). On older Android it may act on whichever app has focus.
- The phone sees an Xbox 360-type controller whatever the real controller is (PlayStation button labels are not passed on), and it cannot send vibration back to the controller.
- Only standard-layout controllers, up to 8, one window at a time.

## Games and platforms

- **PlayStation 4/5 and Xbox One/Series games do not run natively on Android.** They can only be played through Sony's PS Remote Play app or Microsoft's remote play page (your own console at home), or Xbox Cloud Gaming (subscription, supported regions). TT Desk only opens these (T11); signing in, pairing and subscriptions happen in Sony's and Microsoft's apps and pages.
- **A black window for PS Remote Play is possible.** Android lets an app protect its picture from capture; if PS Remote Play does that, TT Desk (and TT Live Studio) cannot show or stream it. Untested on a real phone.
- **Controllers in PS Remote Play**: Sony supports its own DualSense / DUALSHOCK 4 controllers there. TT Desk sends a virtual Xbox 360 controller, which PS Remote Play may not accept; pair your PlayStation controller with the phone, or use the on-screen buttons.
- **Xbox pages need Android 12+** (Microsoft's minimum, Chrome or Edge). Older phones and TV boxes get a warning; on devices without separate windows the page opens on the main screen and cannot be streamed from TT Live Studio.
- **PS5 has no emulator.** PS4 emulation (shadPS4) is experimental on PC only. PS3 (RPCS3) and Xbox 360 (Xenia) emulation is partial; Android versions of these are experimental.
- **Windows games on Android** depend on a third-party compatibility app (Winlator or a fork) and on the phone's GPU and drivers. Many games will not start or will run slowly. Games protected by DRM or anti-cheat generally cannot be used this way.
- A **Windows game folder is not an Android or macOS game**. Copying it to the phone does not make it run there.
- Emulators need **BIOS or firmware files that you dump from hardware you own**. TT Desk will never provide them.
- Some retro cores are under **non-commercial licences** and cannot be part of anything sold.

## Streaming

- **macOS 12 (Monterey) cannot capture system or game audio** for live streaming; screen and microphone only. macOS 13+ is needed for system audio.
- **Sunshine on macOS has no virtual gamepad**, so PC-to-phone controller input from a Mac host is limited.
- Signing in to YouTube, Twitch or Kick from TT Desk needs developer apps registered with each platform. Until then, streaming uses a pasted server URL and stream key.
- Streaming to several platforms at once multiplies upload bandwidth and will not be offered until tested.
- PC-to-phone streaming quality depends on the PC's GPU encoder and the Wi-Fi network; it is not guaranteed on older laptops.

## App platform

- TT Desk's Electron 43 is the last Electron line that runs on macOS 12, and it reaches end of life in January 2027. Newer Electron versions need macOS 13+.
- Apps in windows need Android 10+, device audio needs Android 11+, phone camera capture needs Android 12+. Gamepad forwarding needs UHID support on the device (missing on some older Android versions).
- Temperatures, GPU usage and FPS are only shown when the operating system or device exposes them.
- Mac builds are not signed with an Apple Developer certificate, so secure storage (Keychain) may ask for permission again after updates.
- Settings (T07a): only the settings with a control in TT Desk can be changed from its window. Program paths are changed only through Settings → Components → Choose. Editing `settings.json` by hand still works (TT Desk trusts its own file).
- Stream keys (T07b) are saved only where the system has real secure storage. On Linux without a running keyring (GNOME Keyring or KWallet) TT Desk refuses to save them. Saved keys are not used until going live arrives (T08).
- Stream keys are tied to this computer and this user account: they cannot be moved to another computer (add them again there), and if the system's key store is reset they can no longer be read (TT Desk says so; delete them and add them again).
- A saved key cannot be shown again, even to you; replace it if you are unsure which one is saved.

## Performance Center (T06)

- Shows only what the phone reports over adb. Sensor names and how many there are depend on the manufacturer; some phones hide processor counters or frequency files from adb (then "not readable"); phones without Android's thermal service (Android 9 and older) show no thermal status.
- Graphics load is read only on Adreno (Snapdragon) phones, where its format is known; MediaTek (Mali) phones like the Xiaomi 15T show "not readable".
- Frames per second is what TT Desk receives from the phone, at most your Max FPS setting; a still picture sends fewer frames, so it is not the game's own frame rate.
- Readings are taken every 2 seconds only while the page is open (adb work on the phone is tiny but not zero).
- Not yet checked on a real phone.

## Going live (T08a)

- **Not yet tested with a real platform or a real phone**: tested with a local RTMP server, a fake phone and real H.264. RTMPS publishing was not tried here (only the secure connection check).
- **Sound** (T08b): needs Android 11+; on Android 10 or older, or if the phone refuses the capture, the stream carries a silent track (the check says so). The sound is everything the phone plays (notifications too), not only the game. While the stream captures it, Android may stop playing it on the phone itself unless "Keep playing audio on the device too" (Android 13+) is on in Settings — turn on the phone sound on this computer to hear the game. Whether a phone allows two sound captures at once is unknown; TT Desk shares one capture to avoid it. Not yet tried with a real phone.
- Needs **your own ffmpeg** with RTMP/RTMPS, FLV and AAC (normal full builds have them). TT Desk does not download it.
- Only **game windows opened after this update** can go live (they ask for 2-second keyframes). Close and reopen older windows. The phone screen mirror and non-game apps cannot go live yet.
- Whether a phone honours the 2-second keyframe request depends on its video encoder; if a platform warns about keyframes, tell us the phone model.
- The bit rate is the window's video bit rate (Settings → Video, default 8 Mbps) and the phone decides constant or variable bit rate; lower it if your upload is slow or the platform limits it.
- The server check only opens a connection: a wrong stream key shows up after Go LIVE as "the server rejected the stream".
- **Reconnecting** (T08c): about 45 seconds of automatic attempts after a drop. Whether viewers see one continuous broadcast or a new one depends on the platform and its settings. A stream that was never live, or that the server rejects (wrong key), is not retried. Not tested with real platforms.
- One destination at a time; no multi-platform streaming.
- While streaming, the stream key is on ffmpeg's command line, where other programs running under your account could read it. It never appears in TT Desk's screens, logs or settings.
- While live, the window's picture size is locked; making the window bigger scales the picture instead of adding pixels.

## Routing (T16a)

- The route decides from what TT Desk knows: installed apps, the emulator chosen for the console, and your own "It works / It doesn't work". It cannot know whether a game will actually run before you try it, so **Play** appears only after you confirm it (Android games installed on the device are Play from the start).
- One emulator per console is used for all its games (the one chosen on the console page); choosing one per game is planned (T16b).

## Overlay (T09a)

- With an overlay the computer re-encodes the picture: some quality is lost compared with passing the phone's picture through, and it costs processor or graphics time. x264 (used when no hardware encoder works) can be too heavy for small computers at 1080p; TT Desk then turns the overlay off by itself.
- Turning the overlay off during a stream restarts the connection: viewers see a short interruption.
- The overlay is fixed for the stream (stop and go live again to change it). Text only for now; a picture/logo comes in T09b.
- Hardware encoders were not tested here (no Mac/GPU in the test environment); TT Desk tests each one on your computer before using it.
