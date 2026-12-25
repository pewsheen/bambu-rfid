import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { en, type Messages } from './en'
import { zhHant } from './zhHant'
import { zhHans } from './zhHans'
import { ja } from './ja'
import {
  LOCALE_OPTIONS,
  detectBrowserLocale,
  loadSavedLocale,
  saveLocale,
  type Locale,
} from './types'

const CATALOGS: Record<Locale, Messages> = {
  en,
  'zh-Hant': zhHant,
  'zh-Hans': zhHans,
  ja,
}

interface I18nContextValue {
  locale: Locale
  isAuto: boolean
  setLocale: (next: Locale) => void
  useAutoLocale: () => void
  t: Messages
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  isAuto: true,
  setLocale: () => {},
  useAutoLocale: () => {},
  t: en,
})

export const I18nProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [savedLocale, setSavedLocale] = useState<Locale | null>(() => loadSavedLocale())
  const [autoLocale, setAutoLocale] = useState<Locale>(() => detectBrowserLocale())

  useEffect(() => {
    const onLangChange = () => setAutoLocale(detectBrowserLocale())
    window.addEventListener('languagechange', onLangChange)
    return () => window.removeEventListener('languagechange', onLangChange)
  }, [])

  const locale = savedLocale ?? autoLocale
  const isAuto = savedLocale === null

  const setLocale = useCallback((next: Locale) => {
    setSavedLocale(next)
    saveLocale(next)
  }, [])

  const useAutoLocale = useCallback(() => {
    setSavedLocale(null)
    saveLocale(null)
    setAutoLocale(detectBrowserLocale())
  }, [])

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = CATALOGS[locale].html.title
  }, [locale])

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      isAuto,
      setLocale,
      useAutoLocale,
      t: CATALOGS[locale],
    }),
    [locale, isAuto, setLocale, useAutoLocale],
  )

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext)
}

export { LOCALE_OPTIONS, detectBrowserLocale, type Locale, type Messages }
