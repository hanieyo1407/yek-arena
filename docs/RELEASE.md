# Releasing

A tag such as `v1.0.0` starts `.github/workflows/release.yml`. It tests the project, builds every package on its own system, looks inside each one, starts it, and puts them on a GitHub release with notes and checksums.

**The workflow has never run**, because the project has no repository on GitHub yet. It passes `actionlint`, and the commands it calls were run on Linux as far as [Platforms](PLATFORMS.md) says. Start it once by hand (Actions, Release, *Run workflow*) before the first tag: that does everything except publishing.

## Versions

`package.json` is the one place that decides. Tauri, Gradle and the client read it; Cargo and Xcode need a copy, which the first command writes. Versions are `1.2.3`, or `1.2.3-4` for a trial version. Words such as `beta` are not possible, because the `.msi` format only takes numbers.

- First number: apps with the old and the new version can no longer play together.
- Second: something new. Third: only corrections.

Android's `versionCode` is worked out from the version (`1.2.3` is `1020399`, `1.2.3-4` is `1020304`), so it always grows with it.

## Making a release

```sh
npm run release -- version 1.1.0     # writes it everywhere
# write "## 1.1.0" in CHANGELOG.md: it becomes the text of the release
npm run release -- check             # does everything agree?
git commit -am "Version 1.1.0" && git tag v1.1.0 && git push && git push --tags
```

What happens then:

| Job | Runner | Does |
|---|---|---|
| check | `ubuntu-24.04` | Refuses a tag that does not match the files, or a version without changelog. |
| test | `ubuntu-24.04` | The whole of `test.yml`. Nothing is built if it fails. |
| linux-x64, linux-arm64 | `ubuntu-24.04`, `ubuntu-24.04-arm`, in a container with Ubuntu 22.04 | `.AppImage`, `.deb`, `.rpm`. Installs the package, lets two copies play, starts the AppImage. |
| windows-x64, windows-arm64 | `windows-2025` | `.exe` and `.msi`. ARM64 is compiled on x64. |
| … starts | `windows-2025`, `windows-11-arm` | Installs, starts and removes the app with both installers, on the right processor. |
| macos-arm64, macos-x64, macos-universal | `macos-15`, `macos-15-intel`, `macos-15` | `.dmg`. Starts the app from it. |
| android, android starts | `ubuntu-24.04` | `.apk` and `.aab`, then the app on an emulator with Android 14. |
| ios | `macos-15` | Compiles for the simulator. With Apple's keys also the file for App Store Connect. |
| report | `ubuntu-24.04` | Notes, `SHA256SUMS.txt`, release. |

If any job fails, the others go on, and the release stays a **draft** that lists what is missing and why. Publish or delete it by hand. Nothing is left out without being named.

The runners are free for public repositories. In private ones they use up the minutes of your plan, and macOS and Windows count more than once.

### What the check of a package looks at

`npm run release -- pack <target> <folder>` opens the package and reads the header of the program in it, so a file name can never claim another architecture than the content has. It also compares the version, what a `.deb` or `.rpm` says about itself, the seal of a Mac app and the signature. It refuses the package if something does not fit. `npm run release -- inspect <file>` shows what it finds in any package.

The names come from `scripts/release/targets.ts`:

| Target | Files |
|---|---|
| `windows-x64` | `YEK-Arena-1.0.0-Windows-x64.exe`, `YEK-Arena-1.0.0-Windows-x64.msi` |
| `windows-arm64` | `YEK-Arena-1.0.0-Windows-ARM64.exe`, `YEK-Arena-1.0.0-Windows-ARM64.msi` |
| `linux-x64` | `YEK-Arena-1.0.0-Linux-x86_64.AppImage`, `.deb`, `.rpm` |
| `linux-arm64` | `YEK-Arena-1.0.0-Linux-aarch64.AppImage`, `.deb`, `.rpm` |
| `macos-arm64` | `YEK-Arena-1.0.0-macOS-AppleSilicon.dmg` |
| `macos-x64` | `YEK-Arena-1.0.0-macOS-Intel.dmg` |
| `macos-universal` | `YEK-Arena-1.0.0-macOS-Universal.dmg` |
| `android` | `YEK-Arena-1.0.0-Android-Universal.apk`, `YEK-Arena-1.0.0-Android-Universal.aab` |

**Why there is one Android file and not one per processor:** the app has no compiled code of its own, so files called `arm64-v8a`, `armeabi-v7a` and `x86_64` would be three identical copies. One file runs on all three. If a library ever brings compiled code, the check insists that it is there for all three.

