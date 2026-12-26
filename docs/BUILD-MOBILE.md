# Phone apps

The app is the web client in a native shell (Capacitor 7) plus our own plugin for local games. Android 7 or newer, iOS 14 or newer.

Set the address of your online server for the build if you have one:

```sh
export VITE_SERVER_URL=https://play.example.com
```

## Android

You need a JDK 21 and the Android SDK with platform 36 (Android Studio installs both). Set `ANDROID_HOME`.

```sh
npm install
npm run android -w @yek/mobile
adb install apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

To work on it in Android Studio: `npm run sync:android -w @yek/mobile`, then `npm run open:android -w @yek/mobile`.

### For Google Play

Create a key once and keep it safe. Without it the app can never be updated.

```sh
keytool -genkeypair -v -keystore yek.jks -alias yek -keyalg RSA -keysize 4096 -validity 10000
```

Write `apps/mobile/android/keystore.properties` (git ignores it), or set `YEK_KEYSTORE`, `YEK_KEYSTORE_PASSWORD`, `YEK_KEY_ALIAS` and `YEK_KEY_PASSWORD`:

```
storeFile=/path/to/yek.jks
storePassword=...
keyAlias=yek
keyPassword=...
```

Raise the version for every upload ([Releasing](RELEASE.md#versions)); `versionCode` follows from it. Then run `./gradlew bundleRelease` in `apps/mobile/android` and upload `app/build/outputs/bundle/release/app-release.aab`. The release workflow does all of this if it has the key.

The app has no compiled code of its own, so one package serves `arm64-v8a`, `armeabi-v7a` and `x86_64`.

## iOS

You need a Mac with Xcode 16 and CocoaPods.

```sh
npm install
npm run sync -w @yek/mobile
npm run open:ios -w @yek/mobile
```

Choose your team under Signing & Capabilities, then run on a device. Local games need a real iPhone or iPad: on first use iOS asks for permission to use the local network.

**This part has never been compiled with Apple's tools**, because the project was made on Linux. There, the Swift 6.1 compiler accepted both files against hand-written declarations of the Apple functions they use, which finds slips in our code but not wrong assumptions about Apple's. `Relay.swift` and `YekLanPlugin.swift` follow the same protocol as the Android and desktop relays, which are tested. The `ios` job in `.github/workflows/release.yml` compiles it on a Mac; run that first and expect small corrections.

## What the plugin does

| | Android | iOS |
|---|---|---|
| Hosting while the screen is off or another app is open | Yes, with a notification while it lasts | About half a minute, then the game waits until the app is opened again |
| Finding games | mDNS (JmDNS), with the Wi-Fi multicast lock | Bonjour (`NWBrowser`) |
| Invitation links | `yekarena://join/CODE` | `yekarena://join/CODE` |
| Turn reminders | Notification when the app is in the background | The same |

Phones that share their own hotspot can host for the others on it.

## Try this on real devices before a release

The tests cannot replace it (see [TESTING.md](TESTING.md)):

1. Android hosts, iPhone joins by discovery, then by code. Then the other way round.
2. A computer hosts and both phones join.
3. Lock the hosting Android phone for five minutes during a match.
4. Switch a guest's Wi-Fi off and on during a match.
5. Rotate the phone during a match, and use the Android back gesture on every screen.
