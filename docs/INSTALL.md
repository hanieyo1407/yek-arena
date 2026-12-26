# Installing YEK! Arena

Take the file for your device from the releases page. [Platforms](PLATFORMS.md) says how far each one has been tried.

To check that a download arrived whole, put `SHA256SUMS.txt` next to it and run `sha256sum --check --ignore-missing SHA256SUMS.txt` (Linux), `shasum -a 256 <file>` (macOS) or `Get-FileHash <file>` (Windows PowerShell), and compare.

## Windows 10 and 11

**x64** is right for nearly every PC, whether its processor is from Intel or AMD. **ARM64** is for PCs with a Snapdragon or another ARM processor. Settings, System, About shows it under *System type*.

- `YEK-Arena-1.0.0-Windows-x64.exe` or `YEK-Arena-1.0.0-Windows-ARM64.exe`: for one person, needs no administrator.
- `YEK-Arena-1.0.0-Windows-x64.msi` or `YEK-Arena-1.0.0-Windows-ARM64.msi`: for everybody on the PC, for administrators.

If the release says that the installers are not signed, Windows warns on the first start: *More info*, then *Run anyway*. With Smart App Control on, Windows refuses unsigned apps completely. The installer fetches Microsoft's WebView2 if it is missing, which needs the internet once.

## macOS 11 or newer

Apple menu, About This Mac: *Chip: Apple …* needs `YEK-Arena-1.0.0-macOS-AppleSilicon.dmg`, *Processor: Intel …* needs `YEK-Arena-1.0.0-macOS-Intel.dmg`. `YEK-Arena-1.0.0-macOS-Universal.dmg` runs on both and is about twice the size.

Open the file and drag YEK! Arena into Applications. If the release says that the app is not signed by a known developer, macOS blocks the first start: try once, then System Settings, Privacy & Security, *Open Anyway*.

## Linux

`uname -m` says `x86_64` or `aarch64`. You need glibc 2.35 or newer: Ubuntu 22.04, Debian 12, Fedora 36, or later.

```sh
# Without installing
chmod +x YEK-Arena-1.0.0-Linux-x86_64.AppImage && ./YEK-Arena-1.0.0-Linux-x86_64.AppImage
# Debian, Ubuntu, Mint
sudo apt install ./YEK-Arena-1.0.0-Linux-x86_64.deb
# Fedora
sudo dnf install ./YEK-Arena-1.0.0-Linux-x86_64.rpm
```

## Android 7 or newer

`YEK-Arena-1.0.0-Android-Universal.apk` is one file for every phone and tablet, whether its processor is `arm64-v8a`, `armeabi-v7a` or `x86_64`: the app contains no code that depends on the processor. Open it on the phone and allow the browser or file manager to install apps when Android asks. The `.aab` file is only for Google Play and cannot be installed.

A file ending in `-debug.apk` is a test build. It runs like the real one but carries a throw-away key, so no released version can ever update it. Remove it before you install a released one.

## iPhone and iPad

Apple only allows apps from the App Store and TestFlight. There is no file to download.

## In a browser

Open the address of a YEK! Arena server. The browser's menu can add it to the home screen. A browser cannot host a game on a local network.

## Updating

Install the new version over the old one. Progress and settings stay. On phones and in browsers, never clear the app's data if you play without an account: that is where the progress is.

If you had a test version from before the name YEK! Arena, read "If you played a test version" in the [changelog](../CHANGELOG.md).

## Troubleshooting

| What happens | What helps |
|---|---|
| No local games are found | All devices need the same Wi-Fi, and no guest network. Join with the code or address that the host sees. On iPhone allow *Local Network* in Settings. |
| Joining by code fails too | The host's firewall blocks it. Allow TCP 7777 to 7792, and UDP 5353 for finding games. Windows asks once: choose *Private networks*. Linux with `ufw`: `sudo ufw allow 7777:7792/tcp && sudo ufw allow 5353/udp` |
| "Server unreachable" | Everything offline and on the local network still works. Check the address under Settings, Online server. It has to start with `https://`. |
| "Other version" next to a game, or "This game was made with a different version of the app" | One of the apps is older. Update both. |
| Android: "App not installed" | An app with the same name but another key is there, such as a test build. Remove it first. Progress without an account is lost with it. |
| Windows: nothing opens | WebView2 is missing or damaged. Install the *Evergreen* runtime from Microsoft. |
| Linux: `GLIBC_2.35 not found` | The system is too old for the app. A browser works. |
| Linux: `error while loading shared libraries: libwebkit2gtk-4.1` | `sudo apt install libwebkit2gtk-4.1-0`, or use the AppImage, which brings its own. |
| Linux: AppImage: `libfuse.so.2` | `sudo apt install libfuse2`, or start it with `--appimage-extract-and-run`. |
| Linux: an empty window | Start it with `WEBKIT_DISABLE_DMABUF_RENDERER=1`. Some graphics drivers need that. |
| The game is slow or moves too much | Settings, Animation: *Reduced* or *Off*. |
