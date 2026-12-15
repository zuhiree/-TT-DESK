# TT Desk Gaming — Technical Audit of the Existing App

Audit date: 2026-12-15
Repository: `zuhiree/-TT-DESK`, branch `main`, commit `4f2891f` (2026-12-01)
App version in `package.json`: **1.3.0**

Everything below was read from the source code in this commit and checked by running the test suite and loading the interface. Nothing here is assumed from the README alone.

---

## 1. What TT Desk is today

TT Desk shows an Android phone, tablet or TV box as a desktop on a Mac, Windows or Linux computer: a launcher with the device's apps, each app in its own window on an Android virtual display, a full "Phone Screen" mirror, notifications, media controls, device audio on the computer, file/APK drop, Wi-Fi ADB, and keyboard/mouse game controls. It works locally over USB or Wi-Fi, with no account and no app installed on the phone.

It does **not** currently contain any PC gaming, Steam, console, emulator, streaming-to-platform, controller (gamepad), storage-management or hardware-monitoring feature.

## 2. Architecture (verified)

| Item | Finding |
|---|---|
| Framework | **Electron 43.8.13** (devDependency, pinned) |
| Language | Plain JavaScript. Main process: CommonJS. Renderer: native ES modules. No TypeScript, no UI framework, no bundler. |
| Packaging | **electron-builder 26.18.0** |
| Runtime npm dependency | `extract-zip` 2.0.1 only |
| Node | Node 22 in CI (`actions/setup-node`), README asks for Node 22 LTS |
| Process model | One `BrowserWindow`; everything inside it (desktop, taskbar, app windows) is drawn by the renderer as HTML. |
| Security settings | `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, strict CSP (`script-src 'self'`), navigation blocked, `window.open` only forwards `https://` links to the system browser. |
| IPC | `src/main/preload.js` exposes `window.dd` with an **allow-list** of invoke channels and event channels. All main-process handlers return `{ok, value|error}`. |
| Single instance | `app.requestSingleInstanceLock()`; a second launch focuses the first window. |
| Data migration | Copies settings, game profiles, tools and cache from the old `DroidDesk` user-data folder on first run. |
| Update check | Reads the latest GitHub release of `zuhiree/-TT-DESK` and shows a toast. It does not download or install anything. |

### 2.1 Main process (`src/main/`)

