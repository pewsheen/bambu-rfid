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
import { useI18n } from '../i18n'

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
  const { t } = useI18n()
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
    <section className="conn-strip" id="connection-section" aria-label={t.conn.ariaLabel}>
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
                {t.conn.iosCollapsedTitle}
              </span>
            </div>
          </div>

          <button
            id="btn-toggle-ios-banner"
            type="button"
            className="icon-btn"
            style={{ height: 28, padding: '0 9px', fontSize: 12, flexShrink: 0, width: 'auto', whiteSpace: 'nowrap' }}
            aria-expanded={false}
            aria-label={t.conn.expandIosNotice}
            onClick={toggleIosBanner}
          >
            <span>{t.conn.details}</span>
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
                    <span>{t.conn.connectedSuffix(device.deviceType)}</span>
                    <span className="code-chip">
                      {device.transport === 'serial' ? t.conn.usbSerial : t.conn.ble}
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
                      {t.conn.modeLabel}:{' '}
                      <strong>{device.mode === 'reader' ? t.conn.modeReader : t.conn.modeEmulator}</strong>
                    </span>
                    {device.activeSlot !== null && (
                      <span className="conn-meta-item">{t.conn.slot(device.activeSlot + 1)}</span>
                    )}
                  </div>
                </>
              ) : showIosCuguiFlow ? (
                <>
                  <div className="conn-title">
                    <span>{t.conn.iosTitle}</span>
                    <span className="code-chip">{t.conn.zeroExpiration}</span>
                  </div>
                  <div className="conn-desc">
                    {t.conn.iosDescBeforeBtn}
                    <strong>{t.conn.iosDescSaveBtn}</strong>
                    {t.conn.iosDescMiddle}
                    <code>.json</code>
                    {t.conn.iosDescAfterCode}
                    <a
                      href="https://apps.apple.com/app/chameleon-ultra-gui/id6462919364"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Chameleon Ultra GUI <ExternalLink size={11} style={{ verticalAlign: 'middle' }} />
                    </a>
                    {t.conn.iosDescPreferBle}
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
                  <div className="conn-title">{t.conn.connectTitle}</div>
                  <div className="conn-desc">
                    {platform.isBluefy
                      ? t.conn.descBluefy
                      : platform.hasWebSerial && platform.hasWebBluetooth
                        ? t.conn.descBoth
                        : platform.hasWebBluetooth
                          ? t.conn.descBleOnly
                          : platform.hasWebSerial
                            ? t.conn.descSerialOnly
                            : t.conn.descUnsupported}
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
                <Unplug size={14} /> {t.conn.disconnect}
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
                  {t.conn.getCugui} <ExternalLink size={13} />
                </a>
                <button
                  id="btn-toggle-ios-banner"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  style={{ width: 31, minWidth: 31, padding: 0, flexShrink: 0 }}
                  aria-expanded={true}
                  aria-controls="ios-cugui-details"
                  aria-label={t.conn.collapseIosNotice}
                  title={t.conn.collapseIosNotice}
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
                  title={platform.hasWebSerial ? t.conn.connectUsbTitle : t.conn.connectUsbUnavailable}
                >
                  {connecting === 'serial' ? <Loader2 size={14} className="spinner" /> : <Usb size={14} />}
                  {t.conn.connectUsb}
                </button>
                <button
                  id="btn-connect-ble"
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!platform.hasWebBluetooth || Boolean(connecting)}
                  onClick={() => onConnect('ble')}
                  title={platform.hasWebBluetooth ? t.conn.connectBleTitle : t.conn.connectBleUnavailable}
                >
                  {connecting === 'ble' ? <Loader2 size={14} className="spinner" /> : <Bluetooth size={14} />}
                  {t.conn.connectBle}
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
            {t.conn.dismiss}
          </button>
        </div>
      )}
    </section>
  )
}
