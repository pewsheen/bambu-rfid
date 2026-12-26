import React, { useEffect, useRef, useState } from 'react'
import { Download, FileDown, Loader2, ScanLine, Search, X } from 'lucide-react'
import type { CustomDumpEntry, DeviceInfo, TagInspection } from '../types'
import {
  formatProductionDate,
  formatUidSpaced,
  parseAndVerifyBambuDump,
  parseImportedDumpFile,
  triggerFileDownload,
} from '../lib/bambuRfid'
import { SpoolSwatch } from './SpoolSwatch'
import { useI18n } from '../i18n'

type ImportTab = 'file' | 'scan'

interface ImportCustomModalProps {
  open: boolean
  onClose: () => void
  onImport: (entry: CustomDumpEntry) => void
  device: DeviceInfo | null
  scanning: boolean
  scanResult: TagInspection | null
  scanError: string | null
  onScan: (readFullDump: boolean) => void
  onMatchInLibrary: (metaVariantId: string, metaUid: string) => void
}

export const ImportCustomModal: React.FC<ImportCustomModalProps> = ({
  open,
  onClose,
  onImport,
  device,
  scanning,
  scanResult,
  scanError,
  onScan,
  onMatchInLibrary,
}) => {
  const { t } = useI18n()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [tab, setTab] = useState<ImportTab>('file')
  const [dragover, setDragover] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const processFile = async (file: File) => {
    setError(null)
    setLoading(true)
    try {
      const raw = new Uint8Array(await file.arrayBuffer())
      const { bytes, format } = parseImportedDumpFile(file.name, raw)
      const meta = await parseAndVerifyBambuDump(bytes)
      const cleanName = file.name.replace(/\.(bin|json|nfc)$/i, '')
      onImport({
        id: `custom-${Date.now()}`,
        name: meta.detailedType || meta.filamentType || cleanName,
        sourceFormat: format,
        bytes,
        meta,
        addedAt: new Date().toISOString(),
      })
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  const handleLoadScannedDump = () => {
    if (!scanResult?.rawDump || !scanResult.bambuMeta) return
    const meta = scanResult.bambuMeta
    onImport({
      id: `scan-${Date.now()}`,
      name: meta.detailedType || meta.filamentType || `Tag ${scanResult.uid}`,
      sourceFormat: 'bin',
      bytes: scanResult.rawDump,
      meta,
      addedAt: new Date().toISOString(),
    })
    onClose()
  }

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.importModal.ariaLabel}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">{t.importModal.title}</h3>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label={t.importModal.closeAria}>
            <X size={16} />
          </button>
        </div>

        <div className="segmented cols-2" role="tablist" aria-label={t.importModal.title}>
          <button
            id="tab-import-file"
            type="button"
            role="tab"
            aria-selected={tab === 'file'}
            className={`seg-btn ${tab === 'file' ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            onClick={() => setTab('file')}
          >
            <FileDown size={13} />
            <span>{t.importModal.tabFile}</span>
          </button>
          <button
            id="tab-import-scan"
            type="button"
            role="tab"
            aria-selected={tab === 'scan'}
            className={`seg-btn ${tab === 'scan' ? 'active' : ''}`}
            style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            onClick={() => setTab('scan')}
          >
            <ScanLine size={13} />
            <span>{t.importModal.tabScan}</span>
          </button>
        </div>

        {tab === 'file' ? (
          <>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, textWrap: 'pretty', color: 'var(--text-muted)' }}>
              {t.importModal.descBefore}
              <code>1024</code>
              {t.importModal.descAfter}
            </p>

            <input
              ref={inputRef}
              type="file"
              accept=".bin,.json,.nfc"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void processFile(file)
                e.target.value = ''
              }}
            />

            <div
              className={`dropzone ${dragover ? 'dragover' : ''}`}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault()
                setDragover(true)
              }}
              onDragLeave={() => setDragover(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragover(false)
                const file = e.dataTransfer.files?.[0]
                if (file) void processFile(file)
              }}
            >
              <FileDown size={26} style={{ color: 'var(--accent)', marginBottom: 6 }} />
              <div style={{ fontWeight: 600, fontSize: 14 }}>
                {loading ? t.importModal.validating : t.importModal.dropPrompt}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }}>
                {t.importModal.browsePrompt}
              </div>
            </div>

            {error && <div className="inline-alert error">{error}</div>}
          </>
        ) : (
          <>
            <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55, textWrap: 'pretty', color: 'var(--text-muted)' }}>
              {t.scan.desc}
            </p>

            <div style={{ display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={!device || scanning}
                onClick={() => onScan(false)}
              >
                {scanning ? <Loader2 size={15} className="spinner" /> : <ScanLine size={15} />}
                {t.scan.quickIdentify}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!device || scanning}
                onClick={() => onScan(true)}
                title={t.scan.fullReadTitle}
              >
                {t.scan.fullRead}
              </button>
            </div>

            {!device && (
              <div className="inline-alert info">
                {t.scan.connectFirst}
              </div>
            )}

            {scanError && <div className="inline-alert error">{scanError}</div>}

            {scanResult && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 4 }}>
                <div className="spec-grid">
                  <div className="spec-cell">
                    <span className="spec-key">UID</span>
                    <span className="spec-val mono">{formatUidSpaced(scanResult.uid)}</span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-key">ATQA / SAK</span>
                    <span className="spec-val mono">
                      {scanResult.atqa} / {scanResult.sak}
                    </span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-key">{t.scan.backdoor}</span>
                    <span className="spec-val">{scanResult.gen1aUnlocked ? t.scan.unlocked : t.scan.no}</span>
                  </div>
                  <div className="spec-cell">
                    <span className="spec-key">{t.scan.sector0Key}</span>
                    <span className="spec-val">
                      {scanResult.bambuKeySector0
                        ? t.scan.keyBambu
                        : scanResult.defaultKeySector0
                          ? t.scan.keyDefault
                          : t.scan.keyLocked}
                    </span>
                  </div>
                </div>

                <div className="mode-hint">{scanResult.summary}</div>

                {scanResult.bambuMeta && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      background: 'var(--surface-subtle)',
                      padding: 12,
                      borderRadius: 12,
                    }}
                  >
                    <SpoolSwatch colors={scanResult.bambuMeta.colors} alpha={scanResult.bambuMeta.alpha} size={48} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 700, fontSize: 14 }}>
                        {scanResult.bambuMeta.detailedType || scanResult.bambuMeta.filamentType}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                        {scanResult.bambuMeta.variantId} · {scanResult.bambuMeta.materialId} ·{' '}
                        {scanResult.bambuMeta.weightGrams}g · {formatProductionDate(scanResult.bambuMeta.productionDate)}
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 2 }} className="mono">
                        {scanResult.bambuMeta.colors.join(' / ')}
                        {scanResult.readBlocks ? t.scan.readBlocks(scanResult.readBlocks) : ''}
                      </div>
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {scanResult.rawDump && scanResult.bambuMeta && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                      onClick={handleLoadScannedDump}
                    >
                      <FileDown size={13} /> {t.scan.loadIntoWriter}
                    </button>
                  )}
                  {scanResult.bambuMeta && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => {
                        onMatchInLibrary(scanResult.bambuMeta!.variantId, scanResult.uid)
                        onClose()
                      }}
                    >
                      <Search size={13} /> {t.scan.findInLibrary}
                    </button>
                  )}
                  {scanResult.rawDump && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => triggerFileDownload(scanResult.rawDump!, `hf-mf-${scanResult.uid}-scan.bin`)}
                    >
                      <Download size={13} /> {t.scan.saveBin}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
