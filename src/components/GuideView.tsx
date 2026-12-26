import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  Box,
  Cable,
  Check,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Eye,
  GitCommitHorizontal,
  Info,
  Layers,
  Link2,
  Radio,
  RefreshCw,
  Ruler,
  ShieldAlert,
  Smartphone,
  Wrench,
  XCircle,
} from 'lucide-react'
import type { LibraryCatalog } from '../types'
import { useI18n, type Locale } from '../i18n'
import { guideEn, type GuideCopy } from '../i18n/guide/en'
import { guideZhHant } from '../i18n/guide/zhHant'
import { guideZhHans } from '../i18n/guide/zhHans'
import { guideJa } from '../i18n/guide/ja'
import { Spool3D, type SpoolGuideConfig } from './Spool3DLazy'

const GUIDE_COPY: Record<Locale, GuideCopy> = {
  en: guideEn,
  'zh-Hant': guideZhHant,
  'zh-Hans': guideZhHans,
  ja: guideJa,
}

interface GuideViewProps {
  catalog: LibraryCatalog | null
  theme: 'light' | 'dark'
  show3D: boolean
  initialSection: string | null
  onEnable3D: () => void
  onSelectSection: (sectionId: string) => void
  onCopyShareLink: () => void
  shareCopied: boolean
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
    url: 'https://makerworld.com/en/models/1213470-bambu-lab-spool-rfid-adapter',
  },
  {
    name: 'Kingroon RFID Spool Adapter',
    url: 'https://makerworld.com/en/models/664303-kingroon-rfid-spool-adapter-reuse-bambu-rfid-chips',
  },
  {
    name: 'SUNLU Gen 3 RFID Tag Holder',
    url: 'https://makerworld.com/en/models/1593921-rfid-tag-holder-for-new-sunlu-gen-3-spool',
  },
  {
    name: 'Bambu Lab AMS Lite RFID Tag Holder',
    url: 'https://makerworld.com/en/models/696578-bambu-lab-ams-lite-rfid-tag-holder',
  },
  {
    name: 'Spool Desiccant Container Holder',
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

export const GuideView: React.FC<GuideViewProps> = ({
  catalog,
  theme,
  show3D,
  initialSection,
  onEnable3D,
  onSelectSection,
  onCopyShareLink,
  shareCopied,
  onBack,
}) => {
  const { locale, t } = useI18n()
  const g = GUIDE_COPY[locale]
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

  useEffect(() => {
    if (!initialSection) return
    const timer = window.setTimeout(() => {
      const el = document.getElementById(initialSection)
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 50)
    return () => window.clearTimeout(timer)
  }, [initialSection])

  const guideConfig: SpoolGuideConfig = useMemo(
    () => ({
      showTags: true,
      tagCount,
      tagDiameterMm,
      viewMode,
      showZones,
      innerLabel: g.placement.innerBadge,
      focusPreset,
    }),
    [tagCount, tagDiameterMm, viewMode, showZones, g.placement.innerBadge, focusPreset],
  )

  const handleFocusPreset = (target: FocusTarget) => {
    setActivePreset(target)
    setFocusPreset((prev) => ({ target, nonce: (prev?.nonce ?? 0) + 1 }))
  }

  const jumpTo = (id: string) => {
    onSelectSection(id)
    const el = document.getElementById(id)
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const quickNav = [
    { id: 'guide-placement', label: g.quickNav.placement },
    { id: 'guide-tools', label: g.quickNav.tools },
    { id: 'guide-compat', label: g.quickNav.compat },
    { id: 'guide-sizes', label: g.quickNav.sizes },
    { id: 'guide-workflows', label: g.quickNav.workflows },
    { id: 'guide-sync', label: g.quickNav.sync },
    { id: 'guide-sources', label: g.quickNav.sources },
  ]

  const commitUrl = catalog ? `https://github.com/${catalog.sourceRepo}/commit/${catalog.sourceCommit}` : null
  const repoUrl = catalog
    ? `https://github.com/${catalog.sourceRepo}`
    : 'https://github.com/queengooborg/Bambu-Lab-RFID-Library'
  const commitDateShort = catalog?.sourceCommitDate ? catalog.sourceCommitDate.slice(0, 10) : null
  const generatedDateShort = catalog?.generatedAt ? catalog.generatedAt.slice(0, 10) : null

  return (
    <main ref={paneRef} className="guide-pane" data-theme={theme} aria-label={g.ariaLabel}>
      <div className="guide-container">
        {/* Top bar / Hero */}
        <section className="guide-hero">
          <div className="guide-hero-top">
            <div className="guide-hero-actions">
              <button id="btn-guide-back" type="button" className="btn btn-secondary btn-sm" onClick={onBack}>
                <ArrowLeft size={14} />
                <span>{g.backToLibrary}</span>
              </button>
              <button
                id="btn-copy-guide-link"
                type="button"
                className={`btn btn-secondary btn-sm ${shareCopied ? 'btn-primary' : ''}`}
                onClick={onCopyShareLink}
                title={shareCopied ? t.settings.linkCopied : t.settings.copyLink}
              >
                {shareCopied ? <Check size={13} /> : <Link2 size={13} />}
                <span>{shareCopied ? t.settings.linkCopied : t.settings.copyLink}</span>
              </button>
            </div>

            <nav className="guide-quick-nav" aria-label={g.quickNavAria}>
              {quickNav.map((item) => (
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
            <div className="guide-eyebrow">{g.hero.eyebrow}</div>
            <h2 className="guide-title">{g.hero.title}</h2>
            <p className="guide-subtitle">{g.hero.subtitle}</p>
          </div>
        </section>

        {/* Section 1: Interactive 3D Tag Placement Explorer */}
        <section id="guide-placement" className="guide-card guide-placement-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Layers size={18} className="guide-section-icon" />
              <h3>{g.placement.title}</h3>
            </div>
            <p className="guide-section-desc">{g.placement.desc}</p>
          </div>

          <div className="guide-explorer-grid">
            <div className="guide-spool-column">
              <div className="guide-spool-stage">
                {show3D ? (
                  <Spool3D
                    colors={['#F2F3F0']}
                    subtype="PLA Basic"
                    materialLabel="PLA Basic"
                    weightGrams={1000}
                    height={stageHeight}
                    autoRotateDefault={false}
                    guide={guideConfig}
                  />
                ) : (
                  <div className="guide-3d-disabled">
                    <Box size={26} style={{ opacity: 0.55 }} />
                    <p>{t.settings.disabled3dHint}</p>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={onEnable3D}>
                      {t.settings.enable3dBtn}
                    </button>
                  </div>
                )}
              </div>

              {show3D && (
                <div className="guide-preset-bar" role="group" aria-label={g.placement.cameraAria}>
                  <span className="guide-control-inline-label">
                    <Eye size={13} />
                    <span>{g.placement.cameraLabel}</span>
                  </span>
                  {(
                    [
                      { id: 'hero', label: g.placement.presets.hero },
                      { id: 'inner-tag', label: g.placement.presets.innerTag },
                      { id: 'side', label: g.placement.presets.side },
                      { id: 'rim-warning', label: g.placement.presets.rimWarning },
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
              )}

              <p className="guide-stage-caption">
                {viewMode === 'full' && (
                  <>
                    <strong>{g.placement.captionFullLabel}</strong> {g.placement.captionFullText}
                  </>
                )}
                {viewMode === 'cutaway' && (
                  <>
                    <strong>{g.placement.captionCutawayLabel}</strong> {g.placement.captionCutawayText}
                  </>
                )}
                {viewMode === 'core' && (
                  <>
                    <strong>{g.placement.captionCoreLabel}</strong>{' '}
                    {tagCount === 2 ? g.placement.captionCoreText2 : g.placement.captionCoreText1}
                  </>
                )}
              </p>
            </div>

            <div className="guide-controls-column">
              <div className="guide-control-group">
                <div className="guide-control-label">{g.placement.viewModeLabel}</div>
                <div className="guide-pill-row" role="group" aria-label={g.placement.viewModeAria}>
                  {(
                    [
                      { id: 'core', label: g.placement.modes.core },
                      { id: 'cutaway', label: g.placement.modes.cutaway },
                      { id: 'full', label: g.placement.modes.full },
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
                <div className="guide-control-label">{g.placement.tagCountLabel}</div>
                <div className="guide-pill-row" role="group" aria-label={g.placement.tagCountAria}>
                  <button
                    type="button"
                    className={`guide-pill-btn ${tagCount === 2 ? 'active' : ''}`}
                    aria-pressed={tagCount === 2}
                    onClick={() => setTagCount(2)}
                  >
                    {g.placement.tags2}
                  </button>
                  <button
                    type="button"
                    className={`guide-pill-btn ${tagCount === 1 ? 'active' : ''}`}
                    aria-pressed={tagCount === 1}
                    onClick={() => setTagCount(1)}
                  >
                    {g.placement.tags1}
                  </button>
                </div>
              </div>

              <div className="guide-control-group">
                <div className="guide-control-label">{g.placement.tagDiaLabel}</div>
                <div className="guide-pill-row" role="group" aria-label={g.placement.tagDiaAria}>
                  {(
                    [
                      { mm: 18, label: g.placement.dia18 },
                      { mm: 25, label: g.placement.dia25 },
                      { mm: 30, label: g.placement.dia30 },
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
                <span>{g.placement.showZones}</span>
              </label>

              {/* Placement Legend & Callouts */}
              <div className="guide-legend-list">
                <div className="guide-legend-item good">
                  <span className="guide-swatch-dot green" aria-hidden="true" />
                  <div>
                    <strong>{g.placement.legendGreenTitle}</strong>
                    <p>{g.placement.legendGreenDesc}</p>
                  </div>
                </div>

                <div className="guide-legend-item bad">
                  <span className="guide-swatch-dot red" aria-hidden="true" />
                  <div>
                    <strong>{g.placement.legendRedTitle}</strong>
                    <p>{g.placement.legendRedDesc}</p>
                  </div>
                </div>

                <div className="guide-legend-item neutral">
                  <Radio size={15} className="guide-legend-icon info" aria-hidden="true" />
                  <div>
                    <strong>{g.placement.legendSidesTitle}</strong>
                    <p>{g.placement.legendSidesP1}</p>
                    <p style={{ marginTop: 4 }}>{g.placement.legendSidesP2}</p>
                  </div>
                </div>

                <div className="guide-legend-item neutral">
                  <Info size={15} className="guide-legend-icon muted" aria-hidden="true" />
                  <div>
                    <strong>{g.placement.legendCoreTitle}</strong>
                    <p>{g.placement.legendCoreDesc}</p>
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
              <h3>{g.tools.title}</h3>
            </div>
            <p className="guide-section-desc">{g.tools.desc}</p>
          </div>

          <div className="guide-cards-grid cols-2">
            <div className="guide-subcard">
              <div className="guide-subcard-head">
                <Cpu size={16} />
                <h4>{g.tools.ultraTitle}</h4>
                <span className="guide-badge good">{g.tools.requiredBadge}</span>
              </div>
              <p className="guide-copy">{g.tools.ultraDesc}</p>
              <div className="inline-alert error" style={{ marginTop: 8 }}>
                <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>{g.tools.notLiteTitle}</strong> {g.tools.notLiteDesc}
                </span>
              </div>
              <div className="inline-alert info" style={{ marginTop: 8 }}>
                <Radio size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>{g.tools.antennaTitle}</strong> {g.tools.antennaDesc}
                </span>
              </div>
            </div>

            <div className="guide-subcard">
              <div className="guide-subcard-head">
                <Radio size={16} />
                <h4>{g.tools.tagsTitle}</h4>
                <span className="guide-badge good">{g.tools.tagsBadge}</span>
              </div>
              <p className="guide-copy">{g.tools.tagsDesc}</p>
              <div className="inline-alert error" style={{ marginTop: 8 }}>
                <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  <strong>{g.tools.notNtagTitle}</strong> {g.tools.notNtagDesc}
                </span>
              </div>
              <div className="guide-mini-item" style={{ marginTop: 10 }}>
                <Cable size={14} style={{ flexShrink: 0, color: 'var(--accent)' }} />
                <span>
                  <strong>{g.tools.cableTitle}</strong> {g.tools.cableDesc}
                </span>
              </div>
            </div>
          </div>

          <div className="guide-split-2" style={{ marginTop: 14 }}>
            <div className="guide-subcard subtle">
              <h4 className="guide-subhead">{g.tools.adaptersTitle}</h4>
              <p className="guide-copy" style={{ marginBottom: 8 }}>{g.tools.adaptersDesc}</p>
              <ul className="guide-link-list">
                {MAKERWORLD_ADAPTERS.map((adapter, idx) => (
                  <li key={adapter.url}>
                    <a href={adapter.url} target="_blank" rel="noreferrer">
                      <span>{adapter.name}</span>
                      <ExternalLink size={12} />
                    </a>
                    <span className="guide-link-note">{g.tools.adapterNotes[idx]}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="guide-subcard subtle">
              <h4 className="guide-subhead">{g.tools.altTitle}</h4>
              <div className="guide-alt-list">
                <div className="guide-alt-item">
                  <strong>Proxmark3 Easy (512K, Iceman v4.18994+)</strong>
                  <span>
                    {g.tools.altPm3Desc} (<code>hf 14a config --bcc ignore</code>).
                  </span>
                </div>
                <div className="guide-alt-item">
                  <strong>Flipper Zero</strong>
                  <span>
                    {g.tools.altFlipperBefore}
                    <a href="https://github.com/DanTheMan827/bambu-rfid-flipper" target="_blank" rel="noreferrer">
                      bambu-rfid-flipper
                    </a>
                    {g.tools.altFlipperAfter}
                  </span>
                </div>
                <div className="guide-alt-item">
                  <strong>ACR122U (PC/SC USB)</strong>
                  <span>{g.tools.altAcrDesc}</span>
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
              <h3>{g.compat.title}</h3>
            </div>
            <p className="guide-section-desc">{g.compat.desc}</p>
          </div>

          <div className="guide-spec-pills" aria-label={g.compat.specAria}>
            <span className="code-chip">13.56 MHz · ISO 14443-3A</span>
            <span className="code-chip">MIFARE Classic 1K / 1,024 B</span>
            <span className="code-chip">4-byte UID</span>
            <span className="code-chip">ATQA 04 00 · SAK 0x08</span>
            <span className="code-chip">FM11RF08S</span>
            <span className="code-chip">HKDF-SHA256 + RSA-2048</span>
          </div>

          <div className="guide-table-wrap">
            <table className="guide-table">
              <thead>
                <tr>
                  <th>{g.compat.thType}</th>
                  <th>{g.compat.thStatus}</th>
                  <th>{g.compat.thNotes}</th>
                </tr>
              </thead>
              <tbody>
                {g.compat.rows.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <strong>{row.name}</strong>
                      {row.sub && (
                        <>
                          {' '}
                          <span className="guide-muted">{row.sub}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <span className={`guide-badge ${row.tone}`}>
                        {row.tone === 'good' || row.tone === 'info' ? (
                          <CheckCircle2 size={12} />
                        ) : row.badge.includes('Incompatible') || row.badge.includes('不相容') || row.badge.includes('不兼容') || row.badge.includes('非対応') ? (
                          <XCircle size={12} />
                        ) : (
                          <AlertTriangle size={12} />
                        )}{' '}
                        {row.badge}
                      </span>
                    </td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="guide-footnote">{g.compat.footnote}</p>

          <div className="guide-cards-grid cols-2" style={{ marginTop: 12 }}>
            <div className="guide-callout warn">
              <div className="guide-callout-title">
                <AlertTriangle size={15} />
                <span>{g.compat.cuidTitle}</span>
              </div>
              <p>{g.compat.cuidDesc}</p>
            </div>
            <div className="guide-callout info">
              <div className="guide-callout-title">
                <Info size={15} />
                <span>{g.compat.cryptoTitle}</span>
              </div>
              <p>{g.compat.cryptoDesc}</p>
            </div>
          </div>
        </section>

        {/* Section 4: Tag Size & Spool Dimensions */}
        <section id="guide-sizes" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Ruler size={18} className="guide-section-icon" />
              <h3>{g.sizes.title}</h3>
            </div>
            <p className="guide-section-desc">{g.sizes.desc}</p>
          </div>

          <div className="guide-table-wrap">
            <table className="guide-table">
              <thead>
                <tr>
                  <th>{g.sizes.thSize}</th>
                  <th>{g.sizes.thFit}</th>
                  <th>{g.sizes.thNotes}</th>
                </tr>
              </thead>
              <tbody>
                {g.sizes.rows.map((row) => (
                  <tr key={row.name}>
                    <td>
                      <strong>{row.name}</strong>
                      {row.sub && (
                        <>
                          {' '}
                          <span className="guide-muted">{row.sub}</span>
                        </>
                      )}
                    </td>
                    <td>
                      <span className={`guide-badge ${row.tone}`}>{row.badge}</span>
                    </td>
                    <td>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="guide-subhead" style={{ marginTop: 18, marginBottom: 10 }}>
            {g.sizes.dimsTitle}
          </h4>
          <div className="guide-dims-grid">
            {g.sizes.dims.map((d) => (
              <div key={d.key} className="guide-dim-card">
                <span className="spec-key">{d.key}</span>
                <span className="guide-dim-val">{d.val}</span>
                <span className="guide-dim-note">{d.note}</span>
              </div>
            ))}
          </div>
          <p className="guide-footnote">{g.sizes.dimsFootnote}</p>
        </section>

        {/* Section 5: Platform Workflows */}
        <section id="guide-workflows" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <Smartphone size={18} className="guide-section-icon" />
              <h3>{g.workflows.title}</h3>
            </div>
            <p className="guide-section-desc">{g.workflows.desc}</p>
          </div>

          <div className="guide-cards-grid cols-2">
            <div className="guide-workflow-card highlight">
              <div className="guide-subcard-head">
                <h4>{g.workflows.iosTitle}</h4>
                <span className="guide-badge good">{g.workflows.iosBadge}</span>
              </div>
              <p className="guide-copy">{g.workflows.iosDesc}</p>
              <ol className="guide-step-list">
                {g.workflows.iosSteps.map((step, i) => (
                  <li key={i}>
                    {step.before}
                    {'link' in step && step.link ? (
                      <a
                        href="https://apps.apple.com/us/app/chameleon-ultra-gui/id6462919364"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {step.link}
                      </a>
                    ) : (
                      <>
                        <strong>{step.bold1}</strong>
                        {step.mid}
                        <strong>{step.bold2}</strong>
                      </>
                    )}
                    {step.end}
                  </li>
                ))}
              </ol>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>{g.workflows.deskTitle}</h4>
                <span className="guide-badge info">{g.workflows.deskBadge}</span>
              </div>
              <p className="guide-copy">{g.workflows.deskDesc}</p>
              <ul className="guide-bullet-list">
                <li>{g.workflows.deskLi1}</li>
                <li>{g.workflows.deskLi2}</li>
              </ul>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>{g.workflows.androidTitle}</h4>
                <span className="guide-badge info">{g.workflows.androidBadge}</span>
              </div>
              <p className="guide-copy">{g.workflows.androidDesc}</p>
              <ul className="guide-bullet-list">
                <li>{g.workflows.androidLi1}</li>
                <li>{g.workflows.androidLi2}</li>
              </ul>
            </div>

            <div className="guide-workflow-card">
              <div className="guide-subcard-head">
                <h4>{g.workflows.bluefyTitle}</h4>
                <span className="guide-badge neutral">{g.workflows.bluefyBadge}</span>
              </div>
              <p className="guide-copy">{g.workflows.bluefyDesc}</p>
              <ul className="guide-bullet-list">
                <li>
                  {g.workflows.bluefyLiBefore}
                  <a
                    href="https://apps.apple.com/us/app/bluefy-web-ble-browser/id1492822055"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Bluefy Web BLE Browser
                  </a>
                  {g.workflows.bluefyLiAfter}
                </li>
              </ul>
            </div>
          </div>

          <div className="guide-table-wrap" style={{ marginTop: 14 }}>
            <table className="guide-table">
              <thead>
                <tr>
                  {g.workflows.matrixHeaders.map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>
                    <strong>FUID</strong> <span className="guide-muted">{g.workflows.matrixFuidSub}</span>
                  </td>
                  <td>
                    <span className="guide-badge good">
                      <CheckCircle2 size={12} /> {g.workflows.yes}
                    </span>
                  </td>
                  <td>{g.workflows.matrixFuidPwa}</td>
                  <td>{g.workflows.matrixFuidGui}</td>
                </tr>
                <tr>
                  <td>
                    <strong>UFUID</strong> <span className="guide-muted">{g.workflows.matrixUfuidSub}</span>
                  </td>
                  <td>
                    <span className="guide-badge good">
                      <CheckCircle2 size={12} /> {g.workflows.yes}
                    </span>
                  </td>
                  <td>{g.workflows.matrixUfuidPwa}</td>
                  <td>{g.workflows.matrixUfuidGui}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="guide-callout warn" style={{ marginTop: 12 }}>
            <div className="guide-callout-title">
              <AlertTriangle size={14} /> {g.workflows.caveatTitle}
            </div>
            <ul className="guide-bullet-list">
              <li>
                <strong>{g.workflows.caveatFuidLabel}</strong> {g.workflows.caveatFuidBefore}
                <a
                  href="https://github.com/GameTec-live/ChameleonUltraGUI/issues/984"
                  target="_blank"
                  rel="noreferrer"
                >
                  GameTec-live/ChameleonUltraGUI#984
                </a>
                {g.workflows.caveatFuidMid}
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
                {g.workflows.caveatFuidAfter}
              </li>
              <li>
                <strong>{g.workflows.caveatUfuidLabel}</strong> {g.workflows.caveatUfuidText}
              </li>
            </ul>
          </div>
        </section>

        {/* Section 6: Origin Library Tracking & Auto-Sync */}
        <section id="guide-sync" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <RefreshCw size={18} className="guide-section-icon" />
              <h3>{g.sync.title}</h3>
            </div>
            <p className="guide-section-desc">
              {g.sync.descBefore}
              <a href={repoUrl} target="_blank" rel="noreferrer">
                {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
              </a>
              .
            </p>
          </div>

          <div className="guide-sync-grid">
            <div className="guide-dim-card">
              <span className="spec-key">{g.sync.upstreamCommit}</span>
              {commitUrl && catalog ? (
                <a className="guide-commit-link mono" href={commitUrl} target="_blank" rel="noreferrer">
                  <GitCommitHorizontal size={14} />
                  <span>{catalog.sourceCommit}</span>
                  <ExternalLink size={12} />
                </a>
              ) : (
                <span className="guide-dim-val mono">{g.sync.loading}</span>
              )}
              <span className="guide-dim-note">
                {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
              </span>
            </div>

            <div className="guide-dim-card">
              <span className="spec-key">
                {commitDateShort ? g.sync.commitDateLabel : g.sync.bundleGeneratedLabel}
              </span>
              <span className="guide-dim-val mono">{commitDateShort ?? generatedDateShort ?? '—'}</span>
              <span className="guide-dim-note">
                {commitDateShort && generatedDateShort ? g.sync.bundledNote(generatedDateShort) : g.sync.offlineSnapshot}
              </span>
            </div>

            <div className="guide-dim-card">
              <span className="spec-key">{g.sync.bundledUids}</span>
              <span className="guide-dim-val">
                {catalog ? catalog.stats.bundledUidCount.toLocaleString() : '—'}
              </span>
              <span className="guide-dim-note">
                {catalog
                  ? g.sync.statsLine(catalog.stats.filamentCount, catalog.stats.variantCount)
                  : g.sync.loadingStats}
              </span>
            </div>
          </div>

          <p className="guide-copy" style={{ marginTop: 12 }}>{g.sync.footerNote}</p>
        </section>

        {/* Section 7: Sources & References */}
        <section id="guide-sources" className="guide-card">
          <div className="guide-section-header">
            <div className="guide-section-title-row">
              <ExternalLink size={18} className="guide-section-icon" />
              <h3>{g.sources.title}</h3>
            </div>
            <p className="guide-section-desc">{g.sources.desc}</p>
          </div>

          <ul className="guide-sources-grid">
            {SOURCES.map((src) => (
              <li key={src.url} className="guide-source-item">
                <a href={src.url} target="_blank" rel="noreferrer">
                  <span className="guide-source-cat">{g.sources.categories[src.category] ?? src.category}</span>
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
            {t.app.footerLibPrefix}
            <a href={repoUrl} target="_blank" rel="noreferrer">
              {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
            </a>
            {catalog ? t.app.footerBundled(catalog.stats.bundledUidCount) : ''}
          </span>
          <button type="button" className="guide-footer-back" onClick={onBack}>
            {g.footer.back}
          </button>
        </footer>
      </div>
    </main>
  )
}