| File | Lines | Role |
|---|---|---|
| `main.js` | 421 | App lifecycle, window, menu, `ddicon://` protocol (app icons, wallpaper), all IPC handlers, session registry, update check. |
| `adb.js` | 190 | Wrapper around the `adb` binary (spawned with argument arrays, not a shell). Devices, `dumpsys` (battery, notifications, media), key events, force-stop, uninstall, install, push, `tcpip`, `connect`, `pair` (+ mDNS auto-connect). Package names validated with `safePkg()`. |
| `session.js` | 300 | **Own Node implementation of the scrcpy 5.0.1 server protocol.** Pushes `scrcpy-server` to `/data/local/tmp`, opens an `adb forward` tunnel, starts the server with `app_process`, reads video/audio packets and forwards them to the renderer. Modes: `app` / `blank` (new virtual display), `mirror`, `audio`. |
| `tools.js` | 207 | Finds or downloads adb (Google platform-tools) and `scrcpy-server` v5.0.1 (SHA-256 verified). Optional system `scrcpy` for "separate window" mode. |
| `apps.js` | 137 | App list (via the scrcpy server's `list_apps`, fallback to `cmd package query-activities` / `pm list packages`) and app icons fetched from Google Play pages, cached on disk. |
| `native.js` | 51 | Optional: opens an app or the mirror in the user's own `scrcpy` binary. |
| `config.js` | 82 | JSON stores: `settings.json` (defaults listed in code) and `game-profiles.json`, written atomically (temp file + rename). |
| `parsers.js` | 293 | Pure parsers for `adb devices`, device info, battery, notifications, media sessions, Wi-Fi IP, mDNS, Play Store icon, scrcpy version. Unit-tested. |
| `preload.js` | 39 | `contextBridge` API (`invoke`, `control`, `on`, `pathForFile`, `platform`). |

### 2.2 Renderer (`src/renderer/`)

| File | Role |
|---|---|
| `js/main.js` | Boot, demo mode (`?demo=1`), global shortcuts. |
| `js/controller.js` | Device polling, app launching, sessions, audio toggle, **game app detection** (`isGameApp()` regex on package/name). |
| `js/stream.js` | One live Android screen in a window: **WebCodecs** H.264/H.265 decode to canvas, mouse/keyboard/touch injection, clipboard sync, file drops, flex-display resize. |
| `js/audio.js` | Opus decode (WebCodecs `AudioDecoder`) + Web Audio playback. |
| `js/protocol.js` | scrcpy 5.0.1 control-message serialisers and device-message parser. **`UHID_CREATE/INPUT/DESTROY` message IDs are defined but not used anywhere yet.** Camera control IDs also present. |
| `js/game.js` | **Keyboard/mouse → touch game controls**: tap (with turbo), WASD joystick, mouse aim with pointer lock, swipe, macro; templates *shooter / moba / racing / runner*; on-screen editor; per-game profiles. |
| `js/windows.js` | Desktop window manager (drag, resize, minimise, maximise, full screen). |
| `js/ui/*.js` | Desktop, taskbar, app drawer, connect screen, settings window (tabs: General, Windows, Video, Device, Components, About), support/coffee button, toasts, wallpapers. |
| `js/i18n.js` | **English and Arabic (RTL)** strings. Any new UI must add both. |
| `js/mock.js` | Built-in demo device so the UI runs without a phone or outside Electron. |

### 2.3 Android connectivity (verified in code)

- USB and Wi-Fi ADB: `adb tcpip 5555` + `connect`, pairing code (Android 11+) with mDNS discovery, connect by IP for TV boxes.
- Screen/app video: device hardware encoder (scrcpy server) → adb tunnel → Node → IPC → WebCodecs in the renderer. Codec H.264 or H.265, bit rate and max FPS from settings.
- Audio: Opus from the device (Android 11+), optional `audio_dup`.
- Control: touch, keys, text, scroll, clipboard, `START_APP`, display power.
- Device info: manufacturer, model, Android version, SDK, ABI, screen size/density, TV/PC features, battery (`dumpsys battery`).
- File transfer: drop a file → `adb push` to `/sdcard/Download/` + media scan; APK → `adb install -r`.

### 2.4 Existing game-related functionality (must be preserved)

- Game detection of **Android** apps by package/name regex (`controller.js` `GAME_RE`, `game.js` `suggestTemplate`).
- Games open in landscape windows with a **Keyboard** button; saved controls switch on automatically.
- Key-mapping editor and per-game profiles (`game-profiles.json`).
- Shortcuts: Ctrl/⌘+G (controls on/off), Ctrl/⌘+Shift+G (editor), backquote locks the mouse for aiming.

There is **no physical controller (Gamepad API) support**, no PC game handling, no streaming output, and no performance metrics.

## 3. Build, release and tests

| Item | Finding |
|---|---|
| Scripts | `npm start`, `npm run setup` (downloads adb + scrcpy-server into `resources/tools`), `npm test`, `dist:mac`, `dist:mac-intel`, `dist:win`, `dist:linux`, `release:mac`, `release:win`. |
| Mac target | DMG, x64 + arm64, `minimumSystemVersion` 12.0, ad-hoc identity (`"-"`), no hardened runtime, not notarised. |
| Windows target | NSIS installer (choose directory) + portable EXE. |
| Linux target | AppImage. |
| CI | `.github/workflows/build.yml`: manual run or `v*` tag → creates the GitHub release → builds Mac (`macos-latest`) and Windows (`windows-latest`) → uploads to the release. **Tests run only on the Mac job** (`if: runner.os != 'Windows'`). |
| Tool download | `scripts/fetch-tools.mjs` retries transient GitHub errors (5 attempts, back-off). scrcpy-server checksum-verified; the platform-tools zip is not checksum-verified (HTTPS from dl.google.com only). |

### 3.1 Tests run during this audit

| Test | Result |
|---|---|
| `npm ci` (with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`, Linux, Node 22.23.5) | Installed OK |
| `npm test` (node:test — parsers, protocol, session against a fake device, main-process IPC with a stubbed Electron, support links) | **23 / 23 passed**, 0 failed |
| Renderer in demo mode (`index.html?demo=1`) in headless Chrome | Boots; connect screen, components panel and taskbar render. One HTTP 404 from the plain static test server (a resource it could not find; not investigated further, does not affect the UI); no JavaScript errors. |
| Real Electron launch with a real Android device | **Not run** — no display or Android device in this environment. Must be checked on your computer. |

## 4. Security review of the current code

Good practices already in place: sandboxed renderer, strict CSP, IPC allow-list, adb always spawned with argument arrays, package-name validation, URL validation for "open URL on device", HTTPS-only external links, pinned checksum for the server pushed to the device, atomic settings writes, update check that never auto-installs.

Points to address before adding gaming/streaming features (none is an active bug for current users):

1. **Fixed in T07a (2026-12-15).** ~~`settings:set` accepts any key from the renderer~~ — now only listed keys with checked values (`src/main/settings-policy.js`); program paths and the wallpaper file are main-process only; `profiles:set` is checked; the `ddicon://wallpaper` link serves only TT Desk's own copy (before, a changed `customWallpaper` setting would have let the window read any image-typed or other file). Original finding: `settings:set` accepted any key from the renderer, including `adbPath`, `serverPath`, `scrcpyPath`, which the main process later executes. Today the renderer only loads local code, so the risk is low, but any future web content (OAuth pages, artwork from the internet) makes this a path to code execution. Fix: whitelist the keys the renderer may change and set binary paths only through the file dialog handler.
2. **Done in T07b (2026-12-15) for stream keys**: `src/main/secrets.js` encrypts with `safeStorage` (async API), refuses Linux `basic_text`, keeps secrets out of `settings.json`, logs and IPC answers (no read-back channel). OAuth tokens (T18) will use the same store. Original finding: **No secret storage exists yet.** Stream keys and OAuth tokens must not go into `settings.json`. Use Electron `safeStorage` (Keychain / DPAPI). On macOS this behaves inconsistently for ad-hoc-signed apps (Keychain may re-prompt after every update) — see Research §9.
3. **Wi-Fi ADB** (`adb tcpip 5555`) leaves network ADB on until reboot. Devices still require the RSA authorisation prompt, but the UI should say so and offer "Switch back to USB".
4. Tests are skipped on Windows in CI. Windows-specific code (paths, `where`, Steam registry paths later) will need Windows CI tests.
5. The platform-tools download is trusted on HTTPS alone. Acceptable, but documented.

Added by TT Desk Gaming so far (A1–A2), with how each is kept safe:
- `device:caps` runs one fixed read-only shell command (no renderer input in the command).
- `games:scan` runs a fixed `find`/`stat` command and `dd` reads of the files it found; file paths are single-quoted and only read.
- `emu:launch` builds `am start` in the main process from validated parts only: an allow-listed emulator package (PS2, PS3, Xbox and Xbox 360 emulators), one of four known actions (VIEW, MAIN, aX360e's and aPS3e's own) or none, string extras with checked names, a path under `/sdcard/` or `/storage/` without `..` or control characters, and single-quoted arguments. Anything else is refused before adb runs.
- `device:uhid` runs one fixed command that opens and closes `/dev/uhid` (creates nothing). Controller messages go over the existing scrcpy control socket of the window the user chose.
- `drives:list` / `drives:scan` / `drives:forget` (A6a) only read: `drives:scan` accepts a drive id from the current list (not a free path), never follows symbolic links, and the remembered results are written only to `drive-games.json` in TT Desk's user-data folder.
- `transfer:start` / `transfer:cancel` / `transfer:cleanup` / `transfer:list` (A6b) write to the phone, so they are fenced: the source must be inside a drive from the current list (real path, no symbolic-link escape, file vs folder must match what was found); the destination is built in the main process as `/sdcard/Games/<PS2|PS3|Xbox|Xbox360>/<name>` (no `/`, `..` or control characters in the name); every device path in a shell command is single-quoted and `adb push` gets arguments as an array; nothing is ever overwritten (`[ -e ]` check, then copy to `.ttpart`, `mv` only after the SHA-256 check); `transfer:cleanup` removes only the job's own `.ttpart` under `/sdcard/Games` and only when the user confirms. Nothing is written to the drive. One copy at a time.
- `live:tool` / `live:check` / `live:start` / `live:stop` / `live:status` / `live:log` (T08a): the window passes only a window id and a key id; the key is decrypted in the main process and given to ffmpeg as an argument array (no shell); start requires a passing check for the same pair from the last 2 minutes and one stream at a time; ffmpeg's output is stored and shown only with the key and full URL replaced; the ffmpeg path is main-process only (file picker). Known exposure: while streaming, the key is on ffmpeg's command line, readable by other programs of the same user (documented; a later step could pass it another way).
- Reconnecting (T08c): the stream's address including the key stays in main-process memory only while the stream runs (to reconnect) and is cleared when it ends; it is never in a status, an event or a log line (checked by tests).
- `perf:read` (T06): one fixed read-only command (`dumpsys battery`, `dumpsys thermalservice`, `/proc/stat`, `/proc/meminfo`, CPU frequency files, one GPU file); the only input is the device serial (passed to adb as an argument); nothing is written on the phone.
- Stream sound (T08b): a sound capture opened for a stream is owned by the main process and stopped when the stream ends; a capture started by the window ("phone sound on this computer") is only shared, never stopped by the stream. The sound is everything the phone plays.
- `keys:status` / `keys:list` / `keys:save` / `keys:remove` (T07b): the window can write a stream key once and never read it back; answers carry only platform, name, host and dates; errors are short codes; the encrypted file is written atomically with permissions 600; a server URL with a user name or password is refused (it would put a secret in the host field).
- Gaming settings (`gamingTests`, `gamingEmulators`) are plain data, never executed, and checked by the T07a rules (console ids, emulator ids, result values, dates, at most 1,000 results).

## 5. Platform constraints that shape the gaming plan

1. **Electron and macOS 12.** Electron 44 drops macOS 12 (Monterey); Electron 43 is the last line that runs on it, and the 43 series reaches end of life in January 2027. TT Desk is on 43.8.13 with `minimumSystemVersion` 12.0. Macs that cannot go past Monterey (for example 2017 MacBook Air models, which TT Desk's own development uses) can only run TT Desk builds on Electron ≤ 43. A decision is needed before January 2027 (stay on 43 without security updates, or require macOS 13+).
2. **System audio capture on macOS 12 is not available** to Electron (Apple's capture APIs start at macOS 13). On that Mac, TT Live Studio can capture the screen and the microphone, but not game/system audio, without a third-party virtual audio device.
3. **Android virtual displays (apps in windows) need Android 10+**, audio needs Android 11+; older TV boxes only get Phone Screen.
4. The existing pipeline streams **phone → computer**. PC-to-phone streaming is the opposite direction and needs a different component (see Research §6).

## 6. Features that must be preserved

Connect screen and components panel; USB/Wi-Fi/pairing; desktop, wallpapers, widgets, taskbar, drawer, search; apps in windows; Phone Screen; keyboard/mouse/clipboard; notifications; media controls; device audio; file and APK drop; game controls and profiles; settings (all tabs); English/Arabic; demo mode; update toast; coffee/PayPal button; separate-scrcpy-window mode; DroidDesk data migration; all 23 tests.

## 7. Gap analysis against the TT Desk Gaming vision

| Requested area | Present today | Reusable parts |
|---|---|---|
| Gaming Center UI | No | Window manager, taskbar, drawer, settings window pattern, i18n |
| Game Library | Partial (Android game detection only) | App list, icons cache, `isGameApp()` |
| Detection & routing engine | No | Device info (ABI, SDK, TV flag) |
| Steam / PC games | No | — |
| Android games | Yes (launch, window, key mapping) | Everything in §2.3–2.4 |
| PlayStation / Xbox hubs | Yes since A1–A5: emulator detection and readiness; PS2, PS3, Xbox and Xbox 360 games found, identified and started in the emulator | `shell:external`, adb `am start` |
| Retro | No | — |
| Storage manager | Partly since A6a: phone storage, drives on the computer and their games (read-only); copying is A6b | `adb push`, device info |
| Android connectivity | Yes | Whole adb layer |
| Windows games on Android | No | adb push/launch of a compatibility app |
| PC-to-phone streaming | No | — |
| Controller Center | Yes since A3a–A3b: controllers detected and tested on the computer, sent to the device as virtual controllers | `UHID_*` message IDs already in `protocol.js` |
| Performance Center | Battery only | `dumpsys battery`, device info |
| TT Live Studio | No | Device H.264 stream (could be sent to RTMP without re-encoding), audio stream, camera control IDs |
| Secure credentials | No | — |

## Update 2026-12-15 — T11

- PS5/PS4 and Xbox Series/One cards (impossible consoles) now list the makers' own options with real actions: PS Remote Play / PlayStation App (detected via `pm list packages` and the app list; opened in a window or their Google Play page), Xbox Cloud Gaming and Xbox remote play (web pages opened in a new game window on a virtual display via the existing `device:open-url`, which accepts only http(s)), Xbox app (companion).
- `openWebSearch()` gained a `game` option: the window is marked streamReady (2-second keyframes through the existing main-process rule for `blank` sessions) and offered to TT Live Studio; ordinary web-search windows are unchanged. No new IPC channel, no main-process change.
- Security: no credentials, accounts or pairing are touched; addresses are fixed https constants in the catalogue, not taken from the window.

## Update 2026-12-15 — T16a

- Before: each page computed its own button (library details, emulated details, Android rows, console rows, console-page emulator rows, T11 rows) from `canPlay`/`canTry` or inline checks; reasons were partly generic ("Device not connected" shown for any non-startable emulated game with an emulator).
- After: one pure module (`gaming/route.js`) for game actions, reasons and console-page options; `ui/gaming.js` renders and runs what it returns. No new IPC, no main-process change.

## Update 2026-12-16 — T09a

- New input from the window: overlay PNG bytes + a position name on `live:check` / `live:start` (main keeps only those two fields; position from a fixed list; PNG checked: signature, IHDR, ≤ 4096 px, ≤ 2 MB). The text itself stays in the window. New setting `liveOverlay` in the allow-list (text ≤ 60 chars, no control characters).
- New files: the overlay PNG in the OS temp folder, mode 0600, removed when the stream ends, fails or the overlay is turned off.
- New processes: one-second ffmpeg test encodes per encoder (lavfi colour source to the null muxer, nothing written).
- No new channels, no stream-key handling changes; the key is still redacted from everything ffmpeg prints.
