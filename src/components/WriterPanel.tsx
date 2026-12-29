import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  ExternalLink,
  Link2,
  Loader2,
  Lock,
  PanelRightClose,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldAlert,
  Sparkles,
  Star,
  Trash2,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import type {
  CustomDumpEntry,
  DeviceInfo,
  FilamentItem,
  LogEntry,
  ParsedBambuMeta,
  PlatformCapabilities,
  TagInspection,
  WriteMode,
} from '../types'
import {
  buildCuguiCardFilename,
  exportToChameleonGuiJson,
  exportToFlipperNfc,
  exportToKeyBin,
  exportToPm3Json,
  formatProductionDate,
  formatUidSpaced,
  shareOrDownloadFile,
  triggerFileDownload,
} from '../lib/bambuRfid'
import {
  BAMBU_FILAMENT_GUIDE_URL,
  getFilamentNozzleProfile,
  getNozzleIdForCell,
  NOZZLE_SIZES,
  NOZZLE_TYPES,
  type NozzleId,
} from '../lib/nozzleCompat'
import { useI18n } from '../i18n'
import { SpoolSwatch } from './SpoolSwatch'
import { Spool3D } from './Spool3DLazy'
import { Spool3DModal } from './Spool3DModal'

interface WriterPanelProps {
  filament: FilamentItem | null
  customDump: CustomDumpEntry | null
  variantIndex: number
  uidIndex: number
  onChangeVariant: (idx: number) => void
  onChangeUid: (idx: number) => void
  onClearCustom: () => void
  favorite: boolean
  onToggleFavorite: () => void
  show3D: boolean
  activeNozzle: NozzleId | null
  onSelectNozzle: (id: NozzleId) => void
  onCopyShareLink: () => void
  shareCopied: boolean
  device: DeviceInfo | null
  platform: PlatformCapabilities
  writeMode: WriteMode
  onChangeWriteMode: (mode: WriteMode) => void
  sealUfuidAfterWrite: boolean
  onToggleSealAfterWrite: (val: boolean) => void
  emuSlot: number
  onChangeEmuSlot: (slot: number) => void
  activeMeta: ParsedBambuMeta | null
  activeBytes: Uint8Array | null
  validationIssues: string[]
  busy: boolean
  progress: { current: number; total: number; label: string } | null
  lastInspection: TagInspection | null
  logs: LogEntry[]
  onClearLogs: () => void
  onDetectTag: () => void
  onWrite: () => void
  onSealOnly: () => void
  open: boolean
  onClose: () => void
}

