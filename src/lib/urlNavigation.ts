import { isNozzleId, type NozzleId } from './nozzleCompat'

export type SortOption = 'category' | 'name' | 'scans' | 'weight'

export interface UrlNavState {
  view: 'library' | 'guide'
  section: string | null
  filament: string | null
  variant: number
  uid: number
  category: string
  subtype: string
  nozzle: NozzleId | null
  search: string
  favoritesOnly: boolean
  sort: SortOption
}

const VALID_SORTS = new Set<SortOption>(['category', 'name', 'scans', 'weight'])

function parseNonNegInt(raw: string | null): number {
  if (!raw) return 0
  const n = Number.parseInt(raw, 10)
  return Number.isFinite(n) && n >= 0 ? n : 0
}

export function parseUrlNav(search: string, hash: string): UrlNavState {
  const params = new URLSearchParams(search)
  const view = params.get('view') === 'guide' ? 'guide' : 'library'
  const rawHash = hash.replace(/^#/, '').trim()
  const section = view === 'guide' && rawHash ? rawHash : null

  const filamentRaw = params.get('filament')?.trim() || null
  const variant = filamentRaw ? parseNonNegInt(params.get('variant')) : 0
  const uid = filamentRaw ? parseNonNegInt(params.get('uid')) : 0

  const category = params.get('cat')?.trim() || 'ALL'
  const subtype = category !== 'ALL' ? params.get('sub')?.trim() || 'ALL' : 'ALL'
  const nozzleRaw = params.get('nozzle')?.trim() || null
  const nozzle: NozzleId | null = isNozzleId(nozzleRaw) ? nozzleRaw : null
  const q = params.get('q') ?? ''
  const favoritesOnly = params.get('fav') === '1' || params.get('fav') === 'true'
  const sortRaw = params.get('sort') as SortOption | null
  const sort: SortOption = sortRaw && VALID_SORTS.has(sortRaw) ? sortRaw : 'category'

  return {
    view,
    section,
    filament: filamentRaw,
    variant,
    uid,
    category,
    subtype,
    nozzle,
    search: q,
    favoritesOnly,
    sort,
  }
}

export function buildUrlNav(state: UrlNavState, pathname = '/'): string {
  const params = new URLSearchParams()

  if (state.view === 'guide') {
    params.set('view', 'guide')
    const qs = params.toString()
    const hash = state.section ? `#${state.section}` : ''
    return `${pathname}?${qs}${hash}`
  }

  if (state.category && state.category !== 'ALL') {
    params.set('cat', state.category)
    if (state.subtype && state.subtype !== 'ALL') {
      params.set('sub', state.subtype)
    }
  }
  if (state.nozzle) {
    params.set('nozzle', state.nozzle)
  }
  if (state.search.trim()) {
    params.set('q', state.search.trim())
  }
  if (state.favoritesOnly) {
    params.set('fav', '1')
  }
  if (state.sort && state.sort !== 'category') {
    params.set('sort', state.sort)
  }
  if (state.filament) {
    params.set('filament', state.filament)
    if (state.variant > 0) params.set('variant', String(state.variant))
    if (state.uid > 0) params.set('uid', String(state.uid))
  }

  const qs = params.toString()
  return qs ? `${pathname}?${qs}` : pathname
}

export function syncUrlNav(state: UrlNavState, mode: 'push' | 'replace' = 'replace'): void {
  if (typeof window === 'undefined' || !window.history) return
  const nextUrl = buildUrlNav(state, window.location.pathname)
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`
  if (nextUrl === currentUrl) return
  try {
    if (mode === 'push') {
      window.history.pushState(null, '', nextUrl)
    } else {
      window.history.replaceState(null, '', nextUrl)
    }
  } catch {
    // Ignore history API errors in restricted contexts
  }
}
