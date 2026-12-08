# Third-party software

TT Desk is original software. It works together with these components, which keep their own licenses:

| Component | Use | License |
|---|---|---|
| **scrcpy-server** v5.0.1 — Genymobile / Romain Vimont — https://github.com/Genymobile/scrcpy | Pushed to the Android device to capture the screen/audio and inject input. TT Desk implements its own client for the scrcpy wire protocol. | Apache License 2.0 |
| **scrcpy** (optional) | "Open in a separate scrcpy window" uses the user's own scrcpy install. | Apache License 2.0 |
| **Android SDK Platform-Tools (adb)** — Google | Device communication. | Android Software Development Kit License |
| **Electron** | Desktop runtime. | MIT |
| **extract-zip** | Unpacking platform-tools. | BSD-2-Clause |
| **yauzl** — Josh Wolfe | Reading skin packages (ZIP). TT Desk checks every entry and inflates the data itself. | MIT |

The demo skins in `skins/` (wallpapers, icons, previews) were generated for TT Desk by `scripts/skin-art/make_demo_skins.py` and are released under CC0 1.0. External wallpaper sites listed in the Skin Store are only links: their images keep their own licenses.

App icons shown inside TT Desk are downloaded from Google Play only when the "Download app icons" setting is on; they belong to their respective owners.