export const WriterPanel: React.FC<WriterPanelProps> = ({
  filament,
  customDump,
  variantIndex,
  uidIndex,
  onChangeVariant,
  onChangeUid,
  onClearCustom,
  favorite,
  onToggleFavorite,
  show3D,
  activeNozzle,
  onSelectNozzle,
  onCopyShareLink,
  shareCopied,
  device,
  platform,
  writeMode,
  onChangeWriteMode,
  sealUfuidAfterWrite,
  onToggleSealAfterWrite,
  emuSlot,
  onChangeEmuSlot,
  activeMeta,
  activeBytes,
  validationIssues,
  busy,
  progress,
  lastInspection,
  logs,
  onClearLogs,
  onDetectTag,
  onWrite,
  onSealOnly,
  open,
  onClose,
}) => {
  const { t } = useI18n()
  const [confirmSealCheck, setConfirmSealCheck] = useState(false)
  const [show3DModal, setShow3DModal] = useState(false)
  const [cuguiStatus, setCuguiStatus] = useState<string | null>(null)
  const logEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open || !show3D) setShow3DModal(false)
  }, [open, show3D])

  useEffect(() => {
    if (open) {
      logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
    }
  }, [logs.length, open])

  useEffect(() => {
    if (!sealUfuidAfterWrite) setConfirmSealCheck(false)
  }, [sealUfuidAfterWrite, writeMode])

  const selectedVariant = filament ? filament.variants[variantIndex] ?? filament.variants[0] : null
  const displayTitle = customDump
    ? customDump.name
    : filament
      ? filament.colorName
      : t.writer.selectFilament
  const displayEyebrow = customDump
    ? t.writer.customDumpEyebrow(customDump.sourceFormat.toUpperCase())
    : filament
      ? `${filament.category} · ${filament.subtype}`
      : t.writer.writerStudio
  const colors = customDump
    ? customDump.meta.colors
    : selectedVariant
      ? selectedVariant.colors
      : ['#888888']
  const alpha = customDump
    ? customDump.meta.alpha
    : selectedVariant
      ? selectedVariant.alpha
      : 255
  const subtypeLabel = customDump
    ? customDump.meta.detailedType || customDump.meta.filamentType || 'Custom'
    : filament?.subtype ?? 'PLA Basic'
  const categoryLabel = customDump
    ? customDump.meta.filamentType || undefined
    : filament?.category
  const nozzleProfile = useMemo(() => {
    if (!filament && !customDump) return null
    return getFilamentNozzleProfile(subtypeLabel, categoryLabel)
  }, [filament, customDump, subtypeLabel, categoryLabel])
  const uidHex = activeMeta?.uid ?? selectedVariant?.uids[uidIndex]?.uid ?? ''
  const prodDate = activeMeta?.productionDate ?? selectedVariant?.uids[uidIndex]?.productionDate ?? ''
  const cuguiCardName = customDump
    ? customDump.name
    : filament
      ? `${filament.subtype} - ${filament.colorName}`
      : `Bambu ${uidHex}`
  const isIosCuguiFlow = platform.isIOS && !platform.hasWebBluetooth && !device

  useEffect(() => {
    setCuguiStatus(null)
  }, [uidHex, displayTitle])

  const canWrite =
    Boolean(device) &&
    !busy &&
    Boolean(activeBytes) &&
    validationIssues.length === 0 &&
    (writeMode !== 'gen1a-ufuid' || !sealUfuidAfterWrite || confirmSealCheck)

  const handleExportCugui = async (preferShare: boolean) => {
    if (!activeBytes || !uidHex) return
    const filename = buildCuguiCardFilename(cuguiCardName, uidHex)
    const json = exportToChameleonGuiJson(activeBytes, {
      name: `${cuguiCardName} (${uidHex})`,
      colorHex: colors[0],
    })
    const outcome = await shareOrDownloadFile(json, filename, 'application/json', preferShare)
    if (outcome === 'shared') {
      setCuguiStatus(t.writer.cuguiShared(filename))
    } else if (outcome === 'downloaded') {
      setCuguiStatus(t.writer.cuguiDownloaded(filename))
    }
  }

  const handleExport = (kind: 'bin' | 'json' | 'nfc' | 'key') => {
    if (!activeBytes || !uidHex) return
    if (kind === 'bin') {
      triggerFileDownload(activeBytes, `hf-mf-${uidHex}-dump.bin`, 'application/octet-stream')
    } else if (kind === 'json') {
      triggerFileDownload(exportToPm3Json(activeBytes), `hf-mf-${uidHex}-dump.json`, 'application/json')
    } else if (kind === 'nfc') {
      triggerFileDownload(exportToFlipperNfc(activeBytes), `hf-mf-${uidHex}.nfc`, 'text/plain')
    } else {
      triggerFileDownload(exportToKeyBin(activeBytes), `hf-mf-${uidHex}-key.bin`, 'application/octet-stream')
    }
  }

  return (
    <>
      <div
        className={`mobile-writer-backdrop ${open ? 'open' : ''}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`writer-panel ${open ? 'open' : ''}`}
        aria-label={t.writer.ariaLabel}
        aria-hidden={!open}
      >
        <div className="writer-panel-header">
          <div className="writer-panel-header-title">
            {customDump || filament ? (
              <>
                <span
                  className="writer-panel-header-dot"
                  style={{
                    background:
                      colors.length >= 2
                        ? `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)`
                        : colors[0],
                  }}
                />
                <span className="writer-panel-header-text">{displayTitle}</span>
              </>
            ) : (
              <span className="writer-panel-header-text">{t.writer.inspector}</span>
            )}
          </div>
          <button
            id="btn-collapse-writer"
            type="button"
            className="icon-btn square writer-collapse-btn"
            aria-label={t.writer.collapsePanel}
            title={t.writer.collapsePanel}
            onClick={onClose}
          >
            <PanelRightClose size={15} className="writer-close-icon-desktop" />
            <X size={15} className="writer-close-icon-mobile" />
          </button>
        </div>

        <div className="writer-scroll">
          {!filament && !customDump ? (
            <div style={{ padding: '24px 8px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Radio size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>{t.writer.emptyTitle}</p>
              <p style={{ margin: '6px 0 0', fontSize: 13, lineHeight: 1.55, textWrap: 'pretty' }}>
                {t.writer.emptyDescBefore}
                <code>.bin</code>, <code>.json</code>, <code>.nfc</code>
                {t.writer.emptyDescEnd}
              </p>
            </div>
          ) : (
            <>
              {show3D && open && !show3DModal && (
                <Spool3D
                  colors={colors}
                  alpha={alpha}
                  subtype={subtypeLabel}
                  materialLabel={subtypeLabel}
                  variantId={activeMeta?.variantId ?? ''}
                  weightGrams={activeMeta?.weightGrams ?? selectedVariant?.weightGrams ?? 1000}
                  height={196}
                  autoRotateDefault
                  onRequestFullscreen={() => setShow3DModal(true)}
                />
              )}

              {/* Hero */}
              <div className="writer-hero">
                <SpoolSwatch colors={colors} alpha={alpha} size={46} label={displayTitle} />
                <div className="writer-title-block">
                  <div className="writer-eyebrow">{displayEyebrow}</div>
                  <h2 className="writer-title">{displayTitle}</h2>
                  <div className="writer-sub-badges">
                    {activeMeta?.variantId && <span className="code-chip">{activeMeta.variantId}</span>}
                    {activeMeta?.materialId && <span className="code-chip">{activeMeta.materialId}</span>}
                    {colors.map((c, idx) => (
                      <span key={`${c}-${idx}`} className="code-chip">{c}</span>
                    ))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {customDump ? (
                    <button
                      type="button"
                      className="icon-btn square"
                      title={t.writer.removeCustom}
                      onClick={onClearCustom}
                    >
                      <X size={15} />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`icon-btn square ${favorite ? 'active' : ''}`}
                        style={favorite ? { color: '#eab308' } : undefined}
                        title={favorite ? t.writer.removeFav : t.writer.addFav}
                        onClick={onToggleFavorite}
                      >
                        <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        id="btn-copy-filament-link"
                        type="button"
                        className={`icon-btn square ${shareCopied ? 'active' : ''}`}
                        title={shareCopied ? t.settings.linkCopied : t.settings.copyLink}
                        aria-label={shareCopied ? t.settings.linkCopied : t.settings.copyLink}
                        onClick={onCopyShareLink}
                      >
                        {shareCopied ? <Check size={14} /> : <Link2 size={14} />}
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Variant & UID Selection */}
              {!customDump && filament && selectedVariant && (
                <div className="panel-section">
                  {filament.variants.length > 1 && (
                    <>
                      <div className="section-label">
                        <span>{t.writer.variant(filament.variants.length)}</span>
                      </div>
                      <select
                        id="select-variant"
                        className="field-select"
                        value={variantIndex}
                        onChange={(e) => onChangeVariant(Number(e.target.value))}
                      >
                        {filament.variants.map((v, i) => (
                          <option key={`${v.variantId}-${v.weightGrams}-${v.colorRgba}-${i}`} value={i}>
                            {v.variantId || t.app.standard} · {v.weightGrams}g · {v.diameterMm}mm
                            {v.colors.length > 1 ? ` · ${t.writer.dualColor}` : ''}
                            {` (${v.uids.length} UID)`}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  <div className="section-label" style={{ marginTop: filament.variants.length > 1 ? 4 : 0 }}>
                    <span>{t.writer.uidLabel}</span>
                    <span className="mono" style={{ fontSize: 11, fontWeight: 500 }}>
                      {t.writer.uidCounts(selectedVariant.uids.length, selectedVariant.totalSourceScans)}
                    </span>
                  </div>
                  <div className="uid-row">
                    <select
                      id="select-uid"
                      className="field-select mono"
                      value={uidIndex}
                      onChange={(e) => onChangeUid(Number(e.target.value))}
                    >
                      {selectedVariant.uids.map((u, i) => (
                        <option key={u.uid} value={i}>
                          {formatUidSpaced(u.uid)} — {formatProductionDate(u.productionDate)}
                        </option>
                      ))}
                    </select>
                    {selectedVariant.uids.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn square"
                        title={t.writer.cycleUidTitle}
                        onClick={() => onChangeUid((uidIndex + 1) % selectedVariant.uids.length)}
                      >
                        <RefreshCw size={14} />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Specs Grid */}
              {activeMeta && (
                <div className="panel-section">
                  <div className="section-label">
                    <span>{t.writer.decodedSpecs}</span>
                    <span className="mono" style={{ fontSize: 11 }}>
                      {formatProductionDate(prodDate)}
                    </span>
                  </div>
                  <div className="spec-grid">
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.hotendTemp}</span>
                      <span className="spec-val">
                        {activeMeta.minHotendC && activeMeta.maxHotendC
                          ? `${activeMeta.minHotendC}–${activeMeta.maxHotendC} °C`
                          : '—'}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.bedTemp}</span>
                      <span className="spec-val">{activeMeta.bedTempC ? `${activeMeta.bedTempC} °C` : '—'}</span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.dryingProfile}</span>
                      <span className="spec-val">
                        {activeMeta.dryingTempC
                          ? `${activeMeta.dryingTempC} °C / ${activeMeta.dryingTimeH}h`
                          : t.writer.dryingNone}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.spoolWeight}</span>
                      <span className="spec-val">
                        {activeMeta.weightGrams ? `${activeMeta.weightGrams} g` : '—'}
                        {activeMeta.filamentLengthM ? ` · ${activeMeta.filamentLengthM} m` : ''}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.diameterNozzle}</span>
                      <span className="spec-val">
                        {activeMeta.diameterMm} mm / {activeMeta.nozzleDiameterMm} mm
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">{t.writer.spoolWidth}</span>
                      <span className="spec-val">
                        {activeMeta.spoolWidthMm ? `${activeMeta.spoolWidthMm} mm` : '—'}
                      </span>
                    </div>
                  </div>

                  {/* Verification Checks */}
                  <div className="verify-row" style={{ marginTop: 2 }}>
                    <span className={`verify-pill ${activeMeta.bccValid ? '' : 'bad'}`}>
                      {activeMeta.bccValid ? <CheckCircle2 size={11} /> : <XCircle size={11} />} BCC
                    </span>
                    <span className={`verify-pill ${activeMeta.aclValid ? '' : 'bad'}`}>
                      {activeMeta.aclValid ? <CheckCircle2 size={11} /> : <XCircle size={11} />} ACL 87878769
                    </span>
                    <span className={`verify-pill ${activeMeta.keysMatchKdf ? '' : 'bad'}`}>
                      {activeMeta.keysMatchKdf ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {t.writer.hkdfKeys}
                    </span>
                    <span className={`verify-pill ${activeMeta.signaturePresent ? '' : 'bad'}`}>
                      {activeMeta.signaturePresent ? <CheckCircle2 size={11} /> : <XCircle size={11} />} {t.writer.rsaSig}
                    </span>
                  </div>

                  {validationIssues.length > 0 && (
                    <div className="inline-alert error">
                      <ShieldAlert size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>{validationIssues.join(' ')}</div>
                    </div>
                  )}
                </div>
              )}

              {/* Nozzle Compatibility Matrix */}
              {nozzleProfile && (
                <div className="panel-section">
                  <div className="section-label">
                    <span>{t.nozzle.sectionTitle}</span>
                    <a
                      className="nozzle-wiki-link"
                      href={BAMBU_FILAMENT_GUIDE_URL}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {t.nozzle.officialRef} <ExternalLink size={10} />
                    </a>
                  </div>

                  {nozzleProfile.requires285mm ? (
                    <div className="nozzle-req-badge danger">
                      <AlertTriangle size={12} />
                      <span>{t.nozzle.req285mm}</span>
                    </div>
                  ) : nozzleProfile.wearResistant === 'required' ? (
                    <div className="nozzle-req-badge warn">
                      <AlertTriangle size={12} />
                      <span>{t.nozzle.reqHardened}</span>
                    </div>
                  ) : nozzleProfile.wearResistant === 'recommended' ? (
                    <div className="nozzle-req-badge info">
                      <Sparkles size={12} />
                      <span>{t.nozzle.recHardened}</span>
                    </div>
                  ) : null}

                  <div className="nozzle-matrix-wrap">
                    <table className="nozzle-matrix" aria-label={t.nozzle.sectionTitle}>
                      <thead>
                        <tr>
                          <th scope="col" className="nozzle-matrix-type-col">
                            {t.nozzle.matrixType}
                          </th>
                          {NOZZLE_SIZES.map((sz) => (
                            <th key={sz} scope="col" className="nozzle-matrix-size-col">
                              {sz}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {NOZZLE_TYPES.map((type) => (
                          <tr key={type}>
                            <th scope="row" className="nozzle-matrix-row-label">
                              {t.nozzle.shortTypes[type]}
                            </th>
                            {NOZZLE_SIZES.map((size) => {
                              const nozzleId = getNozzleIdForCell(type, size)
                              if (!nozzleId) {
                                return (
                                  <td key={size} className="nozzle-matrix-cell">
                                    <span className="nozzle-cell-na" aria-label={t.nozzle.notAvailable}>
                                      —
                                    </span>
                                  </td>
                                )
                              }
                              const level = nozzleProfile.support[nozzleId]
                              const isSelected = activeNozzle === nozzleId
                              const levelText =
                                level === 'recommended'
                                  ? t.nozzle.levelRecommended
                                  : level === 'compatible'
                                    ? t.nozzle.levelCompatible
                                    : level === 'not-recommended'
                                      ? t.nozzle.levelNotRecommended
                                      : t.nozzle.levelIncompatible
                              const cellLabel = `${t.nozzle.optionLabel(size, t.nozzle.types[type])} · ${levelText}`
                              return (
                                <td key={size} className="nozzle-matrix-cell">
                                  <button
                                    type="button"
                                    className={`nozzle-cell-btn ${level} ${isSelected ? 'selected' : ''}`}
                                    aria-label={cellLabel}
                                    aria-pressed={isSelected}
                                    title={`${cellLabel} — ${t.nozzle.clickToFilter}`}
                                    onClick={() => onSelectNozzle(nozzleId)}
                                  >
                                    {level === 'recommended' ? (
                                      <Sparkles size={12} />
                                    ) : level === 'compatible' ? (
                                      <Check size={13} />
                                    ) : level === 'not-recommended' ? (
                                      <AlertTriangle size={12} />
                                    ) : (
                                      <X size={12} />
                                    )}
                                  </button>
                                </td>
                              )
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="nozzle-legend" aria-hidden="true">
                    <span className="nozzle-legend-item recommended">
                      <Sparkles size={10} /> {t.nozzle.levelRecommended}
                    </span>
                    <span className="nozzle-legend-item compatible">
                      <Check size={11} /> {t.nozzle.levelCompatible}
                    </span>
                    <span className="nozzle-legend-item not-recommended">
                      <AlertTriangle size={10} /> {t.nozzle.levelNotRecommended}
                    </span>
                    <span className="nozzle-legend-item incompatible">
                      <X size={11} /> {t.nozzle.levelIncompatible}
                    </span>
                  </div>

                  {nozzleProfile.noteKey && (
                    <p className="nozzle-note">{t.nozzle.notes[nozzleProfile.noteKey]}</p>
                  )}
                </div>
              )}

              {/* Chameleon Ultra Writer Controls */}
              {isIosCuguiFlow ? (
                <div className="panel-section">
                  <div className="section-label">
                    <span>{t.writer.iosCardTitle}</span>
                    <span style={{ fontSize: 11, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
                      {t.writer.iosCardMeta}
                    </span>
                  </div>

                  <button
                    id="btn-send-cugui"
                    type="button"
                    className="btn btn-primary btn-lg btn-full"
                    disabled={!activeBytes || validationIssues.length > 0}
                    onClick={() => void handleExportCugui(true)}
                  >
                    <Download size={16} />
                    {t.writer.saveForCugui}
                  </button>

                  {cuguiStatus && (
                    <div className="inline-alert info" role="status">
                      <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>{cuguiStatus}</div>
                    </div>
                  )}

                  <ol className="cugui-steps">
                    <li>
                      {t.writer.cuguiStep1Before}
                      <strong>{t.writer.cuguiStep1Btn}</strong>
                      {t.writer.cuguiStep1Mid}
                      <strong>{t.writer.cuguiStep1Files}</strong>
                      {t.writer.cuguiStep1End}
                    </li>
                    <li>
                      {t.writer.cuguiStep2Before}
                      <a
                        href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <strong>Chameleon Ultra GUI</strong> <ExternalLink size={10} style={{ verticalAlign: 'middle' }} />
                      </a>
                      {t.writer.cuguiStep2After}
                      <strong>{t.writer.cuguiStep2SavedCards}</strong> → <strong>+</strong>
                      {t.writer.cuguiStep2Import}
                      <code>.json</code>
                      {t.writer.cuguiStep2End}
                    </li>
                    <li>
                      {t.writer.cuguiStep3Before}
                      <strong>{t.writer.cuguiStep3Write}</strong>
                      {t.writer.cuguiStep3Mid}
                      <strong>{t.writer.cuguiStep3Fuid}</strong>
                      {t.writer.cuguiStep3Or}
                      <strong>{t.writer.cuguiStep3Slot}</strong>
                      {t.writer.cuguiStep3End}
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="panel-section">
                  <div className="section-label">
                    <span>{t.writer.writeTarget}</span>
                    <span style={{ fontSize: 11, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
                      {t.writer.ledSideHint}
                    </span>
                  </div>

                  <div className="segmented" role="tablist" aria-label={t.writer.writeModeAriaLabel}>
                    <button
                      id="mode-fuid-gen2"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'fuid-gen2'}
                      className={`seg-btn ${writeMode === 'fuid-gen2' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('fuid-gen2')}
                    >
                      {t.writer.modeFuid}
                    </button>
                    <button
                      id="mode-gen1a-ufuid"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'gen1a-ufuid'}
                      className={`seg-btn ${writeMode === 'gen1a-ufuid' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('gen1a-ufuid')}
                    >
                      {t.writer.modeUfuid}
                    </button>
                    <button
                      id="mode-emu-slot"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'emu-slot'}
                      className={`seg-btn ${writeMode === 'emu-slot' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('emu-slot')}
                    >
                      {t.writer.modeEmu}
                    </button>
                  </div>

                  {writeMode === 'fuid-gen2' && (
                    <div className="mode-hint">
                      {t.writer.hintFuidBefore}
                      <strong>FUID</strong>
                      {t.writer.hintFuidAfter}
                    </div>
                  )}

                  {writeMode === 'gen1a-ufuid' && (
                    <>
                      <div className="mode-hint warn">
                        {t.writer.hintUfuidBefore}
                        <strong>UFUID</strong>
                        {t.writer.hintUfuidAfter}
                      </div>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={sealUfuidAfterWrite}
                          onChange={(e) => onToggleSealAfterWrite(e.target.checked)}
                        />
                        <span>{t.writer.sealAfterVerify}</span>
                      </label>
                      {sealUfuidAfterWrite && (
                        <label className="checkbox-row" style={{ color: 'var(--warn)', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={confirmSealCheck}
                            onChange={(e) => setConfirmSealCheck(e.target.checked)}
                          />
                          <span>{t.writer.sealConfirmText}</span>
                        </label>
                      )}
                    </>
                  )}

                  {writeMode === 'emu-slot' && (
                    <>
                      <div className="mode-hint">{t.writer.hintEmu}</div>
                      <div className="slot-grid">
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`slot-btn ${emuSlot === s ? 'active' : ''}`}
                            onClick={() => onChangeEmuSlot(s)}
                          >
                            {t.writer.slot(s + 1)}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  {/* Detected Tag Badge */}
                  {lastInspection && (
                    <div
                      className={`inline-alert ${
                        lastInspection.kind === 'locked-other' ? 'error' : 'info'
                      }`}
                    >
                      <ScanLine size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>
                        <strong className="mono">{formatUidSpaced(lastInspection.uid)}</strong> ·{' '}
                        {lastInspection.summary}
                      </div>
                    </div>
                  )}

                  {/* Action Buttons */}
                  <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                    {writeMode !== 'emu-slot' && (
                      <button
                        id="btn-detect-tag"
                        type="button"
                        className="btn btn-secondary btn-lg"
                        disabled={!device || busy}
                        onClick={onDetectTag}
                        title={t.writer.detectTitle}
                      >
                        <ScanLine size={16} />
                        {t.writer.detect}
                      </button>
                    )}
                    <button
                      id="btn-write-tag"
                      type="button"
                      className="btn btn-primary btn-lg btn-full"
                      disabled={!canWrite}
                      onClick={onWrite}
                    >
                      {busy ? (
                        <Loader2 size={16} className="spinner" />
                      ) : writeMode === 'emu-slot' ? (
                        <Radio size={16} />
                      ) : (
                        <Zap size={16} />
                      )}
                      {writeMode === 'emu-slot'
                        ? t.writer.loadIntoSlot(emuSlot + 1)
                        : t.writer.writeAndVerify}
                    </button>
                  </div>

                  {writeMode === 'gen1a-ufuid' && !busy && device && (
                    <button
                      type="button"
                      className="btn btn-warn btn-sm btn-full"
                      onClick={onSealOnly}
                      title={t.writer.sealOnlyTitle}
                    >
                      <Lock size={13} /> {t.writer.sealOnly}
                    </button>
                  )}

                  {!device && (
                    <p style={{ margin: 0, fontSize: 12, color: 'var(--text-faint)', textAlign: 'center', textWrap: 'pretty' }}>
                      {t.writer.connectPrompt}
                    </p>
                  )}

                  {/* Progress */}
                  {progress && (
                    <div className="progress-wrap">
                      <div className="progress-label">
                        <span>{progress.label}</span>
                        <span className="mono">
                          {Math.round((progress.current / Math.max(1, progress.total)) * 100)}%
                        </span>
                      </div>
                      <div className="progress-track">
                        <div
                          className="progress-fill"
                          style={{
                            width: `${Math.min(100, (progress.current / Math.max(1, progress.total)) * 100)}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {/* Console Log */}
                  {logs.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div className="section-label">
                        <span>{t.writer.activityLog}</span>
                        <button
                          type="button"
                          onClick={onClearLogs}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--text-faint)',
                            padding: 0,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 3,
                            fontSize: 11,
                          }}
                        >
                          <Trash2 size={11} /> {t.writer.clear}
                        </button>
                      </div>
                      <div className="log-console" role="log" aria-live="polite">
                        {logs.map((entry) => (
                          <div key={entry.id} className={`log-line ${entry.level}`}>
                            <span className="log-time">{entry.time}</span>
                            <span className="log-msg">{entry.message}</span>
                          </div>
                        ))}
                        <div ref={logEndRef} />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Export Section */}
              <div className="panel-section">
                <div className="section-label">
                  <span>{isIosCuguiFlow ? t.writer.otherExportFormats : t.writer.exportTagFiles}</span>
                </div>
                <div className="export-stack">
                  {!isIosCuguiFlow && (
                    <button
                      id="btn-export-cugui"
                      type="button"
                      className="btn btn-secondary btn-sm btn-full"
                      disabled={!activeBytes}
                      onClick={() => void handleExportCugui(false)}
                      title={t.writer.exportCuguiTitle}
                    >
                      <Download size={12} /> {t.writer.saveForCugui}
                    </button>
                  )}
                  <div className="export-grid">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!activeBytes}
                      onClick={() => handleExport('bin')}
                    >
                      <Download size={12} /> .bin
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!activeBytes}
                      onClick={() => handleExport('json')}
                      title={t.writer.exportPm3Title}
                    >
                      <Download size={12} /> PM3
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!activeBytes}
                      onClick={() => handleExport('nfc')}
                    >
                      <Download size={12} /> .nfc
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={!activeBytes}
                      onClick={() => handleExport('key')}
                    >
                      <Download size={12} /> {t.writer.keys}
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
      <Spool3DModal
        open={show3D && show3DModal}
        onClose={() => setShow3DModal(false)}
        title={displayTitle}
        subtitle={displayEyebrow}
        colors={colors}
        alpha={alpha}
        subtype={subtypeLabel}
        variantId={activeMeta?.variantId ?? ''}
        weightGrams={activeMeta?.weightGrams ?? selectedVariant?.weightGrams ?? 1000}
      />
    </>
  )
}
