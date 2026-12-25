import { describe, expect, it } from 'vitest'
import { detectBrowserLocale } from '../types'
import { en } from '../en'
import { zhHant } from '../zhHant'
import { zhHans } from '../zhHans'
import { ja } from '../ja'
import { guideEn } from '../guide/en'
import { guideZhHant } from '../guide/zhHant'
import { guideZhHans } from '../guide/zhHans'
import { guideJa } from '../guide/ja'

function collectKeys(obj: unknown, prefix = ''): string[] {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return [prefix]
  const out: string[] = []
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const p = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...collectKeys(v, p))
    } else {
      out.push(p)
    }
  }
  return out.sort()
}

describe('i18n locale detection', () => {
  it('detects Japanese, Traditional Chinese, Simplified Chinese, English, and falls back to en', () => {
    expect(detectBrowserLocale(['ja-JP', 'en-US'])).toBe('ja')
    expect(detectBrowserLocale(['ja'])).toBe('ja')
    expect(detectBrowserLocale(['zh-TW', 'en'])).toBe('zh-Hant')
    expect(detectBrowserLocale(['zh-HK'])).toBe('zh-Hant')
    expect(detectBrowserLocale(['zh-MO'])).toBe('zh-Hant')
    expect(detectBrowserLocale(['zh-Hant'])).toBe('zh-Hant')
    expect(detectBrowserLocale(['zh-CN'])).toBe('zh-Hans')
    expect(detectBrowserLocale(['zh-SG'])).toBe('zh-Hans')
    expect(detectBrowserLocale(['zh-Hans'])).toBe('zh-Hans')
    expect(detectBrowserLocale(['zh'])).toBe('zh-Hans')
    expect(detectBrowserLocale(['en-GB'])).toBe('en')
    expect(detectBrowserLocale(['fr-FR', 'de-DE'])).toBe('en')
    expect(detectBrowserLocale(['fr-FR', 'ja-JP'])).toBe('ja')
    expect(detectBrowserLocale([])).toBe('en')
  })

  it('keeps identical key sets across all UI and Guide locales', () => {
    const baseUi = collectKeys(en)
    expect(collectKeys(zhHant)).toEqual(baseUi)
    expect(collectKeys(zhHans)).toEqual(baseUi)
    expect(collectKeys(ja)).toEqual(baseUi)

    const baseGuide = collectKeys(guideEn)
    expect(collectKeys(guideZhHant)).toEqual(baseGuide)
    expect(collectKeys(guideZhHans)).toEqual(baseGuide)
    expect(collectKeys(guideJa)).toEqual(baseGuide)
  })
})
