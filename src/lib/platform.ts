import type { PlatformCapabilities } from '../types'

export function detectPlatform(): PlatformCapabilities {
  const nav = typeof navigator !== 'undefined' ? navigator : null
  const win = typeof window !== 'undefined' ? window : null
  const ua = nav?.userAgent ?? ''
  const platform = nav?.platform ?? ''

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (platform === 'MacIntel' && (nav?.maxTouchPoints ?? 0) > 1)
  const isBluefy = /Bluefy/i.test(ua)
  const isSafari = /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|FxiOS|CriOS/i.test(ua)
  const isMac = /Macintosh|Mac OS X/i.test(ua) && !isIOS
  const isWindows = /Windows/i.test(ua)
  const isAndroid = /Android/i.test(ua)

  const isStandalonePwa = Boolean(
    win?.matchMedia?.('(display-mode: standalone)').matches ||
      (nav as unknown as { standalone?: boolean } | null)?.standalone,
  )

  const isSecureContext = win ? Boolean(win.isSecureContext) : false
  const hasWebSerial = Boolean(nav && ('serial' in nav || ('usb' in nav && isAndroid)))
  const hasWebBluetooth = Boolean(nav && 'bluetooth' in nav)

  return {
    hasWebSerial,
    hasWebBluetooth,
    isIOS,
    isSafari,
    isBluefy,
    isStandalonePwa,
    isMac,
    isWindows,
    isAndroid,
    isSecureContext,
  }
}
