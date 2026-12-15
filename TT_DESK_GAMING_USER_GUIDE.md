# TT Desk Gaming — User Guide

This guide only describes features that exist. It grows with each finished task.

## Gaming Center

Open it with the **gamepad button** next to the apps button in the taskbar, or the **Gaming Center** tile in the app drawer. Connect your Android device first.

- **Gaming Home** — your connected device, how many games are in your library, the games you are playing now (click **Show** to bring a game window forward), and the seven ways a game can run. Only "Android native" is available today.
- **Game Library** — the games installed on your connected Android device, and PS2 game files found on it (see below). Search by name, filter by platform, and click a game to see:
  - **How it runs** and **Runs on**: Android games run on your device, not on the computer.
  - **Picture encoded by**: your device compresses the picture; TT Desk only shows it.
  - **Compatibility**: why the game is marked Supported.
  - **Shown in**: its own window (Android 10+) or Phone Screen (older devices and many TV boxes).
  - Saved keyboard controls, and controller support (coming later).
  Click **Play** (or double-click the game) to open it. **Refresh** reads the app list from the device again.
- **Android Gaming** — the device's details (maker, model, Android version, CPU architecture, screen, what it supports) and its games with Play buttons. **Open Phone Screen** shows the whole device screen.
- **Settings** — turn the on-screen game control hints on or off, and jump to TT Desk's window or video settings.

Games are found by their name and package, so a few non-games may appear and some games may be missing. Built-in system apps (such as game launchers) are not listed. Any app can still be opened from the app drawer.

### PlayStation and Xbox (games run on your Android phone)

Console games run **on your phone** inside an emulator app; TT Desk shows the game in a window and sends your keyboard, mouse and controls.

1. Connect your phone and open **PlayStation** or **Xbox** in the Gaming Center. TT Desk checks the phone (chip, graphics, Vulkan, memory, 64-bit, Android version).
2. For each console you see the emulators that exist for Android, whether each is installed, and a ✓ / ✗ / ? for every requirement its makers publish (? means your phone does not report that value).
3. **Open** starts an installed emulator in a TT Desk window. **Google Play** opens the emulator's store page on your phone; **Official page** opens the project's page in your browser. Emulators your phone is below are not offered.
4. **Check again** re-reads the phone, for example after installing an emulator.

Meeting an emulator's minimum does not guarantee a game runs. You need games from your own discs, and for PS2 a BIOS from your own console, for PS3 the official system software file. TT Desk does not provide games, BIOS or firmware. PS4/PS5 and Xbox One/Series games cannot run on Android; use the official PS Remote Play or Xbox apps.

### PS2 games on your phone

