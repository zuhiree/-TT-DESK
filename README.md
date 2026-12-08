# TT Desk — your Android as a desktop

<img src="build/icon.png" width="96" align="right" alt="">

TT Desk turns an Android phone, tablet or TV box into a desktop on your Mac or Windows PC: a launcher with all your apps, every app in its own resizable window, notifications, media controls, device audio on the computer and keyboard/mouse game controls. It runs locally over USB or Wi-Fi: no account, no cloud, nothing to install on the phone.

*Made by Top Tutorials. [العربية](README.ar.md)*

## Download

| Computer | Download |
|---|---|
| Windows 10/11 | [**TT-Desk-Setup.exe**](https://github.com/zuhiree/-TT-DESK/releases/latest/download/TT-Desk-Setup.exe) · [portable](https://github.com/zuhiree/-TT-DESK/releases/latest/download/TT-Desk-Portable.exe) |
| Mac with Apple chip (M1–M4) | [**TT-Desk-Mac-arm64.dmg**](https://github.com/zuhiree/-TT-DESK/releases/latest/download/TT-Desk-Mac-arm64.dmg) |
| Mac with Intel | [**TT-Desk-Mac-x64.dmg**](https://github.com/zuhiree/-TT-DESK/releases/latest/download/TT-Desk-Mac-x64.dmg) |

All versions: [Releases](https://github.com/zuhiree/-TT-DESK/releases). Works with **Android** phones, tablets and TV boxes (iPhone and iPad are not supported).

**First launch on Mac:** if macOS says the app can't be verified, open **System Settings → Privacy & Security** and click **Open Anyway**. **Windows:** if SmartScreen appears, click **More info → Run anyway**.

## Support TT Desk ☕

TT Desk is free, with no ads. If it saves you time, you can [**buy me a coffee on PayPal**](https://www.paypal.com/paypalme/Topkodi). The coffee button is also in the app: in the taskbar, on the connect screen and in **Settings → About**.

## Features

- **Desktop**: wallpapers, search bar (apps + web), clock and now-playing widgets, desktop shortcuts, taskbar with pinned and running apps, battery, clock. Drag icons and widgets anywhere. Drag apps out of the app drawer onto the desktop, or onto the taskbar to pin them. Right-click the desktop to arrange icons or reset the widgets.
- **Apps in windows** (Android 10+): each app runs on its own virtual display inside a TT Desk window. Drag, resize (the Android display follows the window size), minimize, maximize and full screen.
- **Phone Screen**: mirror and control the whole device screen. Works on every Android version, including older TV boxes.
- **Keyboard and mouse**: typing (including Arabic and emoji through the clipboard), shortcuts (Ctrl/⌘+C/V/X/A), copy-paste in both directions. Right-click = Back, middle-click = Home, and the scroll wheel scrolls.
- **Notifications** panel and **media controls** (play/pause/next/previous) for the app that's playing.
- **Device audio on the computer** (Android 11+).
- **Game controls**: tap spots (with turbo), WASD joystick, mouse aim with pointer lock, swipes and macros. Ready-made layouts for shooters, MOBA, racing and runner games (the right one is suggested for the game). Games open in landscape windows with a **Keyboard** button, and saved controls switch on automatically.
- **Files**: drop files on a window to send them to the device's Download folder. APK files are installed.
- **Wi-Fi**: switch a USB device to Wi-Fi with one click, or pair with a code (Android 11+).
- **Skin Store**: change the whole look in one click: Windows-style, macOS-style, gaming, minimal and futuristic skins, plus wallpaper packs. Every skin is checked before it is installed, your previous look is saved before every change, and you can make and publish your own skins ([SKINS.md](SKINS.md)).
- **Your desktop, your way**: right-click the taskbar to move or hide any item and put the taskbar at the bottom, top, left or right. Drag a widget's corner to resize it. Pin apps to the top of the app list and drag them into any order.
- **Battery & clock panels**: click the battery to switch the phone between *Battery saver*, *Balanced* and *Gaming* (screen stays on, and Android 12+ games get Android's performance mode), and set when the phone screen turns off. Click the clock for 12/24-hour, seconds, date and an analog or digital desktop clock.
- English and Arabic interface (RTL).

## Skins

Open the **Skin Store** from the app drawer (the *Skin Store* button next to the search field), from the desktop right-click menu, or in **Settings → General → Skins**. Pick a skin, press **Install**, then **Apply**. **Installed → Restore previous look** undoes the last change, and **TT Desk default** goes back to the original look. A skin changes much more than colors: every app icon (Windows tiles, Mac plates, neon, one-colour or glass, with drawn icons for the system apps), the taskbar (a Mac-style top bar and dock, or on another side), the app list (a Start menu or full screen) and the window buttons. Skins can't contain programs. To make your own skin or add one to the official catalog, see **[SKINS.md](SKINS.md)**.

## Requirements

| | |
|---|---|
| Computer | macOS 12 Monterey or newer (Intel or Apple Silicon), Windows 10/11 64-bit, or Linux x64 |
| Android | 5.0+ for Phone Screen · **10+ for apps in windows** · 11+ for audio |
| Device setting | Developer options → **USB debugging** on (Xiaomi: also **USB debugging (Security settings)**) |

TT Desk uses two free components and downloads them for you when needed: **adb** (Android platform-tools from Google) and the **scrcpy server v5.0.1** (Apache 2.0, by Genymobile). The scrcpy app itself is optional. It's only used by "Open in a separate scrcpy window".

## Make the Mac app with one double-click (from this folder)

Install **Node.js** from https://nodejs.org once, then double-click **`Make TT Desk App.command`** in this folder. It builds TT Desk and puts it in **Applications**, so you can open it like any app. To run it straight from the folder instead, double-click **`Start TT Desk.command`**. If macOS refuses to open the file the first time, right-click it → **Open**.

## Run it from source

1. Install **Node.js 22 LTS** from https://nodejs.org.
2. In a terminal, inside this folder:

```bash
npm install        # installs Electron
npm run setup      # downloads adb + scrcpy-server into resources/tools
npm start          # launches TT Desk
```

If you already have adb (for example in `~/Downloads/platform-tools`), TT Desk finds it automatically. You can also pick it in **Settings → Components**.

## Build the installers

```bash
npm run dist:mac        # .dmg + .zip (Intel + Apple Silicon)
npm run dist:mac-intel  # Intel only
npm run dist:win        # Windows installer + portable .exe
```

Or push the project to GitHub and run the **Build TT Desk** workflow (Actions tab). It builds the Mac and Windows versions on GitHub's machines and attaches them as downloadable artifacts.

The builds aren't signed with an Apple Developer certificate. On a Mac, open the app the first time with **right-click → Open**. On Windows, SmartScreen may ask you to confirm with **More info → Run anyway**.

## Connect the device

1. On the device: **Settings → About phone → tap “Build number” 7 times**.
2. **Developer options → USB debugging** on (Xiaomi: also *USB debugging (Security settings)*, then reboot).
3. Plug in the cable and accept **Allow USB debugging?** on the device.
4. In TT Desk click **Open** next to your device.

**Wi-Fi:** use **Switch to Wi-Fi** in the device menu (bottom-left of the taskbar) while connected by USB. Or, on Android 11+, go to **Wireless debugging → Pair device with pairing code** and enter the address and code on the connect screen. TV boxes with network ADB can be reached with **Connect by IP** (`192.168.x.x:5555`).

## Game controls

1. Open the game in a window (or in Phone Screen) and press **Ctrl/⌘+Shift+G**, or click the pencil in the window's title bar.
2. Pick a ready-made **layout** (Shooter, MOBA, Racing, Runner), then drag each key onto the matching button in your game. You can also add controls one by one from the toolbar:
   - **Tap**: press the key (or mouse button) you want. Enable **Turbo** for rapid fire.
   - **Joystick**: place it over the game's stick (WASD by default) and drag the dot to set the radius.
   - **Mouse aim**: place it over the camera area. The **`** key locks or unlocks the mouse for aiming. While it's locked, left and right click can trigger tap controls bound to *LMB* / *RMB*.
   - **Swipe**: drag the start and end points.
   - **Macro**: click the steps in order, then **Done**.
3. Click **Save**. Use **Ctrl/⌘+G** to switch the controls on or off.

Profiles are saved per game. Online games have their own rules about input tools, so check them before you use key mapping in competitive matches.

## Shortcuts

| | |
|---|---|
| Ctrl/⌘ + Shift + A | App drawer |
| F11 or Ctrl/⌘ + Shift + F | Full screen |
| Ctrl/⌘ + G / + Shift + G | Game controls on/off / edit |
| Ctrl/⌘ + W | Close the focused window |
| Esc | Back |
| Right-click / middle-click | Back / Home |

## Troubleshooting

- **Device shows “unauthorized”**: unlock the device and accept the debugging prompt. Tap *Always allow*.
- **Mouse or keyboard does nothing**: Xiaomi / Redmi / POCO: enable *USB debugging (Security settings)*. OPPO / Realme / OnePlus: enable *Disable permission monitoring*. Then reconnect (or reboot) the phone. TT Desk detects this and shows the fix.
- **Phone not listed on Windows**: install the phone's USB driver (from the manufacturer, or the Google USB Driver) and reconnect.
- **An app opens on the phone instead of in a window**: some manufacturers limit apps on secondary displays. Try **Developer options → Force activities to be resizable** and **Enable freeform windows**, then reconnect.
- **A window stays black**: apps that protect their content (some video and banking apps) block screen capture. This is set by the app.
- **No sound**: device audio needs Android 11+, and on Android 11 the screen must be unlocked when audio starts.

## How it works

The interface is an Electron app. For every window, TT Desk starts a session of the open-source scrcpy server on the device through adb. The server creates a virtual display for the app, encodes it with the device's hardware encoder and sends it over the adb tunnel. TT Desk decodes the video (H.264/H.265) and audio (Opus) with the browser engine's WebCodecs and sends your keyboard, mouse and game-control touches back. Notifications, media and battery come from `dumpsys` over adb.

TT Desk is an independent project, not affiliated with Samsung DeX, Genymobile or Google. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## License

MIT © 2026 Top Tutorials.
