# Notarizing Bob the Notchling

Today's DMG is signed with a local, self-signed identity, so macOS blocks it the first time and people
must right-click › Open (or `xattr -dr com.apple.quarantine`). A notarized build opens with a double-click.
`scripts/package.sh` already has the path; it needs three things from Apple.

## What's needed

1. **An Apple Developer Program membership** (USD 99 a year, https://developer.apple.com/programs/).
2. **A "Developer ID Application" certificate** in the login keychain. Create it in Xcode › Settings ›
   Accounts › Manage Certificates › + › Developer ID Application (or on developer.apple.com, from a CSR made
   in Keychain Access). Check it's there:

   ```bash
   security find-identity -v -p codesigning | grep "Developer ID Application"
   ```

3. **A notarytool keychain profile**, made once with an app-specific password (https://account.apple.com ›
   Sign-In and Security › App-Specific Passwords) and your Team ID:

   ```bash
   xcrun notarytool store-credentials bob-notary --apple-id you@example.com --team-id TEAMID
   ```

## Build, sign, notarize, staple

```bash
BOB_SIGN_IDENTITY="Developer ID Application: Your Name (TEAMID)" BOB_NOTARY_PROFILE=bob-notary npm run package -- --dmg
```

With `BOB_SIGN_IDENTITY` set, the script:

- signs every native binary in `Resources/app` (the `native/` helper `bob-hands`, onnxruntime, sharp/libvips,
  and the other `.node` addons), then the app and its Electron helpers, all with `--options runtime --timestamp`
  and [`scripts/entitlements.plist`](../scripts/entitlements.plist):
  - `cs.allow-jit` and `cs.allow-unsigned-executable-memory` for V8,
  - `cs.disable-library-validation` so Electron's Node loads the `.node` addons,
  - `device.audio-input` for the microphone (talking, dictation),
  - `automation.apple-events` for Music, Calendar and opening apps.

  Accessibility and Screen Recording have no entitlement: macOS asks the user, as today.

With `BOB_NOTARY_PROFILE` too (and `--dmg`), it signs the DMG, runs `xcrun notarytool submit --wait`,
`xcrun stapler staple`, and checks the result with `spctl`. If Apple rejects it, read why with
`xcrun notarytool log <submission-id> --keychain-profile bob-notary`.

Without either variable the build is the same local one as before.

## After the first notarized release

- Drop the right-click › Open step from the README, the site and the Homebrew cask's caveats.
- Bob's permissions are tied to the signing identity: people who used the self-signed build grant
  Microphone, Accessibility and Screen Recording once more.
- The update check in `electron/main.mjs` could then install updates itself (Squirrel needs a Developer ID).
