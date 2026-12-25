import React from 'react'
import {
  BatteryCharging,
  Bluetooth,
  ChevronDown,
  ChevronUp,
  Cpu,
  ExternalLink,
  Loader2,
  PlugZap,
  Unplug,
  Usb,
} from 'lucide-react'
import type { DeviceInfo, PlatformCapabilities, TransportType } from '../types'

const IOS_BANNER_STORAGE_KEY = 'bambu-rfid:ios-banner-collapsed'

function readInitialIosBannerCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(IOS_BANNER_STORAGE_KEY)
    if (stored === 'false') return false
    if (stored === 'true') return true
  } catch {
    // Ignore storage access errors (e.g., restricted/private contexts)
  }
  return true
}

interface ConnectionBarProps {
  device: DeviceInfo | null
  connecting: TransportType | null
  error: string | null
  platform: PlatformCapabilities
  onConnect: (transport: TransportType) => void
  onDisconnect: () => void
  onDismissError: () => void
}

export const ConnectionBar: React.FC<ConnectionBarProps> = ({
  device,
  connecting,
  error,
  platform,
  onConnect,
  onDisconnect,
  onDismissError,
}) => {
  const [iosBannerCollapsed, setIosBannerCollapsed] = React.useState<boolean>(
    readInitialIosBannerCollapsed,
  )

  const toggleIosBanner = React.useCallback(() => {
    setIosBannerCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(IOS_BANNER_STORAGE_KEY, String(next))
      } catch {
        // Ignore storage access errors
      }
      return next
    })
  }, [])

  const showIosCuguiFlow = platform.isIOS && !platform.hasWebBluetooth && !device

  return (
    <section className="conn-strip" id="connection-section" aria-label="Chameleon Ultra connection">
      {showIosCuguiFlow && iosBannerCollapsed ? (
        <div
          className="conn-card ios-cugui"
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'nowrap',
            justifyContent: 'space-between',
            padding: '7px 10px 7px 12px',
            gap: 10,
          }}
        >
          <div className="conn-info" style={{ gap: 9 }}>
            <div
              className="conn-badge-icon info"
              style={{ width: 26, height: 26, borderRadius: 7 }}
            >
              <Bluetooth size={14} />
            </div>
            <div
              className="conn-title"
              style={{
                fontSize: 12.5,
                flexWrap: 'nowrap',
                minWidth: 0,
                overflow: 'hidden',
              }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                iOS Safari · Chameleon Ultra GUI
              </span>
            </div>
          </div>

          <button
            id="btn-toggle-ios-banner"
            type="button"
            className="icon-btn"
            style={{ height: 28, padding: '0 9px', fontSize: 12, flexShrink: 0 }}
            aria-expanded={false}
            aria-label="Expand iOS Bluetooth notice"
            onClick={toggleIosBanner}
          >
            <span>Details</span>
            <ChevronDown size={14} />
          </button>
        </div>
      ) : (
        <div className={`conn-card ${showIosCuguiFlow ? 'ios-cugui' : ''}`}>
          <div className="conn-info" style={showIosCuguiFlow ? { alignItems: 'flex-start' } : undefined}>
            <div className={`conn-badge-icon ${device ? 'connected' : showIosCuguiFlow ? 'info' : ''}`}>
              {device ? (
                device.transport === 'serial' ? <Usb size={18} /> : <Bluetooth size={18} />
              ) : showIosCuguiFlow ? (
                <Bluetooth size={18} />
              ) : (
                <PlugZap size={18} />
              )}
            </div>

            <div id={showIosCuguiFlow ? 'ios-cugui-details' : undefined} style={{ minWidth: 0 }}>
              {device ? (
                <>
                  <div className="conn-title">
                    <span>{device.deviceType} connected</span>
                    <span className="code-chip">
                      {device.transport === 'serial' ? 'USB Serial' : 'Bluetooth LE'}
                    </span>
                  </div>
                  <div className="conn-meta-row">
                    <span className="conn-meta-item">
                      <Cpu size={12} /> fw <span className="mono">{device.version}</span>
                    </span>
                    {device.batteryPercent !== null && (
                      <span className="conn-meta-item">
                        <BatteryCharging size={12} /> {device.batteryPercent}%
                        {device.batteryVoltageMv ? ` (${(device.batteryVoltageMv / 1000).toFixed(2)}V)` : ''}
                      </span>
                    )}
                    <span className="conn-meta-item">
                      Mode: <strong>{device.mode === 'reader' ? 'Reader' : 'Emulator'}</strong>
                    </span>
                    {device.activeSlot !== null && (
                      <span className="conn-meta-item">Slot {device.activeSlot + 1}</span>
                    )}
                  </div>
                </>
              ) : showIosCuguiFlow ? (
                <>
                  <div className="conn-title">
                    <span>iOS Safari Mode · Chameleon Ultra GUI</span>
                    <span className="code-chip">Zero Expiration</span>
                  </div>
                  <div className="conn-desc">
                    Safari blocks Web Bluetooth, so pick any filament below and tap <strong>Save for Chameleon GUI</strong> to save a ready-to-import <code>.json</code> card (with name &amp; color), then import it in{' '}
                    <a
                      href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Chameleon Ultra GUI <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
                    </a>
                    . Prefer direct BLE in-browser? Use{' '}
                    <a
                      href="https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Bluefy
                    </a>
                    .
                  </div>
                </>
              ) : (
                <>
                  <div className="conn-title">Connect Chameleon Ultra</div>
                  <div className="conn-desc">
                    {platform.isBluefy
                      ? 'Bluefy detected — tap Connect Bluetooth to pair with your Chameleon Ultra.'
                      : platform.hasWebSerial && platform.hasWebBluetooth
                        ? 'Use USB Serial (recommended for fastest writes on Mac/PC) or Bluetooth LE.'
                        : platform.hasWebBluetooth
                          ? 'Bluetooth LE is ready in this browser.'
                          : platform.hasWebSerial
                            ? 'USB Serial is ready in this browser.'
                            : 'Use Chrome or Edge on Mac/PC for USB Serial & Bluetooth LE, or Safari + Chameleon Ultra GUI on iOS.'}
                  </div>
                </>
              )}
            </div>
          </div>

          <div
            className="conn-buttons"
            style={
              showIosCuguiFlow
                ? { display: 'flex', flexWrap: 'nowrap', alignItems: 'center' }
                : undefined
            }
          >
            {device ? (
              <button
                id="btn-disconnect"
                type="button"
                className="btn btn-outline btn-sm"
                onClick={onDisconnect}
              >
                <Unplug size={14} /> Disconnect
              </button>
            ) : showIosCuguiFlow ? (
              <>
                <a
                  id="btn-get-cugui"
                  className="btn btn-primary btn-sm"
                  style={{ flex: 1, width: 'auto' }}
                  href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
                  target="_blank"
                  rel="noreferrer"
                >
                  Get Chameleon GUI <ExternalLink size={13} />
                </a>
                <button
                  id="btn-toggle-ios-banner"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 31, minWidth: 31, padding: 0, flexShrink: 0 }}
                  aria-expanded={true}
                  aria-controls="ios-cugui-details"
                  aria-label="Collapse iOS Bluetooth notice"
                  title="Collapse iOS Bluetooth notice"
                  onClick={toggleIosBanner}
                >
                  <ChevronUp size={15} />
                </button>
              </>
            ) : (
              <>
                <button
                  id="btn-connect-usb"
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!platform.hasWebSerial || Boolean(connecting)}
                  onClick={() => onConnect('serial')}
                  title={
                    platform.hasWebSerial
                      ? 'Connect via USB cable (Web Serial)'
                      : 'Web Serial requires Chrome or Edge on desktop'
                  }
                >
                  {connecting === 'serial' ? <Loader2 size={14} className="spinner" /> : <Usb size={14} />}
                  Connect USB
                </button>
                <button
                  id="btn-connect-ble"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!platform.hasWebBluetooth || Boolean(connecting)}
                  onClick={() => onConnect('ble')}
                  title={
                    platform.hasWebBluetooth
                      ? 'Connect via Bluetooth LE (Web Bluetooth)'
                      : 'Web Bluetooth unavailable (use Chrome/Edge on desktop or Bluefy on iOS)'
                  }
                >
                  {connecting === 'ble' ? <Loader2 size={14} className="spinner" /> : <Bluetooth size={14} />}
                  Connect BLE
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="inline-alert error" style={{ marginTop: 8, justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{error}</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: 'transparent', color: 'inherit', padding: '0 6px', height: 24 }}
            onClick={onDismissError}
          >
            Dismiss
          </button>
        </div>
      )}
    </section>
  )
}
