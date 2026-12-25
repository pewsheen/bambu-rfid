import React from 'react'
import { Download, Loader2, ScanLine, Search, X } from 'lucide-react'
import type { DeviceInfo, TagInspection } from '../types'
import { formatProductionDate, formatUidSpaced, triggerFileDownload } from '../lib/bambuRfid'
import { SpoolSwatch } from './SpoolSwatch'

import { useI18n } from '../i18n'

interface ScanModalProps {
  open: boolean
  onClose: () => void
  device: DeviceInfo | null
  scanning: boolean
  result: TagInspection | null
  error: string | null
  onScan: (readFullDump: boolean) => void
  onMatchInLibrary: (metaVariantId: string, metaUid: string) => void
}

export const ScanModal: React.FC<ScanModalProps> = ({
  open,
  onClose,
  device,
  scanning,
  result,
  error,
  onScan,
  onMatchInLibrary,
}) => {
  const { t } = useI18n()
  if (!open) return null

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label={t.scan.ariaLabel}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">{t.scan.title}</h3>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label={t.scan.closeAria}>
            <X size={16} />
          </button>
        </div>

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

        {error && <div className="inline-alert error">{error}</div>}

        {result && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginTop: 6 }}>
            <div className="spec-grid">
              <div className="spec-cell">
                <span className="spec-key">UID</span>
                <span className="spec-val mono">{formatUidSpaced(result.uid)}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-key">ATQA / SAK</span>
                <span className="spec-val mono">
                  {result.atqa} / {result.sak}
                </span>
              </div>
              <div className="spec-cell">
                <span className="spec-key">{t.scan.backdoor}</span>
                <span className="spec-val">{result.gen1aUnlocked ? t.scan.unlocked : t.scan.no}</span>
              </div>
              <div className="spec-cell">
                <span className="spec-key">{t.scan.sector0Key}</span>
                <span className="spec-val">
                  {result.bambuKeySector0
                    ? t.scan.keyBambu
                    : result.defaultKeySector0
                      ? t.scan.keyDefault
                      : t.scan.keyLocked}
                </span>
              </div>
            </div>

            <div className="mode-hint">{result.summary}</div>

            {result.bambuMeta && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, background: 'var(--surface-subtle)', padding: 12, borderRadius: 12 }}>
                <SpoolSwatch colors={result.bambuMeta.colors} alpha={result.bambuMeta.alpha} size={48} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {result.bambuMeta.detailedType || result.bambuMeta.filamentType}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                    {result.bambuMeta.variantId} · {result.bambuMeta.materialId} · {result.bambuMeta.weightGrams}g ·{' '}
                    {formatProductionDate(result.bambuMeta.productionDate)}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 2 }} className="mono">
                    {result.bambuMeta.colors.join(' / ')}
                    {result.readBlocks ? t.scan.readBlocks(result.readBlocks) : ''}
                  </div>
                </div>
              </div>
            )}

            <div style={{ display: 'flex', gap: 8 }}>
              {result.bambuMeta && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm btn-full"
                  onClick={() => {
                    onMatchInLibrary(result.bambuMeta!.variantId, result.uid)
                    onClose()
                  }}
                >
                  <Search size={13} /> {t.scan.findInLibrary}
                </button>
              )}
              {result.rawDump && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => triggerFileDownload(result.rawDump!, `hf-mf-${result.uid}-scan.bin`)}
                >
                  <Download size={13} /> {t.scan.saveBin}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
