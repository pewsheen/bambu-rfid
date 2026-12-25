# Bambu RFID Studio

Bambu RFID Studio turns [`queengooborg/Bambu-Lab-RFID-Library`](https://github.com/queengooborg/Bambu-Lab-RFID-Library) into a validated, offline Bambu Lab filament RFID catalog (`281` unique filaments, `397` variants, `1,365` verified UIDs) with **real-time interactive 3D filament spools** (unrestricted 360°/720°+ free-orbit rotation), **iPhone Duo** foldable support, and **Chameleon Ultra** reader/writer/emulator control.

It ships as a **zero-expiration PWA (`src/`)** with **Three.js / WebGL 3D spools**, **iPhone Duo** responsive split/stack viewports (`466×678` folded, `890×626` unfolded), USB Serial & Web Bluetooth (Mac/PC Chrome/Edge, Android Chrome, iOS Bluefy), and an App Store **Chameleon Ultra GUI** export workflow for iOS Safari.

---

## Using on iOS (No Sideloading, Never Expires)

Stock iOS Safari blocks Web Bluetooth and Web Serial, and CoreNFC does not support MIFARE Classic. Here are the two zero-cost, never-expiring PWA options:

| Option | Cost | Expiration | iOS Bluetooth | Best For |
| --- | --- | --- | --- | --- |
| **PWA (Safari) + Chameleon Ultra GUI** | **$0** | **Never expires** | App Store **Chameleon Ultra GUI** | **Zero sideloading, zero signing, real Safari Home Screen PWA** |
| **PWA via Bluefy** | **$0** | **Never expires** | Works inside **Bluefy** browser | One-tap in-browser BLE on iOS; also works on Mac/PC via USB |

### Using PWA (Safari) + App Store Chameleon Ultra GUI

1. Open Bambu RFID Studio in **iOS Safari** (optionally **Share → Add to Home Screen**).
2. Select any filament and tap **Save for Chameleon GUI (.json)** → **Save to Files**. The exported `.json` uses Chameleon Ultra GUI's native `CardSave` format with the filament name, swatch color, UID, SAK, and ATQA already filled in.
3. Open **[Chameleon Ultra GUI](https://apps.apple.com/app/chameleon-ultra-gui/id6462919364)** (free on the App Store) → **Saved Cards** → **`+`** → pick the `.json` file, then **Write to Tag** (use **FUID** for Bambu AMS) or load it into an **Emulator Slot**.

---

## iPhone Duo Support

- **Folded Outer Display (`466×678`):** Single-column compact layout with safe-area-aware header controls and bottom-sheet inspector.
- **Unfolded Inner Display (`890×626` / `951×669`):** Dual-pane split with independent scrolling, a draggable resize handle, and a collapsible inspector (collapsed by default to maximize search results) that stays clear of the fold crease.

---

## Real-Time 3D Filament Spool

The **WebGL (Three.js)** viewer in `src/components/Spool3D.tsx` procedurally renders a Bambu-style reusable spool:
- **Light-gray molded PC/ABS perforated reusable spool** with micro-grain texture, a dense 3D rounded-square hole grid (true hole-wall depth and raised orthogonal inner waffle ribs), and a chamfered outer rim with cut-through anchor holes (2 at 12 o'clock, 2 at 6 o'clock).
- **Kraft cardboard inner core tube** with helical spiral seams and matte paper grain.
- **3D single-start helical 1.75 mm filament threads** with a tucked tail routed through the top-right anchor hole and finish shaders matched to the filament subtype (`Silk` glossy metallic, `Matte`/`ABS`/`ASA`/`TPU` velvety matte, `-CF`/`-GF` speckled fiber, `Sparkle`/`Galaxy` metallic flecks, `Translucent`/`Clear` transparency, and smooth **dual-color gradient** wraps).
- **Interactive RFID placement guide mode** (via the in-app **Guide** button) featuring `Core Exposed`, `Cutaway`, and `Full Spool` views, 1 vs 2 tag toggles, 18 / 25 / 30 mm tag sizes, target & no-go zone rings, and camera focus presets.
- **Unrestricted free-orbit quaternion trackball** — drag continuously past 360° / 720°+ in any direction (including end-over-end past the poles with zero gimbal lock), pinch/scroll to zoom, and double-tap/double-click to reset.

---

## Running Locally

```bash
npm install
npm run dev      # dev server
npm test         # 8 unit & library integrity tests
npm run build    # production PWA build into dist/
```

Web Serial (USB) and Web Bluetooth require `https://` or `http://localhost`.

---

## Syncing the Filament Library

`public/library/` is automatically tracked against [`queengooborg/Bambu-Lab-RFID-Library`](https://github.com/queengooborg/Bambu-Lab-RFID-Library) via `.github/workflows/sync-library.yml`:
- Runs **daily at 04:17 UTC** and supports manual **`workflow_dispatch`** (with an optional `force` rebuild input).
- Rebuilds `public/library/`, runs `npm test` and `npm run build`, and auto-commits updates directly to `main`, which triggers the Cloudflare Workers deploy.

To check or sync locally:

```bash
npm run check-library   # check if local catalog matches upstream
npm run sync-library    # fetch upstream & rebuild public/library/
# or specify a local checkout:
node scripts/build-library.mjs /path/to/Bambu-Lab-RFID-Library
```

---

## Tools & Accessories

- **Chameleon Ultra *(or DevKit)*** — Required for reading and writing tags in this app.
  > **Warning: NOT Chameleon Lite.** The Lite omits the **NXP MFRC522** HF reader/writer chip and is **emulator-only** — it cannot read or write HF tags.
  - **HF antenna side:** Place blank tags on the **front / LED side** (the side with the 8 slot LEDs and A/B buttons). The back side houses the **125 kHz LF** antenna only.
- **Blank HF 13.56 MHz MIFARE Classic 1K tags** — **FUID** (recommended) or **UFUID**.
  > **Warning:** Do **NOT** buy **NTAG213/215/216** stickers (*Bambu Store's own adhesive NFC tag is 25 mm NTAG215 — incompatible!*) and do **NOT** buy **125 kHz LF** tags (EM4100 / T5577).
- **USB-C data cable** — Charge-only cables will not enumerate; **USB-A-to-USB-C** is safest because some Chameleon clones fail with C-to-C cables.
- **Optional printable tag holders / adapters** *(no glue on spools)* and **ferrite anti-metal tags** *(for metal or conductive spools)*:
  - [Bambu Lab Spool RFID Adapter](https://makerworld.com/en/models/1213470-bambu-lab-spool-rfid-adapter)
  - [Kingroon RFID Spool Adapter](https://makerworld.com/en/models/664303-kingroon-rfid-spool-adapter-reuse-bambu-rfid-chips)
  - [SUNLU Gen 3 RFID Tag Holder](https://makerworld.com/en/models/1593921-rfid-tag-holder-for-new-sunlu-gen-3-spool)
  - [Bambu Lab AMS Lite RFID Tag Holder](https://makerworld.com/en/models/696578-bambu-lab-ams-lite-rfid-tag-holder)
  - [High Performance Spool Desiccant Container Holder](https://makerworld.com/en/models/1193993-high-performance-spool-desiccant-container-holder)
- **Alternative hardware:** **Proxmark3 Easy** (512K, Iceman v4.18994+ — full sealing, recovery, and unbricking), **Flipper Zero** (reads/writes FUID & CUID via `bambu-rfid-flipper`, *cannot seal UFUID*), or **ACR122U** (PC/SC USB reader/writer for desktop scripts).

---

## Tag Specs, Sizes & Compatibility

**Bambu Lab tag spec:** `13.56 MHz` ISO/IEC 14443-3A · MIFARE Classic 1K compatible (`FM11RF08S` on genuine spools) · 4-byte UID · `ATQA 04 00` · `SAK 0x08` · 1,024 bytes (16 sectors / 64 blocks) · per-tag HKDF-SHA256 derived Sector A/B keys + 2048-bit RSA signature (modifying even 1 byte breaks validation — only **exact clones** work).

| Tag Type | AMS Status | Notes |
| --- | --- | --- |
| **FUID (Write-Once UID)** | **Recommended** | Block 0 is writable once then permanently locks, so the AMS Block 0 write attempt fails just like on a genuine spool. Works on AMS, AMS 2 Pro, and AMS Lite with no extra seal step. |
| **UFUID (Sealable UID)** | **Seal before AMS** | Acts as Gen1a until sealed with the double-confirmed **Seal UFUID** sequence (`0x40`, `0x43`, `0xE1 0x00`, `0x85 0x00…08`). Flipper Zero cannot seal UFUID. |
| **Gen4 / Ultimate (GDM / USCUID)** | **Advanced** | Works only if permanently fused, direct-write is disabled, and the backdoor password is randomized; pricier and scarce as thin stickers. |
| **Gen2 / CUID** | **Risky** | After validating a dump, AMS writes to Block 0; most CUID batches ignore Sector 0 ACLs and get overwritten with invalid garbage (bricked for AMS unless recovered on a Proxmark3). |
| **Gen1a (UID)** | **Incompatible** | Answers the AMS magic wakeup command (`0x40`) and is ignored. |
| **NTAG213/215/216 & 125 kHz LF** | **Incompatible** | Wrong protocol or frequency (including Bambu Store's own 25 mm NTAG215 adhesive tag). |
| **Emulator Slot mode** | **Built-in testing** | Loads a tag into Chameleon Ultra HF Slots 1–8 for testing without blank tags. |

**Chameleon Ultra FUID & UFUID support (This PWA vs App Store Chameleon Ultra GUI):**

| Tag Type | Chameleon Ultra Hardware | This PWA (Direct USB / BLE) | App Store Chameleon Ultra GUI (iOS `.json` flow) |
| --- | --- | --- | --- |
| **FUID** *(recommended)* | **Yes** | **Full support** — FUID-safe write order (data blocks → Block 0 → Sector 0 trailer `87878769` last) + 64-block verify | **Supported** via Gen2 write *(see caveat below)* |
| **UFUID** | **Yes** | **Full support** — backdoor write + 64-block verify + **built-in Seal** | **Write only** (Gen1 backdoor) — no built-in Seal button |

> **Chameleon Ultra GUI caveats:**
> - **FUID / Gen2 write ordering:** Upstream issue [`GameTec-live/ChameleonUltraGUI#984`](https://github.com/GameTec-live/ChameleonUltraGUI/issues/984) notes its Gen2 writer may apply restrictive sector trailers before data blocks (with verification audits open in [`#982`](https://github.com/GameTec-live/ChameleonUltraGUI/issues/982) / [`#985`](https://github.com/GameTec-live/ChameleonUltraGUI/issues/985)). Writing directly from this PWA (Mac/PC Chrome/Edge, Android Chrome, or iOS **Bluefy**) is safer for one-shot **FUID** tags; test 1 tag first if using the GUI app.
> - **UFUID sealing:** Chameleon Ultra GUI has no documented Seal button — seal the tag afterward via this PWA, Chameleon CLI raw commands, or a Proxmark3 before inserting into a Bambu AMS.

**Tag sizes & form factors:**
- **25 mm thin round sticker / wet inlay (`~0.75 mm` or thinner) — Recommended sweet spot.** Fits flat against the cardboard core / inner flange without rubbing and matches most printed adapters.
- **18–19 mm coil** — Matches genuine Bambu factory inlays; smaller coils have slightly shorter coupling range.
- **30 mm round sticker** — Works if your spool flange has flat clearance around the hub.
- **Rigid coin tags** — Durable and reusable via tape or printed holder, but thicker (verify flange clearance).
- **Bare coils** — Can be finicky on flat readers; **ferrite-backed anti-metal tags** (`~0.5 mm` ferrite sheet) are required when mounting on metal or conductive spools.

---

## Where to Attach the RFID Tag

Open the in-app **Guide** button to inspect tag placement on the interactive 3D spool viewer (`Core Exposed`, `Cutaway`, and `Full Spool` views).

- **Factory location:** Genuine reusable plastic spools contain **no RFID chip** — both factory tags are glued to the **cardboard refill core**, sitting flat against the left and right inner flange faces.
- **Bambu reusable spool dimensions:** **`200 mm OD × 67 mm W × 55 mm ID`** *(community-measured inner cavity `~60 mm`, flange thickness `~3.5 mm`/side, cardboard refill core `~82 mm ID / ~87–89 mm OD`)*.
- **Target spot:** Stick your tag **flat on the inner flange face hugging the cardboard core**, centered at **`~52–60 mm` radius** (`~54.7 mm` measured on a real Bambu spool, or **`~27.2 mm` outward from the 55 mm bore edge**). Keep total plastic/cardboard between the tag and the outer flange face **`≤ 4 mm`**.
- **1 vs 2 tags:**
  - **2 tags (slot-agnostic):** One tag on each **opposite** flange face — **never** place two tags on the same face (it doubles rotation counting for remaining-filament estimation).
  - **1 tag (orientation matters):** **AMS / AMS 2 Pro Slots 1 & 3 → Right side, Slots 2 & 4 → Left side** · **AMS Lite → Inward toward housing**.
- **What NOT to do:**
  - **Never** stick tags on the **outer driving rim** — AMS / AMS 2 Pro rollers crush or peel them, and the reader coils sit near the hub (`~50–60 mm` radius), out of range of the 100 mm outer rim.
  - **Never** stick plain inlays directly onto **metal or conductive spools** — eddy currents detune 13.56 MHz inductive coupling; use a ferrite anti-metal tag or a non-metallic printed spacer/holder.