import React, { useEffect, useRef, useState } from 'react'
import {
  BookOpen,
  Check,
  Globe,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  ScanLine,
  Sun,
  Upload,
} from 'lucide-react'
import type { DeviceInfo } from '../types'
import { LOCALE_OPTIONS, useI18n } from '../i18n'

interface HeaderProps {
  device: DeviceInfo | null
  filamentCount: number
  variantCount: number
  theme: 'light' | 'dark'
  writerOpen: boolean
  guideOpen: boolean
  onToggleGuide: () => void
  onToggleWriter: () => void
  onToggleTheme: () => void
  onOpenScan: () => void
  onOpenImport: () => void
  onToggleConnFocus: () => void
}

export const Header: React.FC<HeaderProps> = ({
  device,
  filamentCount,
  variantCount,
  theme,
  writerOpen,
  guideOpen,
  onToggleGuide,
  onToggleWriter,
  onToggleTheme,
  onOpenScan,
  onOpenImport,
  onToggleConnFocus,
}) => {
  const { locale, isAuto, setLocale, useAutoLocale, t } = useI18n()
  const [langOpen, setLangOpen] = useState(false)
  const langWrapRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!langOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (langWrapRef.current && !langWrapRef.current.contains(e.target as Node)) {
        setLangOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLangOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [langOpen])

  const activeLocaleOption = LOCALE_OPTIONS.find((o) => o.value === locale) ?? LOCALE_OPTIONS[0]

  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <img src="./icons/icon-192.png" alt={t.header.iconAlt} className="brand-icon" />
          <div className="brand-text">
            <h1 className="brand-title">
              Bambu RFID<span className="hide-xs">{t.header.brandSuffix}</span>
            </h1>
            <span className="brand-subtitle">
              {filamentCount > 0
                ? t.header.subtitleWithCounts(filamentCount, variantCount)
                : t.header.subtitleDefault}
            </span>
          </div>
        </div>

        <div className="header-actions">
          <button
            id="btn-header-device"
            type="button"
            className={`device-status-btn ${device ? 'connected' : ''}`}
            onClick={onToggleConnFocus}
            title={
              device
                ? t.header.connectedVia(device.transport === 'serial' ? 'USB' : 'BLE')
                : t.header.connectChameleon
            }
          >
            <span className={`status-dot ${device ? 'online' : ''}`} />
            {device ? (
              <span className="device-status-text">
                {device.transport === 'serial' ? 'USB' : 'BLE'}
                {device.batteryPercent !== null ? ` · ${device.batteryPercent}%` : ''}
              </span>
            ) : (
              <span className="device-status-text">
                <span className="hide-xs">{t.header.notConnected}</span>
                <span className="show-xs">{t.header.offline}</span>
              </span>
            )}
          </button>

          <button
            id="btn-open-guide"
            type="button"
            className={`icon-btn ${guideOpen ? 'active' : ''}`}
            onClick={onToggleGuide}
            aria-pressed={guideOpen}
            aria-label={guideOpen ? t.header.guideOpenLabel : t.header.guideClosedLabel}
            title={t.header.guideTitle}
          >
            <BookOpen size={15} />
            <span className="hide-sm">{t.header.guide}</span>
          </button>

          <button
            id="btn-open-scan"
            type="button"
            className="icon-btn"
            onClick={onOpenScan}
            title={t.header.scanTitle}
            aria-label={t.header.scanTag}
          >
            <ScanLine size={15} />
            <span className="hide-xs">{t.header.scanTag}</span>
          </button>

          <button
            id="btn-open-import"
            type="button"
            className="icon-btn"
            onClick={onOpenImport}
            title={t.header.importTitle}
            aria-label={t.header.import}
          >
            <Upload size={15} />
            <span className="hide-xs">{t.header.import}</span>
          </button>

          <button
            id="btn-toggle-writer"
            type="button"
            className="icon-btn"
            onClick={onToggleWriter}
            aria-expanded={writerOpen}
            aria-label={writerOpen ? t.header.inspectorCollapse : t.header.inspectorExpand}
            title={writerOpen ? t.header.inspectorCollapse : t.header.inspectorExpand}
          >
            {writerOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span className="hide-sm">{t.header.inspector}</span>
          </button>

          <div ref={langWrapRef} className="lang-menu-wrap">
            <button
              id="btn-open-lang"
              type="button"
              className={`icon-btn lang-btn ${langOpen ? 'active' : ''}`}
              aria-haspopup="menu"
              aria-expanded={langOpen}
              aria-label={t.header.languageLabel}
              title={t.header.languageLabel}
              onClick={() => setLangOpen((v) => !v)}
            >
              <Globe size={15} />
              <span className="hide-sm lang-btn-code">{activeLocaleOption.shortLabel}</span>
            </button>

            {langOpen && (
              <div className="lang-menu" role="menu" aria-label={t.header.languageLabel}>
                <button
                  id="btn-lang-auto"
                  type="button"
                  role="menuitemradio"
                  aria-checked={isAuto}
                  className={`lang-option ${isAuto ? 'active' : ''}`}
                  onClick={() => {
                    useAutoLocale()
                    setLangOpen(false)
                  }}
                >
                  <span>{t.header.languageAuto}</span>
                  {isAuto && <Check size={14} />}
                </button>
                <div className="lang-menu-sep" role="separator" />
                {LOCALE_OPTIONS.map((opt) => {
                  const selected = !isAuto && locale === opt.value
                  return (
                    <button
                      key={opt.value}
                      id={`btn-lang-${opt.value}`}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className={`lang-option ${selected ? 'active' : ''}`}
                      onClick={() => {
                        setLocale(opt.value)
                        setLangOpen(false)
                      }}
                    >
                      <span>{opt.label}</span>
                      {selected && <Check size={14} />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <button
            id="btn-toggle-theme"
            type="button"
            className="icon-btn square"
            onClick={onToggleTheme}
            aria-label={t.header.switchTheme(theme === 'light' ? 'dark' : 'light')}
            title={t.header.switchTheme(theme === 'light' ? 'dark' : 'light')}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </div>
    </header>
  )
}
