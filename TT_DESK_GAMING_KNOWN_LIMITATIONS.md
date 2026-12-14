# TT Desk Gaming — Known Limitations

Last updated: 2026-12-15. These are limits of the platforms and technologies, found during the audit and research. They apply to the plan, not to bugs in TT Desk 1.3.

## Games and platforms

- **PlayStation 4/5 and Xbox One/Series games do not run natively on Android.** They can only be played through the official PS Remote Play or Xbox remote play apps (your own console at home) or Xbox Cloud Gaming (subscription, supported regions).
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
