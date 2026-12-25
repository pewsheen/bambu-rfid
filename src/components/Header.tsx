import React from 'react'
import { BookOpen, Moon, PanelRightClose, PanelRightOpen, ScanLine, Sun, Upload } from 'lucide-react'
import type { DeviceInfo } from '../types'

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
  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <img src="./icons/icon-192.png" alt="Bambu RFID Studio icon" className="brand-icon" />
          <div className="brand-text">
            <h1 className="brand-title">
              Bambu RFID<span className="hide-xs"> Studio</span>
            </h1>
            <span className="brand-subtitle">
              {filamentCount > 0
                ? `${filamentCount} filaments · ${variantCount} verified variants · Chameleon Ultra`
                : 'Filament RFID Library & Chameleon Ultra Writer'}
            </span>
          </div>
        </div>

        <div className="header-actions">
          <button
            id="btn-header-device"
            type="button"
            className={`device-status-btn ${device ? 'connected' : ''}`}
            onClick={onToggleConnFocus}
            title={device ? `Connected via ${device.transport === 'serial' ? 'USB' : 'BLE'}` : 'Connect Chameleon Ultra'}
          >
            <span className={`status-dot ${device ? 'online' : ''}`} />
            {device ? (
              <span>
                {device.transport === 'serial' ? 'USB' : 'BLE'}
                {device.batteryPercent !== null ? ` · ${device.batteryPercent}%` : ''}
              </span>
            ) : (
              <span>
                <span className="hide-xs">Not connected</span>
                <span className="show-xs">Offline</span>
              </span>
            )}
          </button>

          <button
            id="btn-open-guide"
            type="button"
            className={`icon-btn ${guideOpen ? 'active' : ''}`}
            onClick={onToggleGuide}
            aria-pressed={guideOpen}
            aria-label={guideOpen ? 'Close hardware and placement guide' : 'Open hardware and placement guide'}
            title="Hardware, tags & placement guide"
          >
            <BookOpen size={15} />
            <span className="hide-sm">Guide</span>
          </button>

          <button
            id="btn-open-scan"
            type="button"
            className="icon-btn"
            onClick={onOpenScan}
            title="Read & identify physical RFID tag"
          >
            <ScanLine size={15} />
            <span className="hide-xs">Scan Tag</span>
          </button>

          <button
            id="btn-open-import"
            type="button"
            className="icon-btn"
            onClick={onOpenImport}
            title="Import custom .bin, .json, or .nfc dump"
          >
            <Upload size={15} />
            <span className="hide-xs">Import</span>
          </button>

          <button
            id="btn-toggle-writer"
            type="button"
            className="icon-btn"
            onClick={onToggleWriter}
            aria-expanded={writerOpen}
            aria-label={writerOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
            title={writerOpen ? 'Collapse inspector panel' : 'Open inspector panel'}
          >
            {writerOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
            <span className="hide-sm">Inspector</span>
          </button>

          <button
            id="btn-toggle-theme"
            type="button"
            className="icon-btn square"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </div>
    </header>
  )
}
