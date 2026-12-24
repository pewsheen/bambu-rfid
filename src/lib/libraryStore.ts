import type { LibraryCatalog, UidEntry, WriteHistoryEntry } from '../types'
import { DUMP_SIZE } from './bambuRfid'

const FAVORITES_KEY = 'bambu-rfid.favorites.v1'
const HISTORY_KEY = 'bambu-rfid.history.v1'
const THEME_KEY = 'bambu-rfid.theme.v1'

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

export function loadTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved === 'light' || saved === 'dark') return saved
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
      return 'dark'
    }
  } catch {
    // ignore
  }
  return 'light'
}

export function saveTheme(theme: 'light' | 'dark'): void {
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    // ignore
  }
}