1. Put your own PS2 game files on the phone: drop them onto any TT Desk window (they are copied to the phone's **Download** folder), or copy them yourself to the phone or its SD card. Discs in ISO, BIN, IMG, MDF or NRG format are recognised from the disc itself. Compressed files (CHD, CSO…) are recognised when they are in a folder named **PS2** (or AetherSX2, NetherSX2, ARMSX2).
2. Install ARMSX2 or NetherSX2 on the phone (the PlayStation page shows how) and complete the emulator's own first setup, including choosing the folder that holds your BIOS.
3. Open **PlayStation** in the Gaming Center. The PS2 card shows the games found on the phone with their disc ID, and whether a PS2 BIOS file is on the phone. **Find games again** searches again after you add files. If both emulators are installed, choose which one starts your games.
4. Click **Try** next to a game. TT Desk opens a new window and starts the game in the emulator there. If the emulator does not accept the game from TT Desk, the emulator opens in the window instead: pick the game in its own list.
5. After playing, open the game in the **Game Library** and click **It works** or **It doesn't work**. A game you marked as working gets a **Play** button; **Clear** removes your result.

The game runs on the phone; the phone also encodes the picture that TT Desk shows. Keyboard controls (Ctrl/⌘ + Shift + G) work on top of the emulator's on-screen buttons. Controllers come in a later update.

The **Android Gaming** page also shows the phone's gaming capabilities.

### PS3 games on your phone

1. Put your own PS3 games on the phone or SD card: a disc image (ISO) or a game folder (the folder that contains PS3_GAME, or a hard-disk game folder with PARAM.SFO).
2. Install ARMSX3 or aPS3e from the PlayStation page, and install the official PS3 system software inside the emulator. TT Desk shows whether a PS3UPDAT.PUP file is on the phone and its version; if not, **Official PS3 system software page** opens PlayStation's download page. TT Desk never provides it.
3. Open **PlayStation** in the Gaming Center: the PS3 card lists your games with their names and title IDs. Click **Try**, then mark the result in the Game Library.

### Xbox and Xbox 360 games on your phone

1. Put your own Xbox or Xbox 360 game images (ISO or XISO, from discs you own) on the phone or its SD card, for example by dropping them onto a TT Desk window. Extracted Xbox 360 games (a folder with **default.xex**) are found too.
2. Install an emulator from the Xbox page: aX360e or XenDroid for Xbox 360, hakuX or X1 BOX for original Xbox (X1 BOX also needs system files from your own Xbox).
3. Open **Xbox** in the Gaming Center. Each console's card lists the games found, with the title ID and, for Xbox games, the name stored on the disc. **Find games again** searches again.
4. Click **Try**; after playing, mark the game **It works** or **It doesn't work** in the Game Library, as for PS2.

### Storage Manager (your phone and your drives)

1. Plug a USB drive, SSD or memory card into the computer and open **Storage Manager** in the Gaming Center. The drive appears within a few seconds with its free space; the phone's storage is shown at the top.
2. Click **Find games**. TT Desk lists the PS2, PS3, Xbox and Xbox 360 games on the drive (and any PS2 BIOS or PS3 system software files) with the same checks it uses on the phone.
3. When you unplug the drive, it stays in the list as "Not connected" with what was on it. **Forget** removes it from the list.

TT Desk only reads the drive.

**Copying a game to the phone**

1. Connect the phone and find the games on the drive (above). Each game has **Copy to phone**.
2. Click it. TT Desk checks that the phone has enough free space, then copies the game (a PS3 game folder is copied whole). You see the progress, the speed and the time left. **Cancel** stops it.
3. After the copy TT Desk checks it: a SHA-256 fingerprint of every file on the phone is compared with the file on the drive. Only when they are identical does the game get its real name on the phone (until then it is called `<name>.ttpart`, so the emulator never sees a half-copied game).
4. The game goes to `/sdcard/Games/PS2`, `/sdcard/Games/PS3`, `/sdcard/Games/Xbox` or `/sdcard/Games/Xbox360`. **Show in the Game Library** lists it. If the emulator does not show the game, add that folder in the emulator's own settings.

If the drive is unplugged, the phone fills up or the files differ, TT Desk tells you and asks whether to remove the unfinished copy from the phone (it names the exact file). **Keep it** leaves it. TT Desk never replaces a game already on the phone with the same name, and never writes anything to the drive. One copy runs at a time.

### Controller Center (controllers on your computer)

1. Connect a controller to the computer by USB, or pair it in the computer's Bluetooth settings.
2. Open **Controller Center** in the Gaming Center and **press any button** on the controller. Controllers only appear after a button press; each connected controller gets a tab.
3. You see the controller's maker, USB ID, layout and whether it can vibrate, and a live picture: buttons light up, triggers fill, sticks move.
4. **Button test**: press every button, pull both triggers fully and push both sticks all the way up, down, left and right. TT Desk shows what is still missing and says when everything responded. **Reset test** starts again.
5. **Test vibration** (and **Test trigger vibration** on controllers that have it) makes the controller vibrate briefly.
6. If TT Desk says a stick **moves while untouched**, that stick may be drifting: recalibrate or clean it.

### Playing with your controller on the phone

1. Connect the controller to the computer and press a button on it.
2. Open a game in a TT Desk window. A **controller button** appears in the window's title bar.
3. Click it. TT Desk checks once that your device allows virtual controllers, then the game sees a real game controller (an Xbox 360-type controller). If the game does not react, click inside its window once.
4. Click the button again, or **Stop sending** in the Controller Center, to stop. Opening the controller in another window moves it there.

The Controller Center's "Use with your Android device" box shows whether your device supports this, which window has the controllers, and a **Check again** button. Only controllers with the standard layout can be sent, and the phone cannot make the controller vibrate.

Sections marked with a small dot (PC Gaming, Steam, Retro Gaming, TT Live Studio, Storage Manager, Performance Center) are **not available yet**. They describe what is planned and have no buttons.

## Playing Android games with keyboard and mouse

1. Connect your Android phone, tablet or TV box (USB or Wi-Fi) and click **Open**.
2. Open a game from the app drawer. Games open in a landscape window with a **Keyboard** button.
3. Press **Ctrl/⌘ + Shift + G** to edit controls. Choose a ready-made layout (Shooter, MOBA, Racing, Runner) and drag each key onto the game's button. Add taps (with Turbo), a WASD joystick, mouse aim (the **`** key locks the mouse), swipes or macros. Click **Save**.
4. Press **Ctrl/⌘ + G** to switch the controls on or off. Profiles are saved per game and switch on automatically next time.
5. Turn on **device audio** (Android 11+) from the taskbar to hear the game on your computer.

The game runs on the Android device; the device encodes the video and TT Desk shows it.

## PS5, PS4, Xbox Series and Xbox One

These consoles **cannot run on Android** — no emulator exists, and TT Desk never pretends otherwise. Their makers stream them to your phone instead, and TT Desk opens those official ways in its windows. Open **Gaming Center → PlayStation** or **Xbox** and scroll to the PS4/PS5 or Xbox One/Series card.

**PlayStation 4 / PlayStation 5 — PS Remote Play** (Console Remote Play: the game runs on your own console at home):
1. If PS Remote Play is not on the phone, press **Google Play (on the device)** and install it there.
2. Press **Check again**, then **Open in a window**. Sign in and pair your console inside PS Remote Play. Your console must be on or in rest mode and signed in to the same account; Sony recommends at least 15 Mbps.
3. Controllers: pair your DualSense or DUALSHOCK 4 with the phone. TT Desk's controller sending (a virtual Xbox 360 controller) may not work in PS Remote Play.

**Xbox One / Series X|S** (Microsoft now does this in the phone's web browser, not in the Xbox app):
- **Xbox Cloud Gaming → Open on the phone**: xbox.com/play, games run on Microsoft's servers. Needs Game Pass Essential, Premium or Ultimate (a few free-to-play games need only a Microsoft account); Microsoft recommends 20 Mbps.
- **Xbox remote play → Open on the phone**: xbox.com/remoteplay, games installed on your own Xbox. Turn on remote features on the console.
- Microsoft supports these pages on Android 12 or later in Chrome or Edge; TT Desk warns on older devices.

The windows opened here are game windows: they can be chosen in **TT Live Studio**. If a window stays black, that app protects its picture from capture and it cannot be shown or streamed — the app's choice, not something TT Desk can change. The **PlayStation App** and the **Xbox app** are listed as companion apps (friends, store); playing happens in the options above.

## What the buttons mean

Every game in the Gaming Center gets the same button on every page:
- **Show window** — the game is already running; its window comes to the front.
- **Play** — a verified way to start it: an Android game installed on your device, or a console game you marked **It works**.
- **Try** — TT Desk can really start it, but nobody has confirmed it works (or you marked **It doesn't work**). After playing, tell TT Desk with **It works** / **It doesn't work**.
- **No button** — the panel says why: the device is not connected, the game is on another device, no emulator TT Desk can start it in is installed (with a button to the console page), the installed emulator cannot take a game folder, or TT Desk cannot run games this way yet.

## Text overlay on a live stream

In **Gaming Center → TT Live Studio**, under the game window:
1. Tick **Text overlay on the stream** and type your text (up to 60 characters, any language).
2. Choose the **Position** and **Size**. The **Preview** shows the overlay on the window's current picture, as viewers will see it.
3. Press **Check**. The **Overlay** line says which encoder your computer will use and at which bit rate, or that the stream will go out without the overlay, and why.
4. Go LIVE as usual. While live, the **Overlay** line says whether it is on.

Good to know:
- With the overlay on, your computer re-encodes the picture. On a Mac it uses Apple's hardware encoder when that works, which is light; otherwise x264, which needs a strong processor.
- If the computer cannot keep up, TT Desk turns the overlay off by itself and the stream goes on with the phone's own picture. Viewers see a short reconnection.
- To change the text during a stream, stop and go live again.

## Coming next

Your logo or a picture on the stream (T09b). See `TT_DESK_GAMING_PROGRESS.md` for the order.

## Fair play

Online games have their own rules about key-mapping tools. Check them before using mapped controls in competitive matches.

## Settings and safety

TT Desk's own screens can only change the settings they show, within the values they offer (for example the video bit rate is kept between 1 and 50 Mbps; type 200 and TT Desk saves and shows 50). The programs TT Desk runs (adb, scrcpy) are chosen only in **Settings → Components → Choose**, and a custom wallpaper only with **Settings → General → Custom image**. This keeps anything shown inside TT Desk from changing which programs it runs.

## TT Live Studio: your stream keys

1. Open **Gaming Center → TT Live Studio** and click **Add a stream key**.
2. Choose the platform, give it a name if you like, and paste the **server URL** and the **stream key** from your platform's streaming page (YouTube Studio, Twitch Creator Dashboard, Kick dashboard, Facebook Live Producer). The server must start with `rtmp://` or `rtmps://`.
3. Click **Save encrypted**. The key is encrypted by your computer's own key store (Keychain on Mac, Windows' protected storage, the keyring on Linux). From then on TT Desk only shows the name, the platform, the server name and the date — never the key, and it never writes it to logs or settings.
4. **Replace** changes the name, the server or the key; leave the server or the key empty to keep the saved one. **Delete** asks first.

If TT Desk says it cannot save keys securely (Linux without a keyring), start GNOME Keyring or KWallet and restart TT Desk. Treat your stream key like a password: anyone who has it can stream to your channel.

## TT Live Studio: going live

1. Install **ffmpeg** on your computer if you don't have it (free; the download page at ffmpeg.org links to builds for each system, and on a Mac with Homebrew `brew install ffmpeg` works). TT Desk finds it, or use **Choose ffmpeg…**.
2. Save a stream key (above), then open your game in a window (Game Library → Play). Game windows are ready for streaming.
3. In **TT Live Studio → Go live**, choose the destination and the game window and press **Check**. Every line must get a ✓: the key, the window, ffmpeg, and the server answering.
4. Press **Go LIVE** and confirm. The game window gets a red LIVE badge; the card shows the time, bit rate, frames sent and dropped frames.
5. Press **Stop** to end. Closing the game window also ends the stream.

If your internet drops for a moment, the card shows **RECONNECTING** and TT Desk connects again by itself for about 45 seconds; keep playing. If it cannot, it tells you why and you can press Check and Go LIVE again.

The stream carries the phone's sound (Android 11+) in sync with the picture; the live card shows a level meter. Everything the phone plays goes into the stream, so silence notifications first. If the sound stops on the phone while you stream, turn on "Keep playing audio on the device too" in Settings (Android 13+) or the phone sound on this computer. Start with a private or unlisted stream to check how it looks. Don't resize the game window while live — the picture keeps its size.

## Performance Center

Open **Gaming Center → Performance Center** while you play or stream. Every 2 seconds TT Desk shows what your phone reports:

- **Heat** — Android's own thermal status ("None" means the phone is not slowing down; "Severe" or worse means games and streams will stutter) and the phone's temperature sensors.
- **Battery** — level, charging, temperature. Above 40 °C it is warm, above 45 °C hot: if you can, stop charging while you play.
- **Processor** — how busy it is, each core's speed, and whether the phone is holding cores below their top speed.
- **Memory**, **Graphics** (Snapdragon phones), and the **frames per second** TT Desk receives for each game window.

Warnings appear at the top. If something shows "not readable", your phone does not share it with computers.
