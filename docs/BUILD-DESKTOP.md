# Desktop apps

The app is the web client in a Tauri 2 window, with the Rust relay from `native/lan-core` for local games.

You need Node 20.12 or newer, Rust (stable), and:

- **Windows**: Microsoft C++ Build Tools, and WebView2 (part of Windows 10 and 11).
- **macOS**: Xcode command line tools.
- **Linux** (Debian, Ubuntu): `sudo apt install build-essential libwebkit2gtk-4.1-dev librsvg2-dev patchelf`

```sh
export VITE_SERVER_URL=https://play.example.com   # optional: your online server
npm install
npm run dev -w @yek/desktop      # with live reload
npm run build -w @yek/desktop    # installers for this system
```

Installers appear in `apps/desktop/src-tauri/target/release/bundle/`: `.msi` and `.exe` on Windows, `.dmg` on macOS, `.deb`, `.rpm` and `.AppImage` on Linux. [Releasing](RELEASE.md) says how they are checked and get their final names.

For another processor of the same system:

| On | Command |
|---|---|
| Windows x64, for ARM64 | `rustup target add aarch64-pc-windows-msvc`, the C++ Build Tools for ARM64, then `npm run build -w @yek/desktop -- --target aarch64-pc-windows-msvc` |
| Any Mac, for both kinds | `rustup target add aarch64-apple-darwin x86_64-apple-darwin`, then `… -- --target universal-apple-darwin` |
| Linux | Not from another processor. The tools that make an AppImage only work on the processor they are for. |

A macOS app can only be built on a Mac.

A Linux package needs at least the glibc of the machine it was built on, and a `.deb` does not say so when it is installed. One built on Debian 13 needs glibc 2.39: Ubuntu 24.04 or newer. The release workflow therefore builds inside Ubuntu 22.04, which gives 2.35. `npm run release -- inspect <file>` shows what a package needs.

### Windows installer from Linux

Useful for a quick test. For a release, build on Windows, which is what Tauri recommends.

```sh
sudo apt install mingw-w64 nsis
rustup target add x86_64-pc-windows-gnu
npm run build -w @yek/desktop -- --target x86_64-pc-windows-gnu --bundles nsis
```

The `windows` library needs over 2 GB of memory to compile.

## Signing

Unsigned apps start with a warning on Windows and are blocked at first on macOS. The [workflow](RELEASE.md#signing) signs when it finds the certificates. By hand:

- **macOS**: set `APPLE_SIGNING_IDENTITY`, and `APPLE_API_ISSUER`, `APPLE_API_KEY` and `APPLE_API_KEY_PATH` for Apple's check. Tauri does the rest. `APPLE_SIGNING_IDENTITY=-` seals the app without naming anybody, which Apple silicon needs at least.
- **Windows**: put `certificateThumbprint`, `digestAlgorithm` and `timestampUrl` in a file and pass it with `--config`, so that it does not end up in the project.

## Saves of the player

They are in the folder that the system gives the app by its identifier `com.yekarena.desktop`. `src/adopt.rs` copies the folder of the older identifier once, before the window opens. Its tests need nothing but `rustc`; the command is in the file.

## Firewalls

Hosting a local game listens on TCP 7777 (up to 7792) and uses UDP 5353 for discovery. Windows and macOS ask once whether to allow it; on Windows choose private networks. On Linux with `ufw`: `sudo ufw allow 7777:7792/tcp && sudo ufw allow 5353/udp`. If only UDP is blocked, the LAN code and the address still work.
