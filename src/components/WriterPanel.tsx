import React, { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Lock,
  PanelRightClose,
  Radio,
  RefreshCw,
  ScanLine,
  ShieldAlert,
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
import { SpoolSwatch } from './SpoolSwatch'
import { Spool3D } from './Spool3D'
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
  const [confirmSealCheck, setConfirmSealCheck] = useState(false)
  const [show3DModal, setShow3DModal] = useState(false)
  const [cuguiStatus, setCuguiStatus] = useState<string | null>(null)
  const logEndRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) setShow3DModal(false)
  }, [open])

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
      : 'Select a filament'
  const displayEyebrow = customDump
    ? `Custom ${customDump.sourceFormat.toUpperCase()} Dump`
    : filament
      ? `${filament.category} · ${filament.subtype}`
      : 'Writer Studio'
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
      setCuguiStatus(`Save ${filename} (e.g. to Files), then open Chameleon Ultra GUI → Saved Cards → + to import.`)
    } else if (outcome === 'downloaded') {
      setCuguiStatus(`Saved ${filename} — open Chameleon Ultra GUI → Saved Cards → + to import.`)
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
        aria-label="Tag writer inspector"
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
              <span className="writer-panel-header-text">Inspector</span>
            )}
          </div>
          <button
            id="btn-collapse-writer"
            type="button"
            className="icon-btn square writer-collapse-btn"
            aria-label="Collapse inspector panel"
            title="Collapse inspector panel"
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
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>Choose a filament to write</p>
              <p style={{ margin: '6px 0 0', fontSize: 12.5 }}>
                Pick any Bambu filament from the library, or import your own <code>.bin</code>, <code>.json</code>, or <code>.nfc</code> dump.
              </p>
            </div>
          ) : (
            <>
              {open && !show3DModal && (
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
                      title="Remove custom dump"
                      onClick={onClearCustom}
                    >
                      <X size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`icon-btn square ${favorite ? 'active' : ''}`}
                      style={favorite ? { color: '#eab308' } : undefined}
                      title={favorite ? 'Remove favorite' : 'Add favorite'}
                      onClick={onToggleFavorite}
                    >
                      <Star size={15} fill={favorite ? 'currentColor' : 'none'} />
                    </button>
                  )}
                </div>
              </div>

              {/* Variant & UID Selection */}
              {!customDump && filament && selectedVariant && (
                <div className="panel-section">
                  {filament.variants.length > 1 && (
                    <>
                      <div className="section-label">
                        <span>Variant ({filament.variants.length})</span>
                      </div>
                      <select
                        id="select-variant"
                        className="field-select"
                        value={variantIndex}
                        onChange={(e) => onChangeVariant(Number(e.target.value))}
                      >
                        {filament.variants.map((v, i) => (
                          <option key={`${v.variantId}-${v.weightGrams}-${v.colorRgba}-${i}`} value={i}>
                            {v.variantId || 'Standard'} · {v.weightGrams}g · {v.diameterMm}mm
                            {v.colors.length > 1 ? ' · Dual Color' : ''}
                            {` (${v.uids.length} UID${v.uids.length > 1 ? 's' : ''})`}
                          </option>
                        ))}
                      </select>
                    </>
                  )}

                  <div className="section-label" style={{ marginTop: filament.variants.length > 1 ? 4 : 0 }}>
                    <span>Tag UID / Serial</span>
                    <span className="mono" style={{ fontSize: 10.5, fontWeight: 500 }}>
                      {selectedVariant.uids.length} bundled ({selectedVariant.totalSourceScans} scanned)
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
                        title="Cycle to next verified UID (useful for multiple spools in the same AMS)"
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
                    <span>Decoded Tag Specs</span>
                    <span className="mono" style={{ fontSize: 10.5 }}>
                      {formatProductionDate(prodDate)}
                    </span>
                  </div>
                  <div className="spec-grid">
                    <div className="spec-cell">
                      <span className="spec-key">Hotend Temp</span>
                      <span className="spec-val">
                        {activeMeta.minHotendC && activeMeta.maxHotendC
                          ? `${activeMeta.minHotendC}–${activeMeta.maxHotendC} °C`
                          : '—'}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">Bed Temp</span>
                      <span className="spec-val">{activeMeta.bedTempC ? `${activeMeta.bedTempC} °C` : '—'}</span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">Drying Profile</span>
                      <span className="spec-val">
                        {activeMeta.dryingTempC
                          ? `${activeMeta.dryingTempC} °C / ${activeMeta.dryingTimeH}h`
                          : 'None'}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">Spool Weight</span>
                      <span className="spec-val">
                        {activeMeta.weightGrams ? `${activeMeta.weightGrams} g` : '—'}
                        {activeMeta.filamentLengthM ? ` · ${activeMeta.filamentLengthM} m` : ''}
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">Diameter / Nozzle</span>
                      <span className="spec-val">
                        {activeMeta.diameterMm} mm / {activeMeta.nozzleDiameterMm} mm
                      </span>
                    </div>
                    <div className="spec-cell">
                      <span className="spec-key">Spool Width</span>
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
                      {activeMeta.keysMatchKdf ? <CheckCircle2 size={11} /> : <XCircle size={11} />} HKDF Keys
                    </span>
                    <span className={`verify-pill ${activeMeta.signaturePresent ? '' : 'bad'}`}>
                      {activeMeta.signaturePresent ? <CheckCircle2 size={11} /> : <XCircle size={11} />} RSA-2048 Sig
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

              {/* Chameleon Ultra Writer Controls */}
              {isIosCuguiFlow ? (
                <div className="panel-section">
                  <div className="section-label">
                    <span>Chameleon Ultra GUI</span>
                    <span style={{ fontSize: 10.5, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
                      iOS Safari · Zero Expiration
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
                    Save for Chameleon GUI (.json)
                  </button>

                  {cuguiStatus && (
                    <div className="inline-alert info" role="status">
                      <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                      <div>{cuguiStatus}</div>
                    </div>
                  )}

                  <ol className="cugui-steps">
                    <li>
                      Tap <strong>Save for Chameleon GUI</strong> and save the file (e.g. <strong>Save to Files</strong>).
                    </li>
                    <li>
                      Open{' '}
                      <a
                        href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
                        target="_blank"
                        rel="noreferrer"
                      >
                        <strong>Chameleon Ultra GUI</strong> <ExternalLink size={10} style={{ verticalAlign: 'middle' }} />
                      </a>{' '}
                      → <strong>Saved Cards</strong> → <strong>+</strong> and import the saved <code>.json</code> file. Name &amp; color load automatically.
                    </li>
                    <li>
                      Tap the card → <strong>Write to Tag</strong> (use <strong>FUID</strong> for Bambu AMS) or assign it to an <strong>Emulator Slot</strong>.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="panel-section">
                  <div className="section-label">
                    <span>Write Target</span>
                    <span style={{ fontSize: 10.5, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
                      LED side of Chameleon
                    </span>
                  </div>

                  <div className="segmented" role="tablist" aria-label="Write target mode">
                    <button
                      id="mode-fuid-gen2"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'fuid-gen2'}
                      className={`seg-btn ${writeMode === 'fuid-gen2' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('fuid-gen2')}
                    >
                      FUID / Gen2
                    </button>
                    <button
                      id="mode-gen1a-ufuid"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'gen1a-ufuid'}
                      className={`seg-btn ${writeMode === 'gen1a-ufuid' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('gen1a-ufuid')}
                    >
                      UFUID / Gen1a
                    </button>
                    <button
                      id="mode-emu-slot"
                      role="tab"
                      type="button"
                      aria-selected={writeMode === 'emu-slot'}
                      className={`seg-btn ${writeMode === 'emu-slot' ? 'active' : ''}`}
                      onClick={() => onChangeWriteMode('emu-slot')}
                    >
                      Emulator Slot
                    </button>
                  </div>

                  {writeMode === 'fuid-gen2' && (
                    <div className="mode-hint">
                      Writes Sectors 1–15 and Sector 0 data blocks first, then <strong>Block 0 (UID)</strong>, and finally Sector 0 keys/ACL. Best for write-once <strong>FUID</strong> tags (recommended for Bambu AMS).
                    </div>
                  )}

                  {writeMode === 'gen1a-ufuid' && (
                    <>
                      <div className="mode-hint warn">
                        Plain Gen1a tags are rejected by Bambu AMS. Only use <strong>UFUID</strong> (sealable) tags and seal them after verifying.
                      </div>
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={sealUfuidAfterWrite}
                          onChange={(e) => onToggleSealAfterWrite(e.target.checked)}
                        />
                        <span>Seal UFUID after 64/64 verify (required for AMS)</span>
                      </label>
                      {sealUfuidAfterWrite && (
                        <label className="checkbox-row" style={{ color: 'var(--warn)', fontWeight: 500 }}>
                          <input
                            type="checkbox"
                            checked={confirmSealCheck}
                            onChange={(e) => setConfirmSealCheck(e.target.checked)}
                          />
                          <span>I understand sealing permanently locks Block 0 / magic backdoor.</span>
                        </label>
                      )}
                    </>
                  )}

                  {writeMode === 'emu-slot' && (
                    <>
                      <div className="mode-hint">
                        Uploads this complete Bambu tag into an onboard Chameleon Ultra HF slot and switches to Emulator mode — great for testing without blank tags.
                      </div>
                      <div className="slot-grid">
                        {[0, 1, 2, 3, 4, 5, 6, 7].map((s) => (
                          <button
                            key={s}
                            type="button"
                            className={`slot-btn ${emuSlot === s ? 'active' : ''}`}
                            onClick={() => onChangeEmuSlot(s)}
                          >
                            Slot {s + 1}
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
                        title="Non-destructively inspect the tag on Chameleon Ultra"
                      >
                        <ScanLine size={16} />
                        Detect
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
                        ? `Load into Slot ${emuSlot + 1}`
                        : 'Write & Verify Tag'}
                    </button>
                  </div>

                  {writeMode === 'gen1a-ufuid' && !busy && device && (
                    <button
                      type="button"
                      className="btn btn-warn btn-sm btn-full"
                      onClick={onSealOnly}
                      title="Send UFUID seal sequence to an already-written UFUID tag"
                    >
                      <Lock size={13} /> Seal Placed UFUID Tag Only…
                    </button>
                  )}

                  {!device && (
                    <p style={{ margin: 0, fontSize: 11.5, color: 'var(--text-faint)', textAlign: 'center' }}>
                      Connect your Chameleon Ultra above via USB or Bluetooth to write tags.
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
                        <span>Activity Log</span>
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
                          <Trash2 size={11} /> Clear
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
                  <span>{isIosCuguiFlow ? 'Other Export Formats' : 'Export Tag Files'}</span>
                </div>
                <div className="export-stack">
                  {!isIosCuguiFlow && (
                    <button
                      id="btn-export-cugui"
                      type="button"
                      className="btn btn-secondary btn-sm btn-full"
                      disabled={!activeBytes}
                      onClick={() => void handleExportCugui(false)}
                      title="Native Chameleon Ultra GUI saved-card JSON (imports with name & color)"
                    >
                      <Download size={12} /> Save for Chameleon GUI (.json)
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
                      title="Proxmark3 mfc v2 JSON dump"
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
                      <Download size={12} /> keys
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
      <Spool3DModal
        open={show3DModal}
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
