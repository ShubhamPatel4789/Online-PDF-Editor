# PDF Editor — iOS app

Native iOS WKWebView app (bundle ID `com.shubhampatel.pdfeditor`) bundling the
PDF Editor web app and its JavaScript libraries for offline use. Full-screen,
file picker for PDF/image/certificate inputs, and a native save/share sheet for
exported PDFs.

## Build

```sh
./ios-app/prepare-web.sh   # copies web app + libraries into ios-app/WebAssets
open ios-app/PDFEditor.xcodeproj
```

In Xcode: select the PDFEditor target → Signing & Capabilities → choose your
Apple ID/team → run on your iPhone.

## Installing — Apple signing is required

Unlike Android, iOS does not allow installing unsigned apps. Options:

- **Free Apple ID:** sign in Xcode and run on your own iPhone (app expires
  after 7 days, then re-run from Xcode).
- **Paid Apple Developer account ($99/year):** TestFlight or App Store
  distribution, 1-year signing.

`.github/workflows/build-ios.yml` builds an **unsigned** IPA on macOS as a
compile check / starting point for re-signing; it will not install as-is.
