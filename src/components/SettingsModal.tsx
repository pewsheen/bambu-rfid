import React, { useEffect, useState } from 'react'
import {
  Check,
  Database,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import type { LibraryCatalog } from '../types'
import {
  ACCENT_THEMES,
  clearPwaCache,
  type AccentTheme,
  type ThemeMode,
} from '../lib/libraryStore'
import { APP_BUILD } from '../lib/appVersion'
import { useI18n } from '../i18n'

interface SettingsModalProps {
  open: boolean
  themeMode: ThemeMode
  resolvedTheme: 'light' | 'dark'
  accentTheme: AccentTheme
  show3D: boolean
  catalog: LibraryCatalog | null
  favoritesCount: number
  historyCount: number
  onChangeThemeMode: (mode: ThemeMode) => void
  onChangeAccentTheme: (accent: AccentTheme) => void
  onChangeShow3D: (enabled: boolean) => void
  onClearStorage: () => number
  onClose: () => void
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  themeMode,
  resolvedTheme,
  accentTheme,
  show3D,
  catalog,
  favoritesCount,
  historyCount,
  onChangeThemeMode,
  onChangeAccentTheme,
  onChangeShow3D,
  onClearStorage,
  onClose,
}) => {
  const { t } = useI18n()
  const [clearingCache, setClearingCache] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [needsReload, setNeedsReload] = useState(false)

  useEffect(() => {
    if (!open) {
      setStatusMessage(null)
      setNeedsReload(false)
      return
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  const handleClearCache = async () => {
    setClearingCache(true)
    setStatusMessage(null)
    try {
      const { cachesDeleted, workersUnregistered } = await clearPwaCache()
      setStatusMessage(t.settings.cacheCleared(cachesDeleted, workersUnregistered))
      setNeedsReload(true)
    } finally {
      setClearingCache(false)
    }
  }

  const handleClearStorage = () => {
    if (!window.confirm(t.settings.clearStorageConfirm)) return
    const removed = onClearStorage()
    setStatusMessage(t.settings.storageCleared(removed))
    setNeedsReload(false)
  }

  const libraryDate = (catalog?.sourceCommitDate ?? catalog?.generatedAt)?.slice(0, 10) ?? null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card modal-settings"
        role="dialog"
        aria-modal="true"
        aria-label={t.settings.ariaLabel}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3 className="modal-title">{t.settings.title}</h3>
          <button
            id="btn-close-settings"
            type="button"
            className="icon-btn square"
            onClick={onClose}
            aria-label={t.settings.closeAria}
          >
            <X size={15} />
          </button>
        </div>

        {/* Appearance: System / Light / Dark */}
        <div className="settings-section">
          <div className="settings-heading">{t.settings.appearance}</div>
          <div className="segmented" role="radiogroup" aria-label={t.settings.appearance}>
            {(
              [
                { id: 'system', label: t.settings.modeSystem, Icon: Monitor },
                { id: 'light', label: t.settings.modeLight, Icon: Sun },
                { id: 'dark', label: t.settings.modeDark, Icon: Moon },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                id={`btn-theme-mode-${id}`}
                type="button"
                role="radio"
                aria-checked={themeMode === id}
                className={`seg-btn ${themeMode === id ? 'active' : ''}`}
                style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}
                onClick={() => onChangeThemeMode(id)}
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Color Theme */}
        <div className="settings-section">
          <div className="settings-heading">{t.settings.theme}</div>
          <div className="accent-grid" role="radiogroup" aria-label={t.settings.theme}>
            {ACCENT_THEMES.map((item) => {
              const active = accentTheme === item.id
              const dotColor = resolvedTheme === 'dark' ? item.darkSwatch : item.swatch
              return (
                <button
                  key={item.id}
                  id={`btn-accent-${item.id}`}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  className={`accent-swatch-btn ${active ? 'active' : ''}`}
                  onClick={() => onChangeAccentTheme(item.id)}
                >
                  <span className="accent-dot" style={{ background: dotColor }}>
                    {active && <Check size={10} strokeWidth={3} />}
                  </span>
                  <span>{t.settings.accents[item.id]}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Display: 3D Model Toggle */}
        <div className="settings-section">
          <div className="settings-heading">{t.settings.display}</div>
          <div className="settings-toggle-row">
            <div className="settings-toggle-text">
              <span className="settings-toggle-title">{t.settings.show3dTitle}</span>
              <span className="settings-toggle-desc">{t.settings.show3dDesc}</span>
            </div>
            <button
              id="btn-toggle-3d"
              type="button"
              role="switch"
              aria-checked={show3D}
              aria-label={t.settings.show3dTitle}
              className="toggle-switch"
              onClick={() => onChangeShow3D(!show3D)}
            >
              <span className="toggle-switch-thumb" />
            </button>
          </div>
        </div>

        {/* Cache & Storage Maintenance */}
        <div className="settings-section">
          <div className="section-label">
            <span>{t.settings.storage}</span>
            <span style={{ fontSize: 11, fontWeight: 500, textTransform: 'none', letterSpacing: 0 }}>
              {t.settings.storageSummary(favoritesCount, historyCount)}
            </span>
          </div>
          <div className="settings-maintenance-grid">
            <button
              id="btn-clear-pwa-cache"
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={clearingCache}
              onClick={() => void handleClearCache()}
            >
              <RefreshCw size={13} className={clearingCache ? 'spinner' : undefined} />
              <span>{clearingCache ? t.settings.clearingCache : t.settings.clearCache}</span>
            </button>
            <button
              id="btn-clear-storage"
              type="button"
              className="btn btn-danger btn-sm"
              onClick={handleClearStorage}
            >
              <Trash2 size={13} />
              <span>{t.settings.clearStorage}</span>
            </button>
          </div>

          {statusMessage && (
            <div className="inline-alert info" role="status" style={{ alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ display: 'inline-flex', alignItems: 'flex-start', gap: 6 }}>
                <Database size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                <span>{statusMessage}</span>
              </span>
              {needsReload && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ flexShrink: 0, height: 26, padding: '0 9px' }}
                  onClick={() => window.location.reload()}
                >
                  {t.settings.reloadNow}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Version Info Footer */}
        <div className="settings-version-footer">
          <div className="settings-version-row">
            <span className="settings-version-key">{t.settings.appVersion}</span>
            <span className="settings-version-val">
              {APP_BUILD.commitUrl ? (
                <a
                  className="mono commit-link"
                  href={APP_BUILD.commitUrl}
                  target="_blank"
                  rel="noreferrer"
                  title={t.app.viewCommitTitle(APP_BUILD.repo, APP_BUILD.commit)}
                >
                  {APP_BUILD.version}
                </a>
              ) : (
                <span className="mono">{APP_BUILD.version}</span>
              )}
            </span>
          </div>

          <div className="settings-version-block">
            <div className="settings-version-row">
              <span className="settings-version-key">{t.settings.libraryVersion}</span>
              <span className="settings-version-val">
                {catalog ? (
                  <>
                    <a
                      className="mono commit-link"
                      href={`https://github.com/${catalog.sourceRepo}/commit/${catalog.sourceCommit}`}
                      target="_blank"
                      rel="noreferrer"
                      title={t.app.viewCommitTitle(catalog.sourceRepo, catalog.sourceCommit)}
                    >
                      @{catalog.sourceCommit}
                    </a>
                    {libraryDate && (
                      <>
                        <span className="footer-sep" aria-hidden="true">·</span>
                        <span>{t.app.footerLibUpdated(libraryDate)}</span>
                      </>
                    )}
                  </>
                ) : (
                  <span>—</span>
                )}
              </span>
            </div>
            <a
              className="settings-version-repo mono"
              href={
                catalog
                  ? `https://github.com/${catalog.sourceRepo}`
                  : 'https://github.com/queengooborg/Bambu-Lab-RFID-Library'
              }
              target="_blank"
              rel="noreferrer"
            >
              {catalog?.sourceRepo ?? 'queengooborg/Bambu-Lab-RFID-Library'}
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
