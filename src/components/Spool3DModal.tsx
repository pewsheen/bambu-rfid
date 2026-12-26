import React, { useEffect } from 'react'
import { X } from 'lucide-react'
import { Spool3D } from './Spool3DLazy'

import { useI18n } from '../i18n'

interface Spool3DModalProps {
  open: boolean
  onClose: () => void
  title: string
  subtitle: string
  colors: string[]
  alpha: number
  subtype: string
  variantId: string
  weightGrams: number
}

export const Spool3DModal: React.FC<Spool3DModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  colors,
  alpha,
  subtype,
  variantId,
  weightGrams,
}) => {
  const { t } = useI18n()

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="modal-backdrop"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t.spool3d.modalAria(title)}
    >
      <div className="modal-card modal-3d" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <div className="writer-eyebrow">{subtitle}</div>
            <h3 className="modal-title">{title}</h3>
          </div>
          <button
            type="button"
            className="icon-btn square"
            onClick={onClose}
            aria-label={t.spool3d.modalCloseAria}
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-3d-viewport">
          <Spool3D
            colors={colors}
            alpha={alpha}
            subtype={subtype}
            materialLabel={subtype}
            variantId={variantId}
            weightGrams={weightGrams}
            height={420}
            fullscreen
            autoRotateDefault={false}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {colors.map((c, i) => (
              <span key={`${c}-${i}`} className="code-chip" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 99, background: c, border: '1px solid rgba(0,0,0,0.2)' }} />
                {c}
              </span>
            ))}
            {variantId && <span className="code-chip">{variantId}</span>}
          </div>
          <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>
            {t.spool3d.modalHint}
          </span>
        </div>
      </div>
    </div>
  )
}
