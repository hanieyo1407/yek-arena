# Platforms

What each package has been through so far. "Built" means that the package exists and passed `npm run release -- pack`, which reads the processor, version and signature inside it. "Started" means that somebody or something ran the app.

Version 1.0.0, state of 24 December 2026:

| Platform | Package | Built | Started |
|---|---|---|---|
| Linux x86_64 | `.deb` | Yes | **Yes.** Two copies found each other, played a match without a server, and kept the results after a restart. The program was unpacked from the package, not installed by `apt`. |
| Linux x86_64 | `.rpm` | Yes | No. It holds the same program. |
| Linux x86_64 | `.AppImage` | No | No |
| Linux aarch64 | all | No | No |
| Windows x64 | `.exe` | Yes, on Linux and with less optimisation | **No.** |
| Windows x64 | `.msi` | No | No |
| Windows ARM64 | all | No | No |
| macOS | all three `.dmg` | No | No |
| Android 7+ | test `.apk` | Yes | **No**, neither on a phone nor on an emulator |
| Android 7+ | release `.apk` and `.aab` | Yes, without a key, so they cannot be installed | No |
| iPhone, iPad | | No | No |
| Browser | | Yes | **Yes**, in Chromium. Not in Safari or Firefox. |

Everything marked "No" is set up in `.github/workflows/release.yml`, which builds each package on its own system and starts all but the iPhone app. **That workflow has never run**, because the project has no repository on GitHub yet. Expect to correct something on the first run.

## What stands behind the untried ones

- **Windows.** The window and the installer have never been opened. The part that hosts local games ran under Wine, before the app was renamed: 11 of 12 tests passed as built. The last one needs the computer's own addresses, which Wine does not give it. A copy without that check passed all 28.
- **macOS.** The code is the same as on Linux. Before the app was renamed, the hosting part passed the compiler's checks for Apple silicon.
- **Android.** Its hosting code runs on a computer in the tests, against the desktop one and in every pairing.
- **iPhone and iPad.** Checked on Linux against hand-written declarations of Apple's functions, before the app was renamed. See [Phone apps](BUILD-MOBILE.md#ios).

## Which processor

| | Files | Good to know |
|---|---|---|
| Windows | x64, ARM64 | x64 serves both Intel and AMD. 32-bit Windows is not supported. |
| Linux | x86_64, aarch64 | Release packages need glibc 2.35. One built on a newer system needs that system's version. |
| macOS | Apple silicon, Intel, both in one | macOS 11 or newer |
| Android | One file for all | The app has no compiled code, so `arm64-v8a`, `armeabi-v7a` and `x86_64` all run the same file. |

[Installing](INSTALL.md) lists the file names, and [Testing](TESTING.md) what the tests cover.
