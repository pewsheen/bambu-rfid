import React from 'react'
import {
  BatteryCharging,
  Bluetooth,
  Cpu,
  ExternalLink,
  Loader2,
  PlugZap,
  Unplug,
  Usb,
} from 'lucide-react'
import type { DeviceInfo, PlatformCapabilities, TransportType } from '../types'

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
  const showIosCuguiFlow = platform.isIOS && !platform.hasWebBluetooth && !device

  return (
    <section className="conn-strip" id="connection-section" aria-label="Chameleon Ultra connection">
      <div className={`conn-card ${showIosCuguiFlow ? 'ios-cugui' : ''}`}>
        <div className="conn-info">
          <div className={`conn-badge-icon ${device ? 'connected' : showIosCuguiFlow ? 'info' : ''}`}>
            {device ? (
              device.transport === 'serial' ? <Usb size={18} /> : <Bluetooth size={18} />
            ) : showIosCuguiFlow ? (
              <Bluetooth size={18} />
            ) : (
              <PlugZap size={18} />
            )}
          </div>

          <div style={{ minWidth: 0 }}>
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
                  Safari blocks Web Bluetooth, so pick any filament below and tap <strong>Send to Chameleon GUI</strong> to save/share a ready-to-import <code>.json</code> card (with name &amp; color) into{' '}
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

        <div className="conn-buttons">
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
            <a
              id="btn-get-cugui"
              className="btn btn-primary btn-sm"
              href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
              target="_blank"
              rel="noreferrer"
            >
              Get Chameleon GUI <ExternalLink size={13} />
            </a>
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
