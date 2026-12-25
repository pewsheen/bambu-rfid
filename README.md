# Bambu RFID Studio

Bambu RFID Studio turns [`queengooborg/Bambu-Lab-RFID-Library`](https://github.com/queengooborg/Bambu-Lab-RFID-Library) into a validated, offline Bambu Lab filament RFID catalog (`281` unique filaments, `397` variants, `1,365` verified UIDs) with **real-time interactive 3D filament spools** (unrestricted 360°/720°+ free-orbit rotation), **iPhone Duo** foldable support, and **Chameleon Ultra** reader/writer/emulator control.

The repo now ships **both**:

1. **Native iOS App (`ios/`)** — SwiftUI + **CoreBluetooth** (direct BLE, no Bluefy needed) + native **SceneKit 3D spools** + **iPhone Duo (`iOS 27.1`)** foldable `ArrangementView(.split)` and vertical toolbar support.
2. **Zero-Expiration PWA (`src/`)** — Runs in browsers with **Three.js / WebGL 3D spools**, **iPhone Duo** responsive split/stack viewports (`466×678` folded, `890×626` unfolded), USB Serial & Web Bluetooth (Mac/PC Chrome/Edge, Android Chrome, iOS Bluefy).

Both share the exact same generated library in `public/library/`.

---

## Avoiding the $99/yr Apple Developer Account Expiration

Apple requires **free Apple ID** native app signatures to expire every **7 days** (up to **3** active sideloaded apps). Here are the ways to run Bambu RFID Studio on iOS without surprises:

| Option | Cost | Expiration | iOS Bluetooth | Best For |
| --- | --- | --- | --- | --- |
| **PWA (Safari) + Chameleon Ultra GUI** | **$0** | **Never expires** | App Store **Chameleon Ultra GUI** | **Zero sideloading, zero signing, real Safari Home Screen PWA** |
| **Native iOS App via SideStore** | **$0** | Auto-refreshes every 7 days **on-device** (no computer needed after setup) | **Native CoreBluetooth** (works standalone) | Single-app iOS & **iPhone Duo** experience without paying $99/yr |
| **PWA via Bluefy** | **$0** | **Never expires** | Works inside **Bluefy** browser | One-tap in-browser BLE on iOS; also works on Mac/PC via USB |
| **Paid Apple Developer Program** | $99/yr | 1 year (or TestFlight/App Store) | Native CoreBluetooth | Unlimited apps & no 7-day refresh |

### Using PWA (Safari) + App Store Chameleon Ultra GUI (No Sideloading)

1. Open Bambu RFID Studio in **iOS Safari** (optionally **Share → Add to Home Screen**).
2. Select any filament and tap **Send to Chameleon GUI (.json)** → **Save to Files** (or share directly). The exported `.json` uses Chameleon Ultra GUI's native `CardSave` format with the filament name, swatch color, UID, SAK, and ATQA already filled in.
3. Open **[Chameleon Ultra GUI](https://apps.apple.com/app/chameleon-ultra-gui/id6462919364)** (free on the App Store) → **Saved Cards** → **`+`** → pick the `.json` file, then **Write to Tag** (use **FUID** for Bambu AMS) or load it into an **Emulator Slot**.

### Building the Native iOS App (Unsigned `.ipa` for SideStore / AltStore)

**Option 1 — No Mac needed (GitHub Actions):**
1. Push this repo to GitHub.
2. Run the **Build Unsigned iOS IPA (SideStore)** workflow in **Actions** (`.github/workflows/ios-ipa.yml`).
3. Download the `BambuRFIDStudio-unsigned-ipa` artifact and install it directly through **SideStore** (or AltStore 2.3+). SideStore uses a local VPN + Wi-Fi to silently renew the 7-day free-account signature on your iPhone.

**Option 2 — Local Mac + Xcode 27.1 (with iPhone Duo Simulator):**
```bash
brew install xcodegen
cd ios
xcodegen generate
open BambuRFIDStudio.xcodeproj
```
Choose your iPhone / **iPhone Duo** simulator (in Device Hub, test outer folded `466×678`, inner unfolded `890×626` / `951×669`, and book pose!).

> Note: Native Swift/SceneKit/CoreBluetooth code is included under `ios/` and uses `#if compiler(>=6.3)` / `@available(iOS 27.1, *)` guards so it compiles cleanly with iOS 27.1 Duo APIs (`ArrangementView(.split)`, `splitArrangementLayoutRatio(0.46)`, `.toolbarVerticalBehavior(.automatic)`) and falls back smoothly to `NavigationSplitView` on standard iPhones, iPads, and earlier SDKs.

---

## iPhone Duo Support

- **Folded Outer Display (`466×678 pt`):** Single-column compact layout with vertical-bar-friendly toolbar actions (`toolbarVerticalBehavior(.automatic)` + asymmetric safe-area inset handling).
- **Unfolded Inner Display (`890×626` / `951×669 pt`) & Book Pose:** Dual-pane split with the Filament Library on the left and the interactive 3D Spool + Chameleon Ultra Writer on the right, keeping buttons out of the central fold crease and preserving your selected filament and live BLE connection across fold/unfold transitions.

---

## Real-Time 3D Filament Spool

Both the **WebGL (Three.js)** viewer in `src/components/Spool3D.tsx` and the **native SceneKit** viewer in `ios/BambuRFIDStudio/Views/SpoolSceneView.swift` procedurally generate Bambu-style reusable spools with:
- Molded dark ABS beveled flanges with 6 viewing windows exposing the filament wound inside, plus a kraft cardboard inner core tube.
- 96-strand helical bump/normal ridges and finish shaders automatically matched to the filament subtype (`Silk` glossy metallic, `Matte`/`ABS`/`ASA`/`TPU` velvety matte, `-CF`/`-GF` speckled fiber, `Sparkle`/`Galaxy` metallic flecks, `Translucent`/`Clear` transparency, and smooth **dual-color gradient** wraps).
- **Unrestricted free-orbit quaternion trackball** — drag continuously past 360° / 720°+ in any direction (including end-over-end past the poles with zero gimbal lock), pinch/scroll to zoom, and double-tap/double-click to reset.

---

## Running the Web / PWA Version Locally

```bash
npm install
npm run dev      # dev server
npm test         # 7 unit & library integrity tests
npm run build    # production PWA build into dist/
```

Web Serial (USB) and Web Bluetooth require `https://` or `http://localhost`.

## Syncing the Filament Library

Rebuild `public/library/` (shared by both the PWA and native iOS app) from [`queengooborg/Bambu-Lab-RFID-Library`](https://github.com/queengooborg/Bambu-Lab-RFID-Library):

```bash
npm run sync-library
# or specify a local checkout:
node scripts/build-library.mjs /path/to/Bambu-Lab-RFID-Library
```

## Compatible RFID Tags for Bambu AMS

- **FUID (Write-Once UID)** — **Recommended.** Block 0 locks after writing the UID once so the Bambu AMS cannot overwrite it.
- **UFUID (Sealable UID)** — Works after running the double-confirmed **Seal UFUID** sequence (`0x40`, `0x43`, `0xE1 0x00`, `0x85 0x00...08`).
- **Gen2 (CUID)** — Inconsistent on current AMS firmware because Block 0 remains writable.
- **Gen1a (UID)** — Rejected by Bambu AMS (answers `0x40`).
- **Emulator Slot mode** — Loads a tag into Chameleon Ultra HF Slots 1–8 for testing without blank tags.