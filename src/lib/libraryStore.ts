import type { LibraryCatalog, UidEntry, WriteHistoryEntry } from '../types'
import { DUMP_SIZE } from './bambuRfid'

export type ThemeMode = 'system' | 'light' | 'dark'
export type AccentTheme = 'emerald' | 'ocean' | 'amber' | 'violet' | 'rose' | 'slate'

export const ACCENT_THEMES: readonly { id: AccentTheme; swatch: string; darkSwatch: string }[] = [
  { id: 'emerald', swatch: '#00a23b', darkSwatch: '#12b84f' },
  { id: 'ocean', swatch: '#1d63dc', darkSwatch: '#4f8fff' },
  { id: 'amber', swatch: '#c26a08', darkSwatch: '#f59e0b' },
  { id: 'violet', swatch: '#7c3aed', darkSwatch: '#a78bfa' },
  { id: 'rose', swatch: '#d62857', darkSwatch: '#fb7185' },
  { id: 'slate', swatch: '#334155', darkSwatch: '#94a3b8' },
]

const FAVORITES_KEY = 'bambu-rfid.favorites.v1'
const HISTORY_KEY = 'bambu-rfid.history.v1'
const THEME_KEY = 'bambu-rfid.theme.v1'
const ACCENT_KEY = 'bambu-rfid.accent.v1'
const SHOW_3D_KEY = 'bambu-rfid.show3d.v1'

let catalogCache: LibraryCatalog | null = null
let primaryDumpsCache: Uint8Array | null = null
let extraDumpsCache: Uint8Array | null = null

export async function loadLibraryCatalog(): Promise<LibraryCatalog> {
  if (catalogCache) return catalogCache
  const res = await fetch('./library/catalog.json')
  if (!res.ok) throw new Error(`Failed to load filament catalog (${res.status})`)
  const data = (await res.json()) as LibraryCatalog
  catalogCache = data
  return data
}

export async function loadPrimaryDumps(): Promise<Uint8Array> {
  if (primaryDumpsCache) return primaryDumpsCache
  const res = await fetch('./library/dumps.bin')
  if (!res.ok) throw new Error(`Failed to load primary RFID dumps (${res.status})`)
  const buf = new Uint8Array(await res.arrayBuffer())
  primaryDumpsCache = buf
  return buf
}

export async function loadExtraDumps(): Promise<Uint8Array> {
  if (extraDumpsCache) return extraDumpsCache
  const res = await fetch('./library/dumps-extra.bin')
  if (!res.ok) throw new Error(`Failed to load alternate UID dumps (${res.status})`)
  const buf = new Uint8Array(await res.arrayBuffer())
  extraDumpsCache = buf
  return buf
}

export async function getDumpBytes(entry: UidEntry): Promise<Uint8Array> {
  if (entry.store === 'primary') {
    const bin = await loadPrimaryDumps()
    const start = entry.index * DUMP_SIZE
    return bin.slice(start, start + DUMP_SIZE)
  }
  if (entry.store === 'extra') {
    const bin = await loadExtraDumps()
    const start = entry.index * DUMP_SIZE
    return bin.slice(start, start + DUMP_SIZE)
  }
  throw new Error('Custom dump bytes must be resolved from custom dump state')
}

export function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function saveFavorites(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITES_KEY, JSON.stringify(ids))
  } catch {
    // ignore storage quota errors
  }
}

export function loadWriteHistory(): WriteHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.slice(0, 50) : []
  } catch {
    return []
  }
}

export function saveWriteHistory(entries: WriteHistoryEntry[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 50)))
  } catch {
    // ignore storage quota errors
  }
}

export function loadThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved
  } catch {
    // ignore
  }
  return 'system'
}

export function saveThemeMode(mode: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, mode)
  } catch {
    // ignore
  }
}

export function resolveThemeMode(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

export function loadAccentTheme(): AccentTheme {
  try {
    const saved = localStorage.getItem(ACCENT_KEY) as AccentTheme | null
    if (saved && ACCENT_THEMES.some((t) => t.id === saved)) return saved
  } catch {
    // ignore
  }
  return 'emerald'
}

export function saveAccentTheme(accent: AccentTheme): void {
  try {
    localStorage.setItem(ACCENT_KEY, accent)
  } catch {
    // ignore
  }
}

export function loadShow3D(): boolean {
  try {
    const saved = localStorage.getItem(SHOW_3D_KEY)
    if (saved === 'false' || saved === '0') return false
    if (saved === 'true' || saved === '1') return true
  } catch {
    // ignore
  }
  return true
}

export function saveShow3D(enabled: boolean): void {
  try {
    localStorage.setItem(SHOW_3D_KEY, enabled ? 'true' : 'false')
  } catch {
    // ignore
  }
}

export async function clearPwaCache(): Promise<{ cachesDeleted: number; workersUnregistered: number }> {
  catalogCache = null
  primaryDumpsCache = null
  extraDumpsCache = null

  let cachesDeleted = 0
  let workersUnregistered = 0

  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const names = await window.caches.keys()
      const results = await Promise.all(names.map((name) => window.caches.delete(name)))
      cachesDeleted = results.filter(Boolean).length
    } catch {
      // ignore CacheStorage errors
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const regs = await navigator.serviceWorker.getRegistrations()
      const results = await Promise.all(regs.map((r) => r.unregister()))
      workersUnregistered = results.filter(Boolean).length
    } catch {
      // ignore ServiceWorker errors
    }
  }

  return { cachesDeleted, workersUnregistered }
}

export function clearAppStorage(): number {
  let removed = 0
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i)
      if (k && k.startsWith('bambu-rfid')) keys.push(k)
    }
    for (const k of keys) {
      localStorage.removeItem(k)
      removed += 1
    }
  } catch {
    // ignore
  }
  return removed
}
