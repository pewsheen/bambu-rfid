import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Cable,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  GitCommitHorizontal,
  Info,
  Layers,
  Radio,
  RefreshCw,
  Ruler,
  ShieldAlert,
  Smartphone,
  Wrench,
  XCircle,
} from 'lucide-react'
import type { LibraryCatalog } from '../types'
import { Spool3D, type SpoolGuideConfig } from './Spool3D'

interface GuideViewProps {
  catalog: LibraryCatalog | null
  theme: 'light' | 'dark'
  onBack: () => void
}

type FocusTarget = NonNullable<SpoolGuideConfig['focusPreset']>['target']

interface SourceItem {
  label: string
  category: string
  url: string
}

const MAKERWORLD_ADAPTERS = [
  {
    name: 'Bambu Lab Spool RFID Adapter',
    note: '~45 mm ID clip + no-clip hub mount',
    url: 'https://makerworld.com/en/models/1213470-bambu-lab-spool-rfid-adapter',
  },
  {
    name: 'Kingroon RFID Spool Adapter',
    note: 'Reuse Bambu tags on Kingroon spools',
    url: 'https://makerworld.com/en/models/664303-kingroon-rfid-spool-adapter-reuse-bambu-rfid-chips',
  },
  {
    name: 'SUNLU Gen 3 RFID Tag Holder',
    note: 'Snap-in holder for Gen 3 spools',
    url: 'https://makerworld.com/en/models/1593921-rfid-tag-holder-for-new-sunlu-gen-3-spool',
  },
  {
    name: 'Bambu Lab AMS Lite RFID Tag Holder',
    note: 'Base ring mount for AMS Lite hubs',
    url: 'https://makerworld.com/en/models/696578-bambu-lab-ams-lite-rfid-tag-holder',
  },
  {
    name: 'Spool Desiccant Container Holder',
    note: 'Clip-in core desiccant + tag option',
    url: 'https://makerworld.com/en/models/1193993-high-performance-spool-desiccant-container-holder',
  },
]

const SOURCES: SourceItem[] = [
  {
    category: 'Tags & Crypto',
    label: 'queengooborg — Bambu-Lab-RFID-Tag-Guide (WriteTags.md)',
    url: 'https://github.com/queengooborg/Bambu-Lab-RFID-Tag-Guide/blob/main/docs/WriteTags.md',
  },
  {
    category: 'Tags & Crypto',
    label: 'Bambu Research Group — RFID-Tag-Guide README',
    url: 'https://github.com/Bambu-Research-Group/RFID-Tag-Guide/blob/main/README.md',
  },
  {
    category: 'Tags & Crypto',
    label: 'RFID-Tag-Guide Issue #41 (CUID / AMS 2 Pro Block 0)',
    url: 'https://github.com/Bambu-Research-Group/RFID-Tag-Guide/issues/41',
  },
  {
    category: 'Hardware & Apps',
    label: 'Chameleon Ultra Hardware Wiki (MFRC522 & antennas)',
    url: 'https://github.com/RfidResearchGroup/ChameleonUltra/wiki/hardware',
  },
  {
    category: 'Hardware & Apps',
    label: 'chameleon-ultra.js Web Library',
    url: 'https://taichunmin.idv.tw/chameleon-ultra.js/',
  },
  {
    category: 'Hardware & Apps',
    label: 'Chameleon Ultra GUI (iOS App Store)',
    url: 'https://apps.apple.com/us/app/chameleon-ultra-gui/id6462919364',
  },
  {
    category: 'Hardware & Apps',
    label: 'ChameleonUltraGUI #984 — Gen2 trailer write ordering',
    url: 'https://github.com/GameTec-live/ChameleonUltraGUI/issues/984',
  },
  {
    category: 'Hardware & Apps',
    label: 'ChameleonUltraGUI #982 — MIFARE Classic ACL & verify audit',
    url: 'https://github.com/GameTec-live/ChameleonUltraGUI/issues/982',
  },
  {
    category: 'Hardware & Apps',
    label: 'Bluefy Web BLE Browser (iOS App Store)',
    url: 'https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055',
  },
  {
    category: 'Hardware & Apps',
    label: 'bambu-rfid-flipper (Flipper Zero)',
    url: 'https://github.com/DanTheMan827/bambu-rfid-flipper',
  },
  {
    category: 'Hardware & Apps',
    label: 'bambu-snaptap README',
    url: 'https://github.com/PnutCN/bambu-snaptap/blob/main/README.md',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Wiki — Replace AMS Main Frame',
    url: 'https://wiki.bambulab.com/en/x1/maintenance/replace-the-ams-main-frame',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Wiki — AMS 2 Pro Intro & Mainboard',
    url: 'https://wiki.bambulab.com/en/ams-2-pro/manual/intro-and-connection-guide',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Wiki — AMS 2 Pro Mainboard Replacement',
    url: 'https://wiki.bambulab.com/en/ams-2-pro/maintenance/replace-mainboard',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Wiki — AMS lite Intro',
    url: 'https://wiki.bambulab.com/en/ams-lite/manual/intro-ams-lite',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Wiki — AMS 3H RFID Failure',
    url: 'https://wiki.bambulab.com/en/ams3h/troubleshooting/rfid-failure',
  },
  {
    category: 'AMS & Placement',
    label: 'Bambu Store — AMS HT RFID Coil (SAA059)',
    url: 'https://asia.store.bambulab.com/products/ams-ht-rfid-coil',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bambu Store — Reusable Spool (200 × 67 × 55 mm)',
    url: 'https://us.store.bambulab.com/products/bambu-reusable-spool',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bambu Store — AMS lite Supported Spools',
    url: 'https://us.store.bambulab.com/products/ams-lite',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bespok3d/material-tags (27.2 mm from bore edge)',
    url: 'https://github.com/Bespok3d/material-tags',
  },
  {
    category: 'Dimensions & Notes',
    label: 'OpenTag3D v2.004 Specification (60 mm radius)',
    url: 'https://opentag3d.info/spec.html',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bambu Forum — Spool Dimensions',
    url: 'https://forum.bambulab.com/t/bambu-spool-dimensions/123480',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bambu Forum — RFID Sticker Side',
    url: 'https://forum.bambulab.com/t/rfid-filament-sticker-which-side/58216',
  },
  {
    category: 'Dimensions & Notes',
    label: 'Bambu Forum — Two RFID Tags on a Refill',
    url: 'https://forum.bambulab.com/t/are-the-two-rfid-tags-on-a-refill-spool-different/192907',
  },
  {
    category: 'Dimensions & Notes',
    label: 'MakerWorld — Bambu Store NFC Tag (NTAG215) Check',
    url: 'https://makerworld.com/en/models/953706-nfc-tag-compatibility-bambu-lab-nfc-tag',
  },
  {
    category: 'Dimensions & Notes',
    label: 'SimplyPrint — All About Filament RFID',
    url: 'https://help.simplyprint.io/en/article/all-about-nfc-rfid-for-filament-spools-bambu-openprinttag-creality-qidi-anycubic-more-19luyni/',
  },
  {
    category: 'Dimensions & Notes',
    label: 'PrintFarm Tools — AMS Filament Tracking',
    url: 'https://www.printfarm.tools/blog/bambu-ams-filament-tracking',
  },
  {
    category: 'Dimensions & Notes',
    label: 'ELECO 2025 — NFC / Metal Ferrite Study (PDF)',
    url: 'http://www.eleco.org.tr/ELECO2025/Eleco2025-Papers/5.pdf',
  },
  {
    category: 'Dimensions & Notes',
    label: 'MDN — Navigator (Web Bluetooth / Web Serial)',
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/Navigator',
  },
]

