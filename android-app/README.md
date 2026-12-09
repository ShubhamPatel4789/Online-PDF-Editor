# PDF Editor — Android app

Native Android WebView app (package `com.shubhampatel.pdfeditor`) bundling the
PDF Editor web app and its JavaScript libraries, so it works fully offline.

## Build locally

Requires JDK 17 and Android SDK platform 34 + build-tools 34.0.0.

```sh
export JAVA_HOME=/path/to/jdk17
export ANDROID_HOME=/path/to/android-sdk
./android-app/build-apk.sh
```

Output: `android-app/build/PDF-Editor.apk`.

Signing: if `android-app/release.jks` exists (with `KEYSTORE_PASSWORD`,
`KEY_ALIAS`, `KEY_PASSWORD` env vars, defaults `pdfeditor`/`pdfeditor`), the APK
is release-signed with it. Otherwise the script generates a throwaway keystore
for that build — fine for sideloading, but keep a permanent keystore if you
want updates to install over previous versions. Never commit the keystore.

## GitHub Actions

`.github/workflows/build-apk.yml` builds the APK on manual dispatch or a
`v*` tag and publishes it as a GitHub Release asset:
https://github.com/ShubhamPatel4789/Online-PDF-Editor/releases
