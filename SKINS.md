# TT Desk skins

TT Desk 1.4 adds a **Skin Store**. It is in the app drawer (the *Skin Store* button next to the search field), on the desktop right-click menu, and in **Settings → General → Skins**. A skin changes how TT Desk looks: colors, glass and blur, window corners, the taskbar, the icon shape, the start button, a few app icons and the wallpaper. A **wallpaper pack** only adds wallpapers.

This page is for people who make skins and for developers. It covers:

1. [How the store works](#how-the-store-works)
2. [The skin package (`.ttskin`)](#the-skin-package-ttskin)
3. [`theme.json` reference](#themejson-reference)
4. [The catalog (`catalog.json`)](#the-catalog-catalogjson)
5. [Add a skin to the official catalog](#add-a-skin-to-the-official-catalog)
6. [Publish your own catalog](#publish-your-own-catalog)
7. [Pro skins](#pro-skins)
8. [Security rules](#security-rules)
9. [Files on the computer, backup and recovery](#files-on-the-computer-backup-and-recovery)
10. [Code map](#code-map)

## How the store works

```
catalog.json (GitHub) ──► SkinCatalogService ──► Skin Store window
                              │ GitHubCatalogProvider (official + community catalogs)
                              │ ExternalLinkProvider  (links that open in the browser)
                              ▼
Install ──► SkinDownloadManager ──► safe ZIP extraction ──► SkinPackageValidator ──► SkinInstaller
             HTTPS, size limits,      no ../, no links,       theme.json schema,       atomic swap,
             SHA-256                  no programs              real image types         rollback
                                                                                          │
Apply ──► SkinManager (backup of the current look) ──► ThemeEngine (CSS variables only) ◄─┘
```

* **Skins are data, never code.** A package may only contain `theme.json`, PNG/JPEG/WebP images, WOFF2 fonts and a license or readme text file. TT Desk refuses JavaScript, HTML, CSS, SVG, programs, scripts and libraries. A skin can only set the documented properties below.
* **The official catalog** is `skins/catalog.json` in this repository, read from `https://raw.githubusercontent.com/zuhiree/-TT-DESK/main/skins/catalog.json`. A copy also ships inside the app, so the store works offline.
* **Community catalogs** are other `catalog.json` files hosted on GitHub. Users add them in **Sources**. Their skins go through exactly the same checks, are marked *Community*, and can never replace an official skin (same id).
* **External sources** (Unsplash, Pexels, Wikimedia Commons, GitHub topics) are only links that open in the browser. TT Desk does not scrape or download anything from them.

## The skin package (`.ttskin`)

A `.ttskin` file is a ZIP archive with this layout:

```
theme.json          required, describes the skin (see below)
assets/             required folder (images the skin may use later; may be empty)
wallpapers/         required folder: PNG / JPEG / WebP wallpapers
icons/              required folder: start button and app icons (PNG recommended, 256×256)
preview/            required folder: preview.jpg (1280×800 recommended)
fonts/              optional (TT Desk 1.5+): WOFF2 fonts only, at most 3 MB each
LICENSE.txt         optional (also LICENSE, LICENSE.md, README.md, README.txt, NOTICE.txt)
```

Rules:

* Only `.png`, `.jpg`, `.jpeg` and `.webp` inside the four folders (up to 4 levels deep), and only `.woff2` inside `fonts/`. Each file must really be that type, because TT Desk checks the first bytes of every file.
* A font must allow redistribution (for example the SIL Open Font License). Put its license text in `LICENSE.txt` or `NOTICE.txt` at the top of the package.
* File and folder names: letters, numbers, `-`, `_` and `.`. They must also be valid on Windows (no `con`, `aux`, names ending in a dot, and so on). Names differing only in upper/lower case are refused.
* Limits: download ≤ 40 MB, unpacked ≤ 120 MB, one file ≤ 25 MB, ≤ 400 files, `theme.json` ≤ 64 KB.
* Folders added by macOS (`__MACOSX`, `.DS_Store`, `._*`) are ignored. A ZIP made from the skin's folder (`myskin/theme.json`) is also accepted.

## `theme.json` reference

```json
{
  "schemaVersion": 1,
  "id": "yourname.ocean-glass",
  "type": "skin",
  "name": { "en": "Ocean Glass", "ar": "زجاج المحيط" },
  "version": "1.0.0",
  "author": "Your name",
  "description": { "en": "Blue glass and a floating taskbar.", "ar": "زجاج أزرق وشريط مهام عائم." },
  "license": "CC-BY-4.0",
  "minAppVersion": "1.4.0",
  "appearance": {
    "colors": {
      "accent": "#1e90ff",
      "accent2": "#5cc8ff",
      "taskbar": "rgba(8, 14, 28, 0.55)",
      "windowBar": "rgba(12, 20, 38, 0.96)",
      "windowBarText": "#e8f0ff",
      "clockAccent": "#5cc8ff",
      "iconPlate": "#0f5fc9"
    },
    "radius": { "window": 14 },
    "blur": 28,
    "font": "rounded",
    "taskbar": { "style": "floating", "layout": "center", "height": 64, "position": "bottom" },
    "icons": {
      "shape": "squircle",
      "style": "tile",
      "start": "icons/start.png",
      "roles": { "phone": "icons/role-phone.png", "camera": "icons/role-camera.png", "browser": "icons/role-browser.png" },
      "apps": { "com.whatsapp": "icons/whatsapp.png", "__mirror__": "icons/phone.png" }
    },
    "launcher": { "style": "menu" },
    "windows": { "buttons": "windows", "title": "start" },
    "widgets": { "clock": "digital" }
  },
  "wallpaper": { "file": "wallpapers/main.jpg", "dark": true },
  "wallpapers": [
    { "file": "wallpapers/main.jpg", "dark": true, "name": { "en": "Night", "ar": "ليل" } },
    { "file": "wallpapers/day.jpg", "dark": false, "name": { "en": "Day", "ar": "نهار" } }
  ],
  "preview": "preview/preview.jpg"
}
```

| Property | Type | Notes |
|---|---|---|
| `schemaVersion` | `1` | Required. |
| `id` | string | Required. 3–63 characters: lowercase letters, numbers, `-` and `.` (for example `yourname.skin-name`). Must match the catalog entry. |
| `type` | `"skin"` or `"wallpapers"` | Default `skin`. A wallpaper pack has no `appearance` and needs `wallpapers`. |
| `name`, `description` | text or `{ "en", "ar" }` | `name` is required (60 characters max). `description` is 600 max. |
| `version` | `"major.minor.patch"` | Required. Must match the catalog entry. |
| `author`, `license` | text | 60 characters max. |
| `minAppVersion` | `"1.4.0"` | Oldest TT Desk that can use the skin. |
| `appearance.colors.*` | color | `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(r, g, b)` or `rgba(r, g, b, a)` only. Keys: `accent`, `accent2`, `text`, `textSoft`, `glass`, `glassBorder`, `glassDark`, `glassDarkBorder`, `taskbar`, `taskbarPanel`, `windowBar`, `windowBarText`, `desktopText`, `clockAccent`, `iconPlate` (plate behind icons in the `tile` and `mono` styles), `iconGlow` (`neon` outline), `iconTint` (`mono` colour), `launcher` (background of the Start menu, and the tint behind a full-screen app list), `panelText` (**1.5+**: text and icons on the taskbar, dark glass panels and widgets; set it to a dark color in a light look), `launcherText` (**1.5+**: names, section titles, search box and footer of the app list; set it when `launcher` is light in a dark skin or the other way round). |
| `appearance.radius.window` | number 0–28 | Window corner radius in pixels. |
| `appearance.blur` | number 0–40 | Glass blur in pixels. |
| `appearance.font` | `system`, `rounded`, `serif`, `mono` | Uses fonts already on the computer, with Arabic fallbacks. Also the fallback for `fonts` below. |
| `appearance.fonts.ui`, `appearance.fonts.display` | path in `fonts/` (`.woff2`) | **1.5+.** The skin's own fonts: `ui` for the whole interface, `display` for the desktop clock and large titles. Use one **variable** font file per role (it covers every weight). Letters the font does not have (Arabic, for example) come from the system font. |
| `appearance.motion.preset` | `none`, `calm`, `smooth`, `snappy`, `playful` | **1.5+.** Speed and feel of every animation (windows, Start menu, panels). The computer's *reduce motion* setting always wins. |
| `appearance.motion.windows` | `zoom`, `fade`, `slide`, `pop` | **1.5+.** How windows open. |
| `appearance.variants.light`, `appearance.variants.dark` | `{ colors, wallpaper }` | **1.5+.** A light and a dark look. `colors` (same keys as `appearance.colors`) are laid over the main colors; `wallpaper` (a file in `wallpapers/`) replaces the skin's main wallpaper in that look. The user chooses *Light*, *Dark* or *Automatic* (follows the computer) in Settings. |
| `appearance.taskbar.style` | `transparent`, `solid`, `floating` | |
| `appearance.taskbar.layout` | `center`, `start`, `dock` | `start` puts the apps next to the device button. `dock` splits the taskbar like a Mac: a thin bar at the top for the controls, battery and clock, and a dock at the bottom for the apps (only while the taskbar is at the bottom). |
| `appearance.taskbar.height` | number 48–76 | |
| `appearance.taskbar.position` | `bottom`, `top`, `left`, `right` | Where the taskbar starts. The user can still move it (*right-click the taskbar*); their choice wins. |
| `appearance.taskbar.maximized` | `keep`, `solid` | **1.5+.** `solid`: the taskbar loses its transparency while a window is maximized. |
| `appearance.icons.shape` | `squircle`, `rounded`, `circle`, `square` | Shape of every app icon. |
| `appearance.icons.style` | `plain`, `tile`, `plate`, `neon`, `mono`, `glass` | How **every** app icon is drawn, including apps the skin has no picture for: `tile` puts it on a coloured square (Windows tiles), `plate` raises it with a shadow and gloss (Mac), `neon` gives it a glowing outline on a dark plate, `mono` turns it into one colour on a paper plate, `glass` puts it on frosted glass. |
| `appearance.icons.color` | `theme`, `app` | **1.5+.** In the `tile`, `plate`, `neon`, `mono` and `glass` styles TT Desk **redraws every app icon from its symbol** (see below): `theme` draws them all in the skin's colors (`iconPlate`, `iconGlow`, `iconTint`), `app` gives each app its own color (a neon ring in Spotify green, Instagram pink…). Default: `app` for `neon` and `plate`, `theme` for the others. |
| `appearance.icons.symbols` | `true`, `false` | **1.5+.** Only for the `tile`, `plate`, `neon`, `mono` and `glass` styles. `true`: the pictures given by `roles` and `apps` are **symbols** (white shapes on a transparent background, like `icons/sym-camera.png`), which TT Desk draws in the style like every other icon: on a tile, a glossy plate, as neon, in ink or on glass, in the skin's or the app's color. One set of symbols then fits light and dark looks and both icon colors. Default `false`: the pictures are shown as they are. |
| `appearance.icons.start` | path in `icons/` | Picture for the start (apps) button. |
| `appearance.icons.roles` | `{ "role": "icons/…" }` | Drawn icons by **role**, so one drawing replaces that app on any phone brand. Roles: `phone`, `contacts`, `messages`, `camera`, `gallery`, `settings`, `files`, `browser`, `store`, `music`, `video`, `clock`, `calculator`, `calendar`, `mail`, `maps`, `notes`, `weather`, `downloads`, `security`. TT Desk knows the system apps of Google, Xiaomi, Samsung, OPPO/OnePlus and Huawei for each role (`ROLE_PKGS` in `src/renderer/js/icons.js`). Brand apps (YouTube, WhatsApp…) are never replaced by a role; give them an `apps` entry if you drew your own. |
| `appearance.icons.apps` | `{ "package.name": "icons/…" }` | Up to 64 app icons by package name; they win over `roles`. `__mirror__` is the *Phone Screen* icon. |
| `appearance.launcher.style` | `panel`, `menu`, `fullscreen` | The app list: a centred panel, a Start menu next to the start button (with the device and power buttons at the bottom), or full screen like Launchpad. |
| `appearance.windows.buttons` | `default`, `windows`, `mac` | Window buttons: TT Desk's own, square Windows buttons on the right with a red close button, or the three Mac dots on the left. |
| `appearance.windows.title` | `start`, `center` | Where window titles sit. |
| `appearance.windows.border` | `{ width: 0–3, color }` | **1.5+.** A thin line around every window. |
| `appearance.windows.shadow` | `none`, `soft`, `deep`, `glow` | **1.5+.** Window shadow; `glow` uses the accent color. |
| `appearance.widgets.clock` | `analog`, `digital` | The desktop clock. The user can choose another one in the clock settings. |
| `appearance.widgets.card` | `glass`, `solid`, `outline`, `neon`, `clear` | **1.5+.** How the desktop widgets (search, clock, now playing) are drawn. `neon` uses `iconGlow` (or the accent). |
| `appearance.widgets.radius` | number 0–32 | **1.5+.** Corner radius of the widgets. |
| `wallpaper` | `{ file, dark }` | Set when the skin is applied. `dark: true` gives desktop labels a stronger shadow. |
| `wallpapers` | list of `{ file, dark, name }` | Extra wallpapers the user can choose in the skin's page (40 max). |
| `preview` | path in `preview/` | Shown in the store for installed skins. |

Any other property is refused with a clear message, so a typo never fails silently. Numbers outside their range are clamped.

**Making a skin look completely different.** Colours alone only tint TT Desk. For a full makeover, set `icons.style` (every app icon changes), draw `icons.roles` (the system apps get your own icons), and pick `taskbar.layout`/`position`, `launcher.style`, `windows.buttons` and `widgets.clock`. The demo skins show the five looks: Glacier Tiles (Windows: tiles, Start menu, square window buttons), Breeze Dock (Mac: top bar, dock, Launchpad, three dots), Neon Arena (gaming: neon icons, taskbar on the left), Paper Calm (minimal: one-colour icons) and Aurora Glass (futuristic: glass icons, taskbar at the top). Their icon packs are drawn by `scripts/skin-art/make_role_icons.py`.

Draw role icons as square PNG/WebP pictures (192×192 is plenty) with a transparent background around the shape. TT Desk shows them as they are, without adding the icon style on top.

## The catalog (`catalog.json`)

```json
{
  "catalogVersion": 1,
  "name": "TT Desk Official",
  "updated": "2026-12-08",
  "skins": [
    {
      "id": "tt.aurora-glass",
      "type": "skin",
      "name": { "en": "Aurora Glass", "ar": "زجاج الشفق" },
      "description": { "en": "…", "ar": "…" },
      "author": { "name": "Top Tutorials", "url": "https://github.com/zuhiree/-TT-DESK" },
      "version": "1.0.0",
      "category": "futuristic",
      "tags": ["glass", "dark"],
      "featured": true,
      "preview": "previews/tt.aurora-glass.jpg",
      "download": "packages/tt.aurora-glass-1.0.0.ttskin",
      "sha256": "67cb5f31…",
      "size": 351306,
      "license": { "name": "CC0 1.0", "url": "https://creativecommons.org/publicdomain/zero/1.0/" },
      "minAppVersion": "1.4.0",
      "tier": "free",
      "source": { "name": "TT Desk Official", "url": "https://github.com/zuhiree/-TT-DESK" }
    }
  ],
  "externalSources": [
    { "id": "unsplash-wallpapers", "type": "wallpapers", "name": { "en": "Unsplash wallpapers" }, "description": { "en": "…" }, "url": "https://unsplash.com/wallpapers" }
  ]
}
```

| Field | Notes |
|---|---|
| `catalogVersion` | `1`. A catalog with a higher number asks the user to update TT Desk. |
| `id`, `type`, `name`, `version`, `minAppVersion` | Same rules as `theme.json`, and they must agree with the package. |
| `category` | `windows`, `macos`, `gaming`, `minimal` or `futuristic` (wallpaper packs also pick one). |
| `tags` | Up to 12 short lowercase words. |
| `featured` | `true` shows it at the top of *Discover*. The first featured skin is the large banner. |
| `preview` | A PNG/JPEG/WebP picture, 1280×800 recommended: a path relative to the catalog (see below) or a full HTTPS address. |
| `download`, `sha256`, `size` | The `.ttskin` (relative path or HTTPS address), its SHA-256 (64 hex characters) and size in bytes. Required for free skins. |
| `license` | `{ name, url }`. Use a license that allows redistribution of every image in the package. |
| `tier` | `free` or `pro`. Pro entries have no `download` (see [Pro skins](#pro-skins)). |
| `source` | Who publishes it (shown in the skin's page). |
| `externalSources` | Link-only sources (`type`: `wallpapers` or `skins`). Only the official catalog can add them. |

**Relative paths.** `previews/x.jpg` or `packages/x-1.0.0.ttskin` are read from the folder the catalog itself was downloaded from. The same catalog then works from `main`, from a branch, from a single commit (test builds use this) or from a fork. A relative path must stay inside that folder: no leading `/`, no `.` or `..`, no `?`, `#` or `%`. `npm run skins:build` writes relative paths for the official catalog.

Entries with a problem are skipped (and counted in *Sources*), so one mistake never hides the whole catalog. In a GitHub catalog, `preview` and `download` must also be on GitHub: `raw.githubusercontent.com`, `github.com` release downloads, or `*.github.io`.

## Add a skin to the official catalog

1. **Make the folder** `skins/src/<id>/` (for example `skins/src/tt.ocean-glass/`) with `theme.json`, the four folders and your images. Only use images you made or whose license allows redistribution, and never logos or artwork of other brands, games or films.
2. **Make a preview**: a 1280×800 screenshot of TT Desk with your skin, saved as `preview/preview.jpg`. A wallpaper pack can use a collage of its wallpapers.
3. **Add an entry** to `skins/catalog.json` with the same `id`, `version`, `type` and `minAppVersion`. You can leave `download`, `sha256`, `size` and `preview` as placeholders.
4. **Build:** run `npm run skins:build`. The script:
   - packs `skins/src/<id>/` into `skins/packages/<id>-<version>.ttskin`;
   - unpacks it again and checks it with exactly the code the app uses;
   - copies the preview to `skins/previews/`;
   - writes the paths, SHA-256 and size into `catalog.json`.
   If anything is wrong, it stops and says which skin and why.
5. **Try it:** in TT Desk, *Skin Store → Installed → Install from file…* and pick the new `.ttskin`.
6. **Publish:** commit `skins/` and push to `main`. TT Desk downloads the catalog again when the store opens (at most every 10 minutes, or right away with the refresh button). `npm run skins:check` (also run in CI) verifies that every package still matches the catalog.

**Updating a skin:** change its files, raise `version` in both `theme.json` and `catalog.json`, then run `npm run skins:build` (the old package is removed). Users see *Update* in the store. The update replaces the old version only once the new one has passed every check, and an active skin is re-applied automatically.

The official free themes are made by `scripts/skin-art/wallpapers2.py`, `symbols2.py` and `themes2.py` (see *Licences of the official themes*); Aurora Glass, the wallpaper pack and the Pro placeholder by `scripts/skin-art/make_demo_skins.py`. Previews come from `scripts/skin-art/capture_previews.py`. These are optional helpers, and any image editor works too.

## Publish your own catalog

Anyone can host a catalog on GitHub:

1. Create a repository with `catalog.json`, your `.ttskin` packages and previews (for example in `packages/` and `previews/`). Give it the topic `tt-desk-skin` so people can find it.
2. In the catalog, give each package and preview as a path next to `catalog.json` (for example `packages/sunny-1.0.0.ttskin`), or as a full `https://raw.githubusercontent.com/<you>/<repo>/main/…` address or GitHub release download, with the SHA-256 of each package (`shasum -a 256 file.ttskin` on Mac, `certutil -hashfile file.ttskin SHA256` on Windows).
3. Users add your catalog in *Skin Store → Sources* by pasting the catalog's address. A `github.com/…/blob/…` link works too.

## Pro skins

Pro skins are listed with a preview and the **Pro** label, and show as locked. Purchases are not implemented yet: there is no payment code and no secret in the app. The code is ready for it:

* `src/main/skins/entitlements.js` defines `SkinEntitlementService` with these methods:
  - `status()`
  - `isEntitled(skin)`
  - `resolveDownload(skin)`
* The current `LockedProEntitlements` lets free skins install and keeps Pro skins locked.
* **Intended integration (server side, documented only).** A licence server checks the purchase and returns a short-lived signed download address and the package's SHA-256. The app keeps only an opaque session token, in the system's secure storage. Pro packages are never published with a public address, because anything checked only on the computer can be bypassed.

## Themed app icons

In the `tile`, `plate`, `neon`, `mono` and `glass` icon styles, every app icon on screen (Start menu, desktop, taskbar, search, notifications) is redrawn in the skin's style, like the themed icons of phones:

* TT Desk finds the **symbol** inside each icon (the camera of a camera app, the letter of a logo): it estimates the icon's background from a ring of pixels near its edges, follows straight gradients, and keeps what clearly stands out. The symbol is drawn as a neon outline, white on a tile, white on a glossy plate in the app's color (Mac-like), ink on paper or light on glass.
* Icons whose symbol cannot be separated cleanly (photos, game artwork, very busy gradients) keep their own picture on the skin's plate, so nothing turns into an unreadable shape.
* The drawn icons a skin gives by `roles` or `apps` are used as they are, unless the skin sets `icons.symbols`: then they are symbols, drawn in the style like the rest (this is what the official themes do).
* Nothing is sent anywhere: the work is done on the computer, once per icon, and kept in memory.
* When the official catalog has a newer version of an installed official skin, TT Desk updates it at start-up (same checks as any install) and applies it again if it is in use. Skins from other catalogs are offered with an *Update now* button.

## Licences of the official themes

The five free official themes (Glacier Tiles, Breeze Dock, Neon Arena, Onyx and Paper Calm) are original TT Desk work:

* **Artwork** (wallpapers, symbols, start buttons) is drawn from code by `scripts/skin-art/wallpapers2.py` and `scripts/skin-art/symbols2.py`, and released under **CC0 1.0**. No photo, logo or third-party artwork is used.
* **Fonts** in each package's `fonts/` folder are open-source fonts under the **SIL Open Font License 1.1**: Noto Sans, Inter, Exo 2, Orbitron, Outfit, Josefin Sans, Figtree and Fraunces. Each package's `NOTICE.txt` names its fonts and carries their licence text. The fonts may be used and shipped freely, but not sold on their own.
* `theme.json`, the fonts, the notices and the catalog entries are written by `scripts/skin-art/themes2.py`; store previews by `scripts/skin-art/capture_previews.py`.

## Try it live, light or dark, and glass

* **Try it live** (in a skin's page) shows a skin on the real desktop for one minute before it is installed or applied. The package is downloaded and checked exactly like an install, into `skins/trial/`. Nothing in the settings changes unless the user presses *Keep it*, which installs the already-checked folder and applies the skin. *Go back*, or the end of the minute, returns to the previous look.
* **Light or dark** (Settings → General) is for skins that have `appearance.variants`: *Automatic* follows the computer's dark mode.
* **Glass** (Settings → General) goes from *Clear* to *Tinted*; the middle is the skin as designed. Clear glass never drops below 35 % of the designed opacity, so text stays readable. When the computer asks for less transparency (Windows: *Transparency effects* off; macOS: *Reduce transparency*), panels are solid and not blurred, whatever the skin or the slider says.
* Skins that use any **1.5+** property must set `"minAppVersion": "1.5.0"` (in `theme.json` and the catalog), so older TT Desk versions do not offer them.

## Security rules

| Risk | What TT Desk does |
|---|---|
| Insecure download | HTTPS only, also after redirects. Catalogs, previews and packages must be on GitHub's hosts. |
| Tampered or broken download | The SHA-256 from the catalog is checked while the file downloads, before it is unpacked. On a mismatch the file is deleted. |
| Oversized files / zip bombs | Size checked from headers and again while streaming. Unpacked sizes are checked from the ZIP and again while writing. Limits on file count, file size and total size. |
| Path traversal | `../`, absolute paths, drive letters, backslashes and reserved Windows names are refused before anything is written. Every target path is checked to stay inside the staging folder. |
| Links and special files | Symbolic links, devices and encrypted entries are refused. Existing files are never overwritten (`wx`). |
| Programs and scripts | Only images, WOFF2 fonts (in `fonts/` only) and a few text files are allowed, and the real type of every image and font is checked. Skins can't run code: only documented theme values reach the interface. |
| CSS injection | Colors must match strict patterns, other values are enums or clamped numbers. The renderer checks them a second time before setting CSS variables. |
| Untrusted names and text | Text is cleaned (control/bidi characters), length-limited and always escaped in the interface. Package files are named by TT Desk, not by the server. |
| Half-finished installs | Packages are unpacked into a private staging folder. The installed folder is swapped in one step, and the previous version is restored if anything fails. Leftovers are cleaned at start-up. |
| Where files go | Only inside the user's data folder, never next to the app. |

## Files on the computer, backup and recovery

Everything lives in the TT Desk user data folder:
* **Mac:** `~/Library/Application Support/TT Desk/`
* **Windows:** `%APPDATA%\TT Desk\`

| Path | Content |
|---|---|
| `skins/installed/<id>/` | Unpacked, validated skins |
| `skins/installed.json` | Installed skins, versions and where they came from |
| `skins/appearance-backup.json` | The look before the last change |
| `skins/cache/` | Last good catalog copies and preview images |
| `skins/staging/`, `skins/tmp/` | Working folders, emptied at every start |
| `skins/trial/` | The skin being tried with *Try it live* (checked like an install, never registered), emptied at every start |
| `settings.json` | Only `skin`, `wallpaper`, `customWallpaper`, `skinWallpaper` and `skinSources` are changed by the store. Every other setting is left untouched. |

* **Restore previous look** (in *Installed*) puts back the look saved before the last change. Pressing it again switches back.
* **TT Desk default** removes the skin and keeps everything else.
* If an installed skin is damaged or a file is missing, TT Desk shows a message and uses the default look. Your settings stay as they are, and re-installing the skin fixes it.

## Code map

| Module | File |
|---|---|
| Formats and validation rules (shared with the build script) | `src/main/skins/schema.js` |
| `SkinSourceProvider`, `GitHubCatalogProvider`, `ExternalLinkProvider` | `src/main/skins/providers.js` |
| `SkinCatalogService` | `src/main/skins/catalog.js` |
| `SkinDownloadManager` | `src/main/skins/download.js` |
| Safe ZIP extraction | `src/main/skins/zip.js` |
| `SkinPackageValidator` | `src/main/skins/validator.js` |
| `SkinInstaller`, installed-skins registry | `src/main/skins/installer.js` |
| `SkinManager` (apply, backup, restore, remove) | `src/main/skins/manager.js` |
| `SkinEntitlementService` | `src/main/skins/entitlements.js` |
| Wiring, IPC (`skins:*`), `ddicon://skin/` and `ddicon://skinpreview/` | `src/main/skins/index.js`, `src/main/main.js`, `src/main/preload.js` |
| `ThemeEngine` | `src/renderer/js/theme.js` |
| Skin Store window | `src/renderer/js/ui/skinstore.js` |
| Package builder | `scripts/build-skins.mjs`, `scripts/lib/zip-writer.js` |
| Tests | `test/skins-*.test.js` |