## Signing

Everything works without keys, with these consequences:

| | Without | With |
|---|---|---|
| Windows | A warning on the first start | None once the certificate has a reputation |
| macOS | Blocked until the player allows it | Opens normally |
| Android | **Not offered for download**: an app without a lasting key can never be updated | Offered |
| iOS | Only compiled | A file for App Store Connect |

The notes of a release say which of these is the case. They go by what is in the files, not by what was intended.

Add them under Settings, Secrets and variables, Actions, as **secrets**. None may ever be in the project itself; `.gitignore` keeps key files out.

| Secret | What it is |
|---|---|
| `YEK_KEYSTORE_BASE64` | The Android key file: `base64 -w0 yek.jks`. How to make one is in [Phone apps](BUILD-MOBILE.md#for-google-play). **Keep a copy of the file and the passwords somewhere safe.** Lost, the app can never be updated again. |
| `YEK_KEYSTORE_PASSWORD`, `YEK_KEY_ALIAS`, `YEK_KEY_PASSWORD` | Its passwords and the name of the key |
| `WINDOWS_CERTIFICATE` | A code signing certificate with its key as `.pfx`, in base64: `[Convert]::ToBase64String([IO.File]::ReadAllBytes('yek.pfx'))` |
| `WINDOWS_CERTIFICATE_PASSWORD` | Its password |
| `APPLE_CERTIFICATE` | A *Developer ID Application* certificate as `.p12`, in base64: `base64 -i yek.p12` |
| `APPLE_CERTIFICATE_PASSWORD` | Its password |
| `APPLE_SIGNING_IDENTITY` | Its full name, as `security find-identity -v -p codesigning` shows it |
| `APPLE_API_KEY_P8`, `APPLE_API_KEY`, `APPLE_API_ISSUER` | A key from App Store Connect, Users and Access, Integrations: the text of the `.p8` file, its ID, and the issuer ID. Apple checks ("notarises") the Mac app with it, and the iPhone app is signed with it. |
| `APPLE_TEAM_ID` | Your team, for the iPhone app |

Many new Windows certificates come on a hardware token or in a cloud service and cannot be exported as `.pfx`. For those replace the step *Read the certificate* with the `signCommand` of [Tauri's guide](https://v2.tauri.app/distribute/sign/windows/#custom-sign-command).

As a repository **variable** you can set `SERVER_URL`, the address of your online server. It is built into the apps.

## Building a package by hand

[Desktop apps](BUILD-DESKTOP.md) and [Phone apps](BUILD-MOBILE.md) say what each system needs. Then, for example on Linux:

```sh
npm run build -w @yek/desktop
npm run release -- pack linux-x64 apps/desktop/src-tauri/target/release/bundle      # puts the named files into release/
npm run release -- notes                                                            # notes and checksums for what is there
```

`FORMATS=deb,rpm` in front packs only some of the formats.

## After the first start under the new name

The ids of the apps are `com.yekarena.app` (Android, iOS) and `com.yekarena.desktop`. They replaced ids from before the name YEK! Arena while no version had been published, so nobody had to lose an installation. **Never change them again**: a changed id is a different app to every phone. The same goes for `upgradeCode` in `tauri.conf.json`, by which Windows recognises an older `.msi`.

What moves over from the test versions, and what cannot, is in the [changelog](../CHANGELOG.md).

Before a public release you also need things that nobody can make up for you: the name of the publisher as Google, Apple and Microsoft want it, a contact address, and a privacy statement. The project contains none of them.

## If it goes wrong

| What you see | Why |
|---|---|
| "the tag is v1.1.0, but package.json says 1.0.0" | The version was not raised before tagging. Delete the tag, run `version`, tag again. |
| "CHANGELOG.md has no section" | Write one. |
| "is for x64, not for arm64" | The build ignored `--target`. Do not rename the file; fix the build. |
| "the package says arm64, but the program in it is x64" | The same, inside a `.deb` or `.rpm`. |
| "Expected one .msi, found 2" | An older build is still in the folder. Delete `bundle` and build again. |
| `linuxdeploy` fails | AppImages cannot run without FUSE: set `APPIMAGE_EXTRACT_AND_RUN=1`. They cannot be made for another processor, so ARM needs an ARM machine. |
| The `.msi` step fails | It needs the Windows feature *VBSCRIPT*, which newer versions of Windows may leave out. |
| Notarising fails | The certificate has to be a *Developer ID Application* one, not *Apple Development*. |
| The Windows library runs out of memory | It needs over 2 GB to compile. |