const QUICK_NAV = [
  { id: 'guide-placement', label: '3D Placement' },
  { id: 'guide-tools', label: 'Tools' },
  { id: 'guide-compat', label: 'Tag Specs' },
  { id: 'guide-sizes', label: 'Sizes & Dims' },
  { id: 'guide-workflows', label: 'Workflows' },
  { id: 'guide-sync', label: 'Library Sync' },
  { id: 'guide-sources', label: 'Sources' },
]

export const GuideView: React.FC<GuideViewProps> = ({ catalog, theme, onBack }) => {
  const paneRef = useRef<HTMLElement | null>(null)

  // Interactive 3D placement explorer state
  const [viewMode, setViewMode] = useState<'full' | 'cutaway' | 'core'>('core')
  const [tagCount, setTagCount] = useState<1 | 2>(2)
  const [tagDiameterMm, setTagDiameterMm] = useState<18 | 25 | 30>(25)
  const [showZones, setShowZones] = useState(true)
  const [focusPreset, setFocusPreset] = useState<{ target: FocusTarget; nonce: number } | undefined>(undefined)
  const [activePreset, setActivePreset] = useState<FocusTarget>('hero')
  const [stageHeight, setStageHeight] = useState<number>(() => {
    if (typeof window === 'undefined') return 360
    if (window.innerWidth <= 560) return 300
    if (window.innerWidth >= 1120) return 420
    return 370
  })

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth <= 560) setStageHeight(300)
      else if (window.innerWidth >= 1120) setStageHeight(420)
      else setStageHeight(370)
    }
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const guideConfig: SpoolGuideConfig = useMemo(
    () => ({
      showTags: true,
      tagCount,
      tagDiameterMm,
      viewMode,
      showZones,
      focusPreset,
    }),
    [tagCount, tagDiameterMm, viewMode, showZones, focusPreset],
  )

  const handleFocusPreset = (target: FocusTarget) => {
    setActivePreset(target)
    setFocusPreset((prev) => ({ target, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const jumpTo = (id: string) => {
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const commitUrl = catalog ? `https://github.com/${catalog.sourceRepo}/commit/${catalog.sourceCommit}` : null
  const repoUrl = catalog
    ? `https://github.com/${catalog.sourceRepo}`
    : 'https://github.com/queengooborg/Bambu-Lab-RFID-Library'
  const commitDateShort = catalog?.sourceCommitDate ? catalog.sourceCommitDate.slice(0, 10) : null
  const generatedDateShort = catalog?.generatedAt ? catalog.generatedAt.slice(0, 10) : null

  return (
    <main ref={paneRef} className="guide-pane" data-theme={theme} aria-label="Hardware, Tags & Placement Guide">
      <div className="guide-container">
        {/* Top bar / Hero */}
        <section className="guide-hero">
          <div className="guide-hero-top">
            <button id="btn-guide-back" type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
              <ArrowLeft size={14} />
              <span>Back to Library</span>
            </button>

            <nav className="guide-quick-nav" aria-label="Guide sections">
              {QUICK_NAV.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="guide-jump-pill"
                  onClick={() => jumpTo(item.id)}
                >
                  {item.label}
                </button>
              ))}
            </nav>
          </div>

          <div className="guide-hero-body">
            <div className="guide-eyebrow">Interactive Reference</div>
            <h2 className="guide-title">Hardware, Tags &amp; Placement Guide</h2>
            <p className="guide-subtitle">
              Pick the right Chameleon hardware and blank 13.56 MHz MIFARE Classic 1K tags, inspect exact Bambu reusable
              spool placement in 3D, and follow verified platform workflows for AMS, AMS 2 Pro, and AMS Lite.
            </p>
          </div>
        </section>

        {/* Section 1: Interactive 3D Tag Placement Explorer */}
        <section id="guide-placement" className="guide-card guide-placement-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Layers size={18} className="guide-section-icon" />
              <h3>Interactive 3D Tag Placement Explorer</h3>
            </div>
            <p className="guide-section-desc">
              Spin the real-scale Bambu Lab reusable spool (200 mm OD × 67 mm W × 55 mm bore) to inspect where HF RFID
              inlays sit flat against the inner flange faces around the cardboard refill core.
            </p>
          </div>

          <div className="guide-explorer-grid">
            <div className="guide-spool-column">
              <div className="guide-spool-stage">
                <Spool3D
                  colors={['#00AE42']}
                  subtype="PLA Basic"
                  materialLabel="PLA Basic"
                  weightGrams={1000}
                  height={stageHeight}
                  autoRotateDefault={false}
                  guide={guideConfig}
                />
              </div>

              <div className="guide-preset-bar" role="group" aria-label="Camera focus presets">
                <span className="guide-control-inline-label">
                  <Eye size={13} />
                  <span>Camera</span>
                </span>
                {(
                  [
                    { id: 'hero', label: 'Hero' },
                    { id: 'inner-tag', label: 'Tag Spot' },
                    { id: 'side', label: 'Side Profile' },
                    { id: 'rim-warning', label: 'Rim Warning' },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`guide-pill-btn ${activePreset === preset.id ? 'active' : ''} ${
                      preset.id === 'rim-warning' ? 'danger-tint' : ''
                    }`}
                    aria-pressed={activePreset === preset.id}
                    onClick={() => handleFocusPreset(preset.id)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <p className="guide-stage-caption">
                {viewMode === 'full' && (
                  <>
                    <strong>Full Spool:</strong> Closed shell with subtle outer indicator ring showing where the hidden
                    tag sits inside. Switch to <strong>Core Exposed</strong> or <strong>Cutaway</strong> to inspect
                    the cardboard core &amp; inner flange face.
                  </>
                )}
                {viewMode === 'cutaway' && (
                  <>
                    <strong>Cutaway:</strong> Ghosted front flange &amp; translucent filament reveal the tag hugging
                    the cardboard core at <strong>~54.7 mm radius</strong>.
                  </>
                )}
                {viewMode === 'core' && (
                  <>
                    <strong>Core Exposed:</strong> Filament hidden and front flange ghosted so you can clearly inspect
                    {tagCount === 2 ? ' both opposite inner flange faces.' : ' the single inner flange face (+Z side).'}
                  </>
                )}
              </p>
            </div>

            <div className="guide-controls-column">
              <div className="guide-control-group">
                <div className="guide-control-label">View Mode</div>
                <div className="guide-pill-row" role="group" aria-label="Spool view mode">
                  {(
                    [
                      { id: 'core', label: 'Core Exposed' },
                      { id: 'cutaway', label: 'Cutaway' },
                      { id: 'full', label: 'Full Spool' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      className={`guide-pill-btn ${viewMode === mode.id ? 'active' : ''}`}
                      aria-pressed={viewMode === mode.id}
                      onClick={() => setViewMode(mode.id)}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="guide-control-group">
                <div className="guide-control-label">Tag Count</div>
                <div className="guide-pill-row" role="group" aria-label="Number of RFID tags">
                  <button
                    type="button"
                    className={`guide-pill-btn ${tagCount === 2 ? 'active' : ''}`}
                    aria-pressed={tagCount === 2}
                    onClick={() => setTagCount(2)}
                  >
                    2 Tags (Both Sides)
                  </button>
                  <button
                    type="button"
                    className={`guide-pill-btn ${tagCount === 1 ? 'active' : ''}`}
                    aria-pressed={tagCount === 1}
                    onClick={() => setTagCount(1)}
                  >
                    1 Tag (Single Side)
                  </button>
                </div>
              </div>

              <div className="guide-control-group">
                <div className="guide-control-label">Tag Diameter</div>
                <div className="guide-pill-row" role="group" aria-label="RFID tag diameter">
                  {(
                    [
                      { mm: 18, label: '18 mm (Factory)' },
                      { mm: 25, label: '25 mm (Recommended)' },
                      { mm: 30, label: '30 mm' },
                    ] as const
                  ).map((size) => (
                    <button
                      key={size.mm}
                      type="button"
                      className={`guide-pill-btn ${tagDiameterMm === size.mm ? 'active' : ''}`}
                      aria-pressed={tagDiameterMm === size.mm}
                      onClick={() => setTagDiameterMm(size.mm)}
                    >
                      {size.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="guide-zone-toggle">
                <input
                  type="checkbox"
                  checked={showZones}
                  onChange={(e) => setShowZones(e.target.checked)}
                />
                <span>Show target &amp; no-go zones</span>
              </label>

              {/* Placement Legend & Callouts */}
              <div className="guide-legend-list">
                <div className="guide-legend-item good">
                  <span className="guide-swatch-dot green" aria-hidden="true" />
                  <div>
                    <strong>Green Target Band (~52–60 mm radius)</strong>
                    <p>
                      ~25–32 mm outward from the 55 mm bore edge. Genuine factory center is measured at{' '}
                      <strong>~54.7 mm</strong> (~27.2 mm from bore edge; OpenTag3D v2.004 uses 60 mm). Keep total
                      plastic/cardboard between tag and outer face <strong>≤ 4 mm</strong>.
                    </p>
                  </div>
                </div>

                <div className="guide-legend-item bad">
                  <span className="guide-swatch-dot red" aria-hidden="true" />
                  <div>
                    <strong>Red Outer Rim — Do NOT Attach Here</strong>
                    <p>
                      AMS / AMS 2 Pro rollers drive the spool by its outer rim, crushing or peeling stickers and
                      shedding debris. Reader coils sit near the hub — out of range of the 100 mm rim.
                    </p>
                  </div>
                </div>

                <div className="guide-legend-item neutral">
                  <Radio size={15} className="guide-legend-icon info" aria-hidden="true" />
                  <div>
                    <strong>1 Tag vs 2 Tags &amp; Slot Orientation</strong>
                    <p>
                      <strong>2 tags</strong> (1 per <em>opposite</em> flange face — never 2 on the same side, which
                      doubles rotation count!) makes the spool slot-agnostic.
                    </p>
                    <p style={{ marginTop: 4 }}>
                      <strong>1 tag orientation:</strong> AMS / AMS 2 Pro <strong>Slots 1 &amp; 3 → Right side</strong>,{' '}
                      <strong>Slots 2 &amp; 4 → Left side</strong>. <strong>AMS Lite → Inward toward housing</strong>.
                    </p>
                  </div>
                </div>

                <div className="guide-legend-item neutral">
                  <Info size={15} className="guide-legend-icon muted" aria-hidden="true" />
                  <div>
                    <strong>Refill Cores &amp; Metal Spools</strong>
                    <p>
                      Reusable plastic spools contain <strong>no RFID chip</strong>; factory tags (~18–19 mm silver
                      spirals) are glued to the <strong>cardboard refill core</strong>. On metal or conductive
                      carbon-fiber spools, eddy currents detune 13.56 MHz — use{' '}
                      <strong>ferrite-backed anti-metal tags</strong> or a non-metallic printed spacer/holder.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Tools & Accessories Checklist */}
        <section id="guide-tools" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Wrench size={18} className="guide-section-icon" />
              <h3>Tools &amp; Accessories Checklist</h3>
            </div>
            <p className="guide-section-desc">
              Exact hardware required to clone, write, or emulate Bambu Lab filament tags safely without buying
              incompatible blanks or reader-less emulators.
            </p>
          </div>

          <div className="guide-cards-grid cols-2">
            <div className="guide-subcard">
              <div className="guide-subcard-head">
                <Cpu size={16} />
                <h4>Chameleon Ultra (or DevKit)</h4>
                <span className="guide-badge good">Required</span>
              </div>
              <p className="guide-copy">
                Includes the <strong>NXP MFRC522</strong> 13.56 MHz HF reader/writer chip and rechargeable LiPo
                battery so it can detect, read, write, seal, and emulate tags directly in this app.
              </p>
              <div className="inline-alert error" style={{ marginTop: 8 }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>NOT Chameleon Lite:</strong> Lite omits the MFRC522 HF reader/writer chip (smaller button
                  cell) and is <strong>emulator-only</strong> — it cannot read or write physical HF tags.
                </span>
              </div>
              <div className="inline-alert info" style={{ marginTop: 8 }}>
                <Radio size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>HF antenna side:</strong> Hold blank tags against the <strong>front / LED side</strong> (8
                  slot LEDs + A/B buttons). The back side (&ldquo;Chameleon Ultra&rdquo; text &amp; 4 screws) is{' '}
                  <strong>125 kHz LF only</strong>, separated by a ferrite pad.
                </span>
              </div>
            </div>

            <div className="guide-subcard">
              <div className="guide-subcard-head">
                <Radio size={16} />
                <h4>Blank HF 13.56 MHz Classic 1K Tags</h4>
                <span className="guide-badge good">FUID / UFUID</span>
              </div>
              <p className="guide-copy">
                Buy <strong>MIFARE Classic 1K FUID</strong> (write-once UID, recommended) or{' '}
                <strong>UFUID</strong> (sealable UID — must be sealed before AMS use).
              </p>
              <div className="inline-alert error" style={{ marginTop: 8 }}>
                <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>NOT NTAG213 / 215 / 216</strong> and <strong>NOT 125 kHz LF</strong> (EM4100 / T5577).{' '}
                  <em>Warning: Bambu Store&rsquo;s own adhesive NFC tag is 25 mm NTAG215 — incompatible with AMS!</em>
                </span>
              </div>
              <div className="guide-mini-item" style={{ marginTop: 10 }}>
                <Cable size={14} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                <span>
                  <strong>USB-C data cable:</strong> A <strong>USB-A-to-USB-C</strong> data cable is safest — some
                  clones fail C-to-C negotiation, and charge-only cables will not enumerate.
                </span>
              </div>
            </div>
          </div>

          <div className="guide-split-2" style={{ marginTop: 14 }}>
            <div className="guide-subcard subtle">
              <h4 className="guide-subhead">Optional: Printable Tag Holders &amp; Adapters</h4>
              <p className="guide-copy" style={{ marginBottom: 8 }}>
                Mount tags without gluing them to spools — ideal for cardboard cores, third-party spools, or reusable
                coins. For metal/conductive spools, pair with <strong>ferrite-backed anti-metal tags</strong>.
              </p>
              <ul className="guide-link-list">
                {MAKERWORLD_ADAPTERS.map((adapter) => (
                  <li key={adapter.url}>
                    <a href={adapter.url} target="_blank" rel="noreferrer">
                      <span>{adapter.name}</span>
                      <ExternalLink size={12} />
                    </a>
                    <span className="guide-link-note">{adapter.note}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="guide-subcard subtle">
              <h4 className="guide-subhead">Alternative Hardware</h4>
              <div className="guide-alt-list">
                <div className="guide-alt-item">
                  <strong>Proxmark3 Easy (512K, Iceman v4.18994+)</strong>
                  <span>Full diagnostics, sealing, recovery &amp; CUID unbricking (<code>hf 14a config --bcc ignore</code>).</span>
                </div>
                <div className="guide-alt-item">
                  <strong>Flipper Zero</strong>
                  <span>
                    Reads/writes FUID &amp; CUID via{' '}
                    <a href="https://github.com/DanTheMan827/bambu-rfid-flipper" target="_blank" rel="noreferrer">
                      bambu-rfid-flipper
                    </a>
                    ; <strong>cannot seal UFUID</strong>.
                  </span>
                </div>
                <div className="guide-alt-item">
                  <strong>ACR122U (PC/SC USB)</strong>
                  <span>Desktop reader/writer compatible with PC/SC scripts and desktop tools.</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Tag Specs & Compatibility Table */}
        <section id="guide-compat" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <ShieldAlert size={18} className="guide-section-icon" />
              <h3>Tag Specs &amp; Compatibility</h3>
            </div>
            <p className="guide-section-desc">
              Bambu Lab filament tags are signed 1K MIFARE Classic cards. Only exact clones of genuine dumps pass AMS
              validation.
            </p>
          </div>

          <div className="guide-spec-pills" aria-label="Bambu RFID tag specifications">
            <span className="code-chip">13.56 MHz · ISO/IEC 14443-3A</span>
            <span className="code-chip">MIFARE Classic 1K / 1,024 B</span>
            <span className="code-chip">64 blocks (16 × 4 × 16 B)</span>
            <span className="code-chip">4-byte UID</span>
            <span className="code-chip">ATQA 04 00 · SAK 0x08</span>
            <span className="code-chip">FM11RF08S genuine</span>
            <span className="code-chip">HKDF-SHA256 + RSA-2048</span>
          </div>

          <div className="guide-table-wrap">
            <table className="guide-table">
              <thead>
                <tr>
                  <th>Tag Type</th>
                  <th>Status</th>
                  <th>AMS / AMS 2 Pro / Lite Notes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>FUID</strong> <span className="guide-muted">(Write-Once UID / Gen4 FUID)</span>
                  </td>
                  <td>
                    <span className="guide-badge good">
                      <CheckCircle2 size={12} /> Recommended
                    </span>
                  </td>
                  <td>
                    Default UID <code>AA55C396</code>. Block 0 writes once then permanently locks — AMS Block 0 write
                    attempt fails just like a genuine spool. No seal step needed. One-shot &amp; rarer as thin stickers.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>UFUID</strong> <span className="guide-muted">(Sealable UID / Gen4 UFUID)</span>
                  </td>
                  <td>
                    <span className="guide-badge info">
                      <CheckCircle2 size={12} /> Works after Seal
                    </span>
                  </td>
                  <td>
                    Behaves like Gen1a until sealed (<code>40 → 43 → e100 → 8500…0008</code>).{' '}
                    <strong>Must be sealed</strong> before AMS use or AMS ignores it. Flipper Zero cannot seal UFUID —
                    seal with Chameleon Ultra or Proxmark3.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Gen4 / Ultimate</strong> <span className="guide-muted">(GDM / USCUID)</span>
                  </td>
                  <td>
                    <span className="guide-badge warn">
                      <AlertTriangle size={12} /> Advanced
                    </span>
                  </td>
                  <td>
                    Works only if permanently fused, direct-write disabled, and locked with a random backdoor password
                    (<code>F1</code> fuse alone leaves the backdoor open). Costlier and scarce in thin stickers.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Gen2 / CUID</strong> <span className="guide-muted">(Direct-write Block 0)</span>
                  </td>
                  <td>
                    <span className="guide-badge bad">
                      <AlertTriangle size={12} /> Risky / Often Bricks
                    </span>
                  </td>
                  <td>
                    Most batches ignore Sector 0 ACLs, letting AMS overwrite Block 0 with garbage (bad BCC). Quality
                    varies even within the same seller — verify Block 0 write-refusal before inserting in AMS.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Gen1a</strong> <span className="guide-muted">(Magic 0x40 backdoor)</span>
                  </td>
                  <td>
                    <span className="guide-badge bad">
                      <XCircle size={12} /> Incompatible
                    </span>
                  </td>
                  <td>
                    Responds to magic wakeup command <code>0x40</code>; AMS immediately flags it as a magic card and
                    ignores it.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>NTAG213 / 215 / 216 · 125 kHz LF</strong>
                  </td>
                  <td>
                    <span className="guide-badge bad">
                      <XCircle size={12} /> Incompatible
                    </span>
                  </td>
                  <td>
                    Wrong protocol or frequency (includes Bambu Store&rsquo;s 25 mm NTAG215 sticker and EM4100/T5577
                    LF cards).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <p className="guide-footnote">
            Note: <strong>Gen3 (APDU)</strong> is untested in <code>WriteTags.md</code> (requires permanent{' '}
            <code>90 FD 11 11 00</code> freeze per <code>bambu-rfid-flipper</code>). Avoid <strong>MF4</strong> tags
            (config aliases trailer bytes).
          </p>

          <div className="guide-cards-grid cols-2" style={{ marginTop: 12 }}>
            <div className="guide-callout warn">
              <div className="guide-callout-title">
                <AlertTriangle size={15} />
                <span>Why Gen2 / CUID Bricks</span>
              </div>
              <p>
                After validating a dump, the AMS attempts to write <strong>Block 0</strong> (read-only on genuine tags).
                Unprotected CUIDs accept the write and get corrupted with invalid bytes (e.g.{' '}
                <code>99640020000000003E000000F3630208</code>, bad BCC, on AMS 2 Pro fw <code>03.00.21.29</code>). You
                can recover bricked CUIDs on Proxmark3 with <code>hf 14a config --bcc ignore</code> and rewriting Block
                0 using the Sector 0 key.
              </p>
            </div>
            <div className="guide-callout info">
              <div className="guide-callout-title">
                <Info size={15} />
                <span>Why Custom Tags Can&rsquo;t Be Forged</span>
              </div>
              <p>
                Each tag derives unique Sector Key A &amp; B from its 4-byte UID via <strong>HKDF-SHA256</strong> (
                <code>RFID-A\0</code> / <code>RFID-B\0</code>), and Sectors 10–15 store a{' '}
                <strong>2048-bit RSA signature</strong> covering the contents. Changing even a single byte breaks AMS
                verification — only exact genuine clones are accepted.
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: Tag Size & Spool Dimensions */}
        <section id="guide-sizes" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Ruler size={18} className="guide-section-icon" />
              <h3>Tag Sizes &amp; Spool Dimensions</h3>
            </div>
            <p className="guide-section-desc">
              Form-factor guidance for reliable coupling inside tight spool cavities, plus verified Bambu Lab reusable
              spool measurements.
            </p>
          </div>

          <div className="guide-table-wrap">
            <table className="guide-table">
              <thead>
                <tr>
                  <th>Form Factor / Size</th>
                  <th>Fit</th>
                  <th>Practical Notes</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>18–19 mm Factory Inlay</strong>
                  </td>
                  <td>
                    <span className="guide-badge neutral">Factory</span>
                  </td>
                  <td>Circular silver spiral glued to genuine Bambu cardboard refill cores (~¾″ diameter).</td>
                </tr>
                <tr>
                  <td>
                    <strong>25 mm Thin Wet-Inlay / Sticker</strong>
                  </td>
                  <td>
                    <span className="guide-badge good">Sweet Spot</span>
                  </td>
                  <td>
                    <strong>~0.75 mm or thinner.</strong> Matches most printed holders, offers strong inductive coupling,
                    and sits flat on cardboard cores or inner flanges without rubbing.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>30 mm Flat Sticker / Inlay</strong>
                  </td>
                  <td>
                    <span className="guide-badge info">Good</span>
                  </td>
                  <td>Works well if flat inner flange space around the hub allows full clearance without bending.</td>
                </tr>
                <tr>
                  <td>
                    <strong>Rigid Coin Tag</strong> <span className="guide-muted">(ABS / PVC)</span>
                  </td>
                  <td>
                    <span className="guide-badge neutral">Reusable</span>
                  </td>
                  <td>
                    Durable when taped or clipped into a printed holder, but thicker — check total distance to outer
                    flange stays <strong>≤ 4 mm</strong>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>Bare Coil</strong> <span className="guide-muted">(No carrier)</span>
                  </td>
                  <td>
                    <span className="guide-badge warn">Finicky</span>
                  </td>
                  <td>Fragile and reduced coupling; some tiny coils need ~10 mm spacing from a Proxmark3 to read.</td>
                </tr>
                <tr>
                  <td>
                    <strong>Ferrite Anti-Metal Tag</strong>
                  </td>
                  <td>
                    <span className="guide-badge info">Metal Spools</span>
                  </td>
                  <td>
                    ~Penny-thick (~0.5 mm ferrite sheet). Blocks eddy-current detuning on metal or conductive
                    carbon-fiber spools (recovers ~70%+ coupling).
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <h4 className="guide-subhead" style={{ marginTop: 18, marginBottom: 10 }}>
            Bambu Lab Reusable Spool Dimensions
          </h4>
          <div className="guide-dims-grid">
            <div className="guide-dim-card">
              <span className="spec-key">Outer Diameter (OD)</span>
              <span className="guide-dim-val">200 mm</span>
              <span className="guide-dim-note">AMS / AMS 2 Pro: 197–202 mm (1 kg coil ≈ 195 mm)</span>
            </div>
            <div className="guide-dim-card">
              <span className="spec-key">Total Width</span>
              <span className="guide-dim-val">67 mm</span>
              <span className="guide-dim-note">250 g empty · AMS: 50–68 mm · Lite: 40–68 mm</span>
            </div>
            <div className="guide-dim-card">
              <span className="spec-key">Center Bore (ID)</span>
              <span className="guide-dim-val">55 mm</span>
              <span className="guide-dim-note">AMS Lite supported hub ID: 53–58 mm</span>
            </div>
            <div className="guide-dim-card">
              <span className="spec-key">Inner Cavity Width*</span>
              <span className="guide-dim-val">~60 mm</span>
              <span className="guide-dim-note">Community-measured across refill-compatible spools</span>
            </div>
            <div className="guide-dim-card">
              <span className="spec-key">Flange Thickness*</span>
              <span className="guide-dim-val">~3.5 mm</span>
              <span className="guide-dim-note">Community-derived: (67 − 60) / 2 per side</span>
            </div>
            <div className="guide-dim-card">
              <span className="spec-key">Cardboard Refill Core*</span>
              <span className="guide-dim-val">~82 / ~87–89 mm</span>
              <span className="guide-dim-note">ID ~82 mm · OD ~87–89 mm (community calipers)</span>
            </div>
          </div>
          <p className="guide-footnote">
            *Asterisked measurements are community-derived (not official Bambu CAD specs). Standard ABS (≤ 70 °C) and
            High-Temp <code>RSP002</code> ABS+PC (≤ 90 °C) share identical <code>200 × 67 × 55 mm</code> geometry. If a
            third-party spool has a deep hub recess (e.g. eSun&rsquo;s ~5 mm recess exceeds ≤ 4 mm), mount on the outer
            flange face or use a spacer/holder.
          </p>
        </section>

        {/* Section 5: Platform Workflows */}
        <section id="guide-workflows" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Smartphone size={18} className="guide-section-icon" />
              <h3>Platform Workflows</h3>
            </div>
            <p className="guide-section-desc">
              How to connect or export tags depending on your browser and operating system.
            </p>
          </div>

          <div className="guide-cards-grid cols-2">
            <div className="guide-workflow-card highlight">
              <div className="guide-subcard-head">
                <h4>iOS Safari + Chameleon Ultra GUI</h4>
                <span className="guide-badge good">Recommended on iOS</span>
              </div>
              <p className="guide-copy">
                Zero sideloading. Safari on iOS has no Web Bluetooth or Web Serial, so export the card JSON and import it
                into the App Store app:
              </p>
              <ol className="guide-step-list">
                <li>
                  Tap <strong>Save for Chameleon GUI (.json)</strong> → <strong>Save to Files</strong>.
                </li>
                <li>
                  Open{' '}
                  <a
                    href="https://apps.apple.com/us/app/chameleon-ultra-gui/id6462919364"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Chameleon Ultra GUI
                  </a>{' '}
                  from the App Store.
                </li>
                <li>
                  Go to <strong>Saved Cards</strong> → <strong>+</strong> and pick the saved <code>.json</code> file.
                </li>
                <li>
                  Choose <strong>Write to Tag</strong> (FUID) or load into an <strong>Emulator Slot</strong>.
                </li>
              </ol>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>Desktop Chrome / Edge</h4>
                <span className="guide-badge info">USB + BLE</span>
              </div>
              <p className="guide-copy">
                Supports both <strong>Web Serial (USB-C)</strong> and <strong>Web Bluetooth (BLE)</strong> directly in
                the browser on Windows and macOS.
              </p>
              <ul className="guide-bullet-list">
                <li>
                  <strong>USB-C (fastest):</strong> Use a USB-A-to-USB-C data cable for reliable serial enumeration.
                </li>
                <li>
                  <strong>Linux:</strong> USB Web Serial works out of the box; Web Bluetooth is flagged/limited.
                </li>
              </ul>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>Android Chrome / Samsung Internet</h4>
                <span className="guide-badge info">Native BLE</span>
              </div>
              <p className="guide-copy">
                Supports <strong>Web Bluetooth (BLE)</strong> natively with zero extra apps.
              </p>
              <ul className="guide-bullet-list">
                <li>Enable <strong>Location permission</strong> so Android allows BLE device scanning.</li>
                <li>
                  USB Web Serial is native in newer builds (Chrome 148+ / Samsung Internet 31+), else WebUSB fallback.
                </li>
              </ul>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>iOS Bluefy Browser</h4>
                <span className="guide-badge neutral">BLE Alternative</span>
              </div>
              <p className="guide-copy">
                Optional BLE-only browser alternative if you prefer connecting directly from iOS without exporting a{' '}
                <code>.json</code> file.
              </p>
              <ul className="guide-bullet-list">
                <li>
                  Open this PWA in{' '}
                  <a
                    href="https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Bluefy Web BLE Browser
                  </a>{' '}
                  (BLE only — no Web Serial).
                </li>
              </ul>
            </div>
          </div>

          <div className="guide-table-wrap" style={{ marginTop: 14 }}>
            <table className="guide-table">
              <thead>
                <tr>
                  <th>Tag Type</th>
                  <th>Chameleon Ultra Hardware</th>
                  <th>This PWA (Direct USB / BLE)</th>
                  <th>App Store Chameleon Ultra GUI (iOS .json)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>FUID</strong> <span className="guide-muted">(recommended)</span>
                  </td>
                  <td>
                    <span className="guide-badge good">
                      <CheckCircle2 size={12} /> Yes
                    </span>
                  </td>
                  <td>
                    <strong>Full support</strong> — writes data blocks → Block 0 → Sector 0 trailer{' '}
                    <code>87878769</code> last + 64-block verify.
                  </td>
                  <td>
                    <strong>Supported</strong> via Gen2 write <span className="guide-muted">(see caveat below)</span>.
                  </td>
                </tr>
                <tr>
                  <td>
                    <strong>UFUID</strong> <span className="guide-muted">(sealable)</span>
                  </td>
                  <td>
                    <span className="guide-badge good">
                      <CheckCircle2 size={12} /> Yes
                    </span>
                  </td>
                  <td>
                    <strong>Full support</strong> — Gen1a backdoor write + 64-block verify +{' '}
                    <strong>built-in Seal</strong>.
                  </td>
                  <td>
                    <strong>Write only</strong> (Gen1 backdoor) — no built-in Seal button.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="guide-callout warn" style={{ marginTop: 12 }}>
            <div className="guide-callout-title">
              <AlertTriangle size={14} /> Chameleon Ultra GUI Caveats (FUID &amp; UFUID)
            </div>
            <ul className="guide-bullet-list">
              <li>
                <strong>FUID / Gen2 write ordering:</strong> Upstream issue{' '}
                <a
                  href="https://github.com/GameTec-live/ChameleonUltraGUI/issues/984"
                  target="_blank"
                  rel="noreferrer"
                >
                  GameTec-live/ChameleonUltraGUI#984
                </a>{' '}
                notes its Gen2 write flow may apply restrictive sector trailers before data blocks (with verification
                audits open in{' '}
                <a
                  href="https://github.com/GameTec-live/ChameleonUltraGUI/issues/982"
                  target="_blank"
                  rel="noreferrer"
                >
                  #982
                </a>{' '}
                /{' '}
                <a
                  href="https://github.com/GameTec-live/ChameleonUltraGUI/issues/985"
                  target="_blank"
                  rel="noreferrer"
                >
                  #985
                </a>
                ). Writing directly from this PWA (Mac/PC Chrome/Edge, Android Chrome, or iOS <strong>Bluefy</strong>)
                is safer for one-shot <strong>FUID</strong> tags; test 1 tag first if using the GUI app.
              </li>
              <li>
                <strong>UFUID sealing:</strong> Chameleon Ultra GUI has no documented Seal button — seal the tag
                afterward via this PWA, Chameleon CLI raw commands, or a Proxmark3 before putting it in a Bambu AMS.
              </li>
            </ul>
          </div>
        </section>

        {/* Section 6: Origin Library Tracking & Auto-Sync */}
        <section id="guide-sync" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <RefreshCw size={18} className="guide-section-icon" />
              <h3>Origin Library Tracking &amp; Auto-Sync</h3>
            </div>
            <p className="guide-section-desc">
              Every bundled tag dump is validated (BCC, ACL bits, HKDF-SHA256 derived keys, RSA signature presence) and
              synced from the upstream community archive{' '}
              <a href={repoUrl} target="_blank" rel="noreferrer">
                {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
              </a>
              .
            </p>
          </div>

          <div className="guide-sync-grid">
            <div className="guide-dim-card">
              <span className="spec-key">Upstream Commit</span>
              {commitUrl && catalog ? (
                <a className="guide-commit-link mono" href={commitUrl} target="_blank" rel="noreferrer">
                  <GitCommitHorizontal size={14} />
                  <span>{catalog.sourceCommit}</span>
                  <ExternalLink size={12} />
                </a>
              ) : (
                <span className="guide-dim-val mono">Loading…</span>
              )}
              <span className="guide-dim-note">
                {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
              </span>
            </div>

            <div className="guide-dim-card">
              <span className="spec-key">{commitDateShort ? 'Upstream Commit Date' : 'Bundle Generated'}</span>
              <span className="guide-dim-val mono">
                {commitDateShort ?? generatedDateShort ?? '—'}
              </span>
              <span className="guide-dim-note">
                {commitDateShort && generatedDateShort
                  ? `Bundled ${generatedDateShort}`
                  : 'Verified offline snapshot'}
              </span>
            </div>

            <div className="guide-dim-card">
              <span className="spec-key">Bundled Verified UIDs</span>
              <span className="guide-dim-val">
                {catalog ? catalog.stats.bundledUidCount.toLocaleString() : '—'}
              </span>
              <span className="guide-dim-note">
                {catalog
                  ? `${catalog.stats.filamentCount} filaments · ${catalog.stats.variantCount} variants`
                  : 'Loading catalog stats…'}
              </span>
            </div>
          </div>

          <p className="guide-copy" style={{ marginTop: 12 }}>
            A scheduled <strong>GitHub Actions</strong> workflow checks the upstream repository daily and automatically
            syncs updated verified dumps into <code>public/library/</code>. When working locally, you can check or pull
            updates with <code>npm run check-library</code> and <code>npm run sync-library</code>.
          </p>
        </section>

        {/* Section 7: Sources & References */}
        <section id="guide-sources" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <ExternalLink size={18} className="guide-section-icon" />
              <h3>Sources &amp; References</h3>
            </div>
            <p className="guide-section-desc">
              Verified documentation, hardware wikis, community measurements, and troubleshooting references used in this
              guide.
            </p>
          </div>

          <ul className="guide-sources-grid">
            {SOURCES.map((src) => (
              <li key={src.url} className="guide-source-item">
                <a href={src.url} target="_blank" rel="noreferrer">
                  <span className="guide-source-cat">{src.category}</span>
                  <span className="guide-source-label">
                    {src.label}
                    <ExternalLink size={11} className="guide-source-ext" />
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>

        <footer className="app-footer">
          <span>
            Library generated from{' '}
            <a href="https://github.com/queengooborg/Bambu-Lab-RFID-Library" target="_blank" rel="noreferrer">
              queengooborg/Bambu-Lab-RFID-Library
            </a>
            {catalog ? ` (${catalog.stats.bundledUidCount} verified UIDs bundled offline)` : ''}
          </span>
          <button type="button" className="guide-footer-back" onClick={onBack}>
            ← Back to Library
          </button>
        </footer>
      </div>
    </main>
  )
}
