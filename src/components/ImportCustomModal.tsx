import React, { useRef, useState } from 'react'
import { FileUp, X } from 'lucide-react'
import type { CustomDumpEntry } from '../types'
import { parseAndVerifyBambuDump, parseImportedDumpFile } from '../lib/bambuRfid'

interface ImportCustomModalProps {
  open: boolean
  onClose: () => void
  onImport: (entry: CustomDumpEntry) => void
}

export const ImportCustomModal: React.FC<ImportCustomModalProps> = ({
  open,
  onClose,
  onImport,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [dragover, setDragover] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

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

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true" aria-label="Import custom dump">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">Import Custom Tag Dump</h3>
          <button type="button" className="icon-btn square" onClick={onClose} aria-label="Close import dialog">
            <X size={16} />
          </button>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
          Load any MIFARE Classic 1K dump (<code>1024</code> bytes) from Proxmark3 or Flipper Zero. BCC, access bits, HKDF keys, and RSA signature are validated before writing.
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
          <FileUp size={26} style={{ color: 'var(--accent)', marginBottom: 6 }} />
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>
            {loading ? 'Validating dump…' : 'Drop .bin, .json, or .nfc file here'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }}>
            or click to browse from your Mac, PC, or iPhone Files
          </div>
        </div>

        {error && <div className="inline-alert error">{error}</div>}
      </div>
    </div>
  )
}
