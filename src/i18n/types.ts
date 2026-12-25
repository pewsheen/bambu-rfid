export type Locale = 'en' | 'zh-Hant' | 'zh-Hans' | 'ja'

export interface LocaleOption {
  value: Locale
  label: string
  shortLabel: string
}

export const LOCALE_OPTIONS: LocaleOption[] = [
  { value: 'en', label: 'English', shortLabel: 'EN' },
  { value: 'zh-Hant', label: '正體中文', shortLabel: '正' },
  { value: 'zh-Hans', label: '简体中文', shortLabel: '简' },
  { value: 'ja', label: '日本語', shortLabel: '日' },
]

export const LOCALE_STORAGE_KEY = 'bambu-rfid.locale.v1'

export function isValidLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh-Hant' || value === 'zh-Hans' || value === 'ja'
}

/**
 * Resolves the best supported locale from browser/OS language preferences
 * (`navigator.languages` / `navigator.language`). Falls back to English (`en`)
 * if none match.
 */
export function detectBrowserLocale(languages?: readonly string[]): Locale {
  const list =
    languages ??
    (typeof navigator !== 'undefined'
      ? navigator.languages?.length
        ? navigator.languages
        : [navigator.language]
      : [])
  for (const raw of list) {
    const tag = (raw || '').toLowerCase()
    if (!tag) continue
    if (tag.startsWith('ja')) return 'ja'
    if (tag.startsWith('zh')) {
      if (
        tag.includes('hant') ||
        tag.includes('-tw') ||
        tag.includes('-hk') ||
        tag.includes('-mo')
      ) {
        return 'zh-Hant'
      }
      return 'zh-Hans'
    }
    if (tag.startsWith('en')) return 'en'
  }
  return 'en'
}

export function loadSavedLocale(): Locale | null {
  try {
    const saved = localStorage.getItem(LOCALE_STORAGE_KEY)
    if (isValidLocale(saved)) return saved
  } catch {
    // Ignore storage access errors
  }
  return null
}

export function loadLocale(): Locale {
  return loadSavedLocale() ?? detectBrowserLocale()
}

export function saveLocale(locale: Locale | null): void {
  try {
    if (locale === null) {
      localStorage.removeItem(LOCALE_STORAGE_KEY)
    } else {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale)
    }
  } catch {
    // Ignore storage access errors
  }
}
