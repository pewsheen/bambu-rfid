import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, Loader2, PanelRightOpen, Search, Star, X } from 'lucide-react'
import type {
  CustomDumpEntry,
  DeviceInfo,
  FilamentItem,
  LibraryCatalog,
  LogEntry,
  LogLevel,
  ParsedBambuMeta,
  TagInspection,
  TransportType,
  WriteHistoryEntry,
  WriteMode,
} from './types'
import { parseAndVerifyBambuDump, validateForWrite } from './lib/bambuRfid'
import { chameleonService } from './lib/chameleon'
import {
  clearAppStorage,
  getDumpBytes,
  loadAccentTheme,
  loadFavorites,
  loadLibraryCatalog,
  loadShow3D,
  loadThemeMode,
  loadWriteHistory,
  resolveThemeMode,
  saveAccentTheme,
  saveFavorites,
  saveShow3D,
  saveThemeMode,
  saveWriteHistory,
  type AccentTheme,
  type ThemeMode,
} from './lib/libraryStore'
import { parseUrlNav, syncUrlNav, type SortOption } from './lib/urlNavigation'
import {
  getFilamentNozzleProfile,
  getNozzleSupport,
  isNozzleId,
  matchesNozzleFilter,
  NOZZLE_SPECS,
  NOZZLE_TYPES,
  type NozzleFilterMode,
  type NozzleId,
} from './lib/nozzleCompat'
import { detectPlatform } from './lib/platform'
import { useI18n } from './i18n'
import { ConnectionBar } from './components/ConnectionBar'
import { FilamentCard } from './components/FilamentCard'
import { GuideView } from './components/GuideView'
import { Header } from './components/Header'
import { ImportCustomModal } from './components/ImportCustomModal'
import { SettingsModal } from './components/SettingsModal'
import { WriterPanel } from './components/WriterPanel'

const SPLIT_RATIO_KEY = 'bambu-rfid:split-ratio'
const MIN_SPLIT_RATIO = 0.28
const MAX_SPLIT_RATIO = 0.62
const MIN_WRITER_PX = 300
const MIN_LIBRARY_PX = 260

function loadSplitRatio(): number | null {
  try {
    const raw = window.localStorage.getItem(SPLIT_RATIO_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    if (!Number.isFinite(parsed)) return null
    return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, parsed))
  } catch {
    return null
  }
}

function saveSplitRatio(ratio: number | null): void {
  try {
    if (ratio === null) {
      window.localStorage.removeItem(SPLIT_RATIO_KEY)
    } else {
      window.localStorage.setItem(SPLIT_RATIO_KEY, ratio.toFixed(4))
    }
  } catch {
    // Ignore storage errors (private mode / quota)
  }
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

function shortSubtypeLabel(category: string, subtype: string, standardLabel: string): string {
  if (subtype.startsWith('Support for ')) return subtype.slice('Support for '.length)
  if (subtype === category) return standardLabel
  if (subtype.startsWith(`${category} `)) {
    const trimmed = subtype.slice(category.length + 1)
    return trimmed.startsWith('for ') ? trimmed.slice(4) : trimmed
  }
  if (subtype.startsWith(`${category}-`)) return subtype.slice(category.length + 1)
  return subtype
}

export const App: React.FC = () => {
  const { t, useAutoLocale } = useI18n()
  const platform = useMemo(() => detectPlatform(), [])
  const initialNav = useMemo(
    () => (typeof window !== 'undefined' ? parseUrlNav(window.location.search, window.location.hash) : parseUrlNav('', '')),
    [],
  )

  // Appearance & preferences
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadThemeMode())
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => resolveThemeMode(loadThemeMode()))
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(() => loadAccentTheme())
  const [show3D, setShow3D] = useState<boolean>(() => loadShow3D())
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)

  const [catalog, setCatalog] = useState<LibraryCatalog | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Filters (initialized from URL)
  const [search, setSearch] = useState(initialNav.search)
  const [selectedCategory, setSelectedCategory] = useState<string>(initialNav.category)
  const [selectedSubtype, setSelectedSubtype] = useState<string>(initialNav.subtype)
  const [selectedNozzle, setSelectedNozzle] = useState<NozzleId | null>(initialNav.nozzle)
  const [nozzleFilterMode, setNozzleFilterMode] = useState<NozzleFilterMode>('supported')
  const [onlyFavorites, setOnlyFavorites] = useState(initialNav.favoritesOnly)
  const [sortBy, setSortBy] = useState<SortOption>(initialNav.sort)

  // Persistence
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites())
  const [history, setHistory] = useState<WriteHistoryEntry[]>(() => loadWriteHistory())

  // Selection (initialized from URL)
  const [selectedId, setSelectedId] = useState<string | null>(initialNav.filament)
  const [variantIndex, setVariantIndex] = useState(initialNav.variant)
  const [uidIndex, setUidIndex] = useState(initialNav.uid)
  const [customDump, setCustomDump] = useState<CustomDumpEntry | null>(null)
  const [writerOpen, setWriterOpen] = useState(Boolean(initialNav.filament))
  const workspaceRef = useRef<HTMLElement | null>(null)
  const draggingSplitRef = useRef(false)
  const dragRatioRef = useRef<number | null>(null)
  const [writerRatio, setWriterRatio] = useState<number | null>(() => loadSplitRatio())
  const [isResizingSplit, setIsResizingSplit] = useState(false)

  const handleSplitPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      draggingSplitRef.current = true
      dragRatioRef.current = writerRatio
      setIsResizingSplit(true)
    },
    [writerRatio],
  )

  const handleSplitPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current || !workspaceRef.current) return
    const ws = workspaceRef.current
    const rect = ws.getBoundingClientRect()
    const styles = window.getComputedStyle(ws)
    const padLeft = parseFloat(styles.paddingLeft) || 0
    const padRight = parseFloat(styles.paddingRight) || 0
    const resizerWidth = e.currentTarget.getBoundingClientRect().width || 16
    const innerWidth = rect.width - padLeft - padRight
    const available = innerWidth - resizerWidth
    if (available <= 0 || innerWidth <= 0) return
    const rawWriterPx = rect.right - padRight - e.clientX - resizerWidth / 2
    const maxWriterPx = Math.max(MIN_WRITER_PX, Math.min(available * MAX_SPLIT_RATIO, available - MIN_LIBRARY_PX))
    const clampedWriterPx = Math.min(maxWriterPx, Math.max(MIN_WRITER_PX, rawWriterPx))
    const ratio = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, clampedWriterPx / innerWidth))
    dragRatioRef.current = ratio
    ws.style.setProperty('--writer-width', `${(ratio * 100).toFixed(2)}%`)
    e.currentTarget.setAttribute('aria-valuenow', String(Math.round(ratio * 100)))
  }, [])

  const finishSplitDrag = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingSplitRef.current) return
    draggingSplitRef.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    setIsResizingSplit(false)
    if (dragRatioRef.current !== null) {
      const next = dragRatioRef.current
      setWriterRatio(next)
      saveSplitRatio(next)
    }
  }, [])

  const handleSplitReset = useCallback(() => {
    dragRatioRef.current = null
    workspaceRef.current?.style.removeProperty('--writer-width')
    setWriterRatio(null)
    saveSplitRatio(null)
  }, [])

  // Active dump bytes & parsed verification
  const [activeBytes, setActiveBytes] = useState<Uint8Array | null>(null)
  const [activeMeta, setActiveMeta] = useState<ParsedBambuMeta | null>(null)
  const [validationIssues, setValidationIssues] = useState<string[]>([])

  // Hardware state
  const [device, setDevice] = useState<DeviceInfo | null>(null)
  const [connecting, setConnecting] = useState<TransportType | null>(null)
  const [connError, setConnError] = useState<string | null>(null)
  const [writeMode, setWriteMode] = useState<WriteMode>('fuid-gen2')
  const [sealUfuidAfterWrite, setSealUfuidAfterWrite] = useState(true)
  const [emuSlot, setEmuSlot] = useState(0)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<{ current: number; total: number; label: string } | null>(null)
  const [lastInspection, setLastInspection] = useState<TagInspection | null>(null)
  const [logs, setLogs] = useState<LogEntry[]>([])

  // Modals & Views
  const [scanningModal, setScanningModal] = useState(false)
  const [scanResult, setScanResult] = useState<TagInspection | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(initialNav.view === 'guide')
  const [guideSection, setGuideSection] = useState<string | null>(initialNav.section)

  // Track whether the next URL sync should push a history entry, replace, or skip (during popstate/mount)
  const navSyncModeRef = useRef<'push' | 'replace' | 'skip'>('skip')
  const markPushNav = useCallback(() => {
    navSyncModeRef.current = 'push'
  }, [])

  const addLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => [
      ...prev.slice(-150),
      { id: `${Date.now()}-${Math.random()}`, time: formatNowTime(), level, message },
    ])
  }, [])

  // Back-to-top visibility (shows after scrolling ~2x viewport height)
  const libraryPaneRef = useRef<HTMLElement | null>(null)
  const [showBackToTop, setShowBackToTop] = useState(false)

  useEffect(() => {
    if (guideOpen) {
      setShowBackToTop(false)
      return
    }
    const pane = libraryPaneRef.current
    const update = () => {
      const isSplit = window.matchMedia('(min-width: 781px)').matches
      if (isSplit && pane) {
        setShowBackToTop(pane.scrollTop >= pane.clientHeight * 2 && pane.clientHeight > 0)
      } else {
        setShowBackToTop(window.scrollY >= window.innerHeight * 2 && window.innerHeight > 0)
      }
    }
    update()
    pane?.addEventListener('scroll', update, { passive: true })
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update, { passive: true })
    return () => {
      pane?.removeEventListener('scroll', update)
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [catalog, guideOpen])

  const handleScrollToTop = useCallback(() => {
    const pane = libraryPaneRef.current
    if (pane && pane.scrollTop > 0) {
      pane.scrollTo({ top: 0, behavior: 'smooth' })
    }
    if (window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [])

  // Theme & Accent & 3D preference sync
  useEffect(() => {
    saveThemeMode(themeMode)
    const updateResolved = () => setResolvedTheme(resolveThemeMode(themeMode))
    updateResolved()
    if (themeMode !== 'system' || typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', updateResolved)
    return () => mq.removeEventListener('change', updateResolved)
  }, [themeMode])

  useEffect(() => {
    const bg = resolvedTheme === 'dark' ? '#0f1214' : '#f4f5f7'
    document.documentElement.setAttribute('data-theme', resolvedTheme)
    document.documentElement.style.backgroundColor = bg
    document.documentElement.style.colorScheme = resolvedTheme
    const meta = document.getElementById('meta-theme-color')
    if (meta) meta.setAttribute('content', bg)
  }, [resolvedTheme])

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentTheme)
    saveAccentTheme(accentTheme)
  }, [accentTheme])

  useEffect(() => {
    saveShow3D(show3D)
  }, [show3D])

  // Sync app navigation state to URL (shareable links & browser back/forward)
  useEffect(() => {
    const mode = navSyncModeRef.current
    navSyncModeRef.current = 'replace'
    if (mode === 'skip') return
    syncUrlNav(
      {
        view: guideOpen ? 'guide' : 'library',
        section: guideOpen ? guideSection : null,
        filament: !guideOpen && writerOpen && !customDump ? selectedId : null,
        variant: variantIndex,
        uid: uidIndex,
        category: selectedCategory,
        subtype: selectedSubtype,
        nozzle: selectedNozzle,
        search,
        favoritesOnly: onlyFavorites,
        sort: sortBy,
      },
      mode,
    )
  }, [
    guideOpen,
    guideSection,
    writerOpen,
    customDump,
    selectedId,
    variantIndex,
    uidIndex,
    selectedCategory,
    selectedSubtype,
    selectedNozzle,
    search,
    onlyFavorites,
    sortBy,
  ])

  // Browser Back / Forward navigation support
  useEffect(() => {
    const onPopState = () => {
      navSyncModeRef.current = 'skip'
      const nav = parseUrlNav(window.location.search, window.location.hash)
      setGuideOpen(nav.view === 'guide')
      setGuideSection(nav.section)
      setSearch(nav.search)
      setSelectedCategory(nav.category)
      setSelectedSubtype(nav.subtype)
      setSelectedNozzle(nav.nozzle)
      setNozzleFilterMode('supported')
      setOnlyFavorites(nav.favoritesOnly)
      setSortBy(nav.sort)
      if (nav.filament) {
        setCustomDump(null)
        setSelectedId(nav.filament)
        setVariantIndex(nav.variant)
        setUidIndex(nav.uid)
        setWriterOpen(true)
      } else {
        setWriterOpen(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const handleCopyShareLink = useCallback(() => {
    const url = window.location.href
    const finish = () => {
      setShareCopied(true)
      window.setTimeout(() => setShareCopied(false), 1800)
    }
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).then(finish).catch(() => {
        window.prompt(t.settings.copyLink, url)
      })
    } else {
      window.prompt(t.settings.copyLink, url)
    }
  }, [t.settings.copyLink])

  const handleClearStorage = useCallback(() => {
    const removed = clearAppStorage()
    setFavorites([])
    setHistory([])
    setThemeMode('system')
    setAccentTheme('emerald')
    setShow3D(true)
    setWriterRatio(null)
    workspaceRef.current?.style.removeProperty('--writer-width')
    useAutoLocale()
    return removed
  }, [useAutoLocale])

  // Load library catalog on boot (preserve deep-linked filament if present in URL)
  useEffect(() => {
    loadLibraryCatalog()
      .then((cat) => {
        setCatalog(cat)
        const linked = initialNav.filament
          ? cat.filaments.find((f) => f.id === initialNav.filament)
          : null
        if (linked) {
          const clampedVar = Math.min(initialNav.variant, Math.max(0, linked.variants.length - 1))
          const maxUid = Math.max(0, (linked.variants[clampedVar]?.uids.length ?? 1) - 1)
          const clampedUid = Math.min(initialNav.uid, maxUid)
          navSyncModeRef.current = 'skip'
          setSelectedId(linked.id)
          setVariantIndex(clampedVar)
          setUidIndex(clampedUid)
          setWriterOpen(true)
          return
        }
        const starter = cat.filaments.find((f) => f.subtype === 'PLA Basic' && f.colorName === 'Bambu Green')
          ?? cat.filaments[0]
        if (starter) {
          navSyncModeRef.current = 'skip'
          setSelectedId(starter.id)
          setVariantIndex(0)
          setUidIndex(0)
          if (initialNav.filament) setWriterOpen(false)
        }
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)))
  }, [initialNav])

  // Disconnect listener
  useEffect(() => {
    chameleonService.setDisconnectHandler((reason) => {
      setDevice(null)
      addLog('warn', reason)
    })
    return () => chameleonService.setDisconnectHandler(null)
  }, [addLog])

  const selectedFilament: FilamentItem | null = useMemo(() => {
    if (!catalog || !selectedId) return null
    return catalog.filaments.find((f) => f.id === selectedId) ?? null
  }, [catalog, selectedId])

  // Resolve and verify active dump bytes whenever selection changes
  useEffect(() => {
    let cancelled = false
    if (customDump) {
      setActiveBytes(customDump.bytes)
      setActiveMeta(customDump.meta)
      setValidationIssues(validateForWrite(customDump.meta, customDump.bytes))
      return
    }
    if (!selectedFilament) {
      setActiveBytes(null)
      setActiveMeta(null)
      setValidationIssues([])
      return
    }
    const variant = selectedFilament.variants[variantIndex] ?? selectedFilament.variants[0]
    const uidEntry = variant.uids[uidIndex] ?? variant.uids[0]
    getDumpBytes(uidEntry)
      .then(async (bytes) => {
        const meta = await parseAndVerifyBambuDump(bytes)
        if (!cancelled) {
          setActiveBytes(bytes)
          setActiveMeta(meta)
          setValidationIssues(validateForWrite(meta, bytes))
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setActiveBytes(null)
          setActiveMeta(null)
          setValidationIssues([err instanceof Error ? err.message : String(err)])
        }
      })
    return () => {
      cancelled = true
    }
  }, [customDump, selectedFilament, variantIndex, uidIndex])

  const handleSelectNozzle = useCallback(
    (next: NozzleId | null) => {
      markPushNav()
      setSelectedNozzle(next)
      setNozzleFilterMode('supported')
    },
    [markPushNav],
  )

  const matchesNozzle = useCallback(
    (f: FilamentItem): boolean => {
      if (!selectedNozzle) return true
      const level = getNozzleSupport(getFilamentNozzleProfile(f.subtype, f.category), selectedNozzle)
      return matchesNozzleFilter(level, nozzleFilterMode)
    },
    [selectedNozzle, nozzleFilterMode],
  )

  // Support-level breakdown for the active nozzle (before support-level mode filter)
  const nozzleCounts = useMemo(() => {
    const counts = { recommended: 0, compatible: 0, notRecommended: 0, incompatible: 0 }
    if (!catalog || !selectedNozzle) return counts
    const q = search.trim().toLowerCase()
    for (const f of catalog.filaments) {
      if (onlyFavorites && !favorites.includes(f.id)) continue
      if (selectedCategory !== 'ALL' && f.category !== selectedCategory) continue
      if (selectedSubtype !== 'ALL' && f.subtype !== selectedSubtype) continue
      if (q) {
        const hit =
          f.colorName.toLowerCase().includes(q) ||
          f.subtype.toLowerCase().includes(q) ||
          f.category.toLowerCase().includes(q) ||
          f.variants.some(
            (v) =>
              v.variantId.toLowerCase().includes(q) ||
              v.materialId.toLowerCase().includes(q) ||
              v.colorHex.toLowerCase().includes(q) ||
              v.uids.some((u) => u.uid.toLowerCase().includes(q)),
          )
        if (!hit) continue
      }
      const level = getNozzleSupport(getFilamentNozzleProfile(f.subtype, f.category), selectedNozzle)
      if (level === 'recommended') counts.recommended += 1
      else if (level === 'compatible') counts.compatible += 1
      else if (level === 'not-recommended') counts.notRecommended += 1
      else counts.incompatible += 1
    }
    return counts
  }, [catalog, selectedNozzle, onlyFavorites, favorites, selectedCategory, selectedSubtype, search])

  // Subtypes for active category (with counts & short labels)
  const availableSubtypes = useMemo(() => {
    if (!catalog || selectedCategory === 'ALL') return []
    const counts = new Map<string, number>()
    for (const f of catalog.filaments) {
      if (f.category !== selectedCategory) continue
      if (onlyFavorites && !favorites.includes(f.id)) continue
      if (!matchesNozzle(f)) continue
      counts.set(f.subtype, (counts.get(f.subtype) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([subtype, count]) => ({
        subtype,
        label: shortSubtypeLabel(selectedCategory, subtype, t.app.standard),
        count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [catalog, selectedCategory, onlyFavorites, favorites, matchesNozzle, t.app.standard])

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    if (!catalog) return counts
    for (const f of catalog.filaments) {
      if (onlyFavorites && !favorites.includes(f.id)) continue
      if (!matchesNozzle(f)) continue
      counts[f.category] = (counts[f.category] || 0) + 1
    }
    return counts
  }, [catalog, onlyFavorites, favorites, matchesNozzle])

  const totalScopeCount = useMemo(() => {
    if (!catalog) return 0
    if (!onlyFavorites && !selectedNozzle) return catalog.stats.filamentCount
    return catalog.filaments.filter((f) => (!onlyFavorites || favorites.includes(f.id)) && matchesNozzle(f)).length
  }, [catalog, onlyFavorites, selectedNozzle, favorites, matchesNozzle])

  // Filtered & sorted filaments
  const filteredFilaments = useMemo(() => {
    if (!catalog) return []
    const q = search.trim().toLowerCase()
    const list = catalog.filaments.filter((f) => {
      if (onlyFavorites && !favorites.includes(f.id)) return false
      if (selectedCategory !== 'ALL' && f.category !== selectedCategory) return false
      if (selectedSubtype !== 'ALL' && f.subtype !== selectedSubtype) return false
      if (!matchesNozzle(f)) return false
      if (!q) return true
      if (
        f.colorName.toLowerCase().includes(q) ||
        f.subtype.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      ) {
        return true
      }
      return f.variants.some(
        (v) =>
          v.variantId.toLowerCase().includes(q) ||
          v.materialId.toLowerCase().includes(q) ||
          v.colorHex.toLowerCase().includes(q) ||
          v.uids.some((u) => u.uid.toLowerCase().includes(q)),
      )
    })

    const sorted = [...list]
    if (sortBy === 'name') {
      sorted.sort((a, b) => a.colorName.localeCompare(b.colorName) || a.subtype.localeCompare(b.subtype))
    } else if (sortBy === 'scans') {
      sorted.sort((a, b) => {
        const sa = a.variants.reduce((sum, v) => sum + v.totalSourceScans, 0)
        const sb = b.variants.reduce((sum, v) => sum + v.totalSourceScans, 0)
        return sb - sa || a.colorName.localeCompare(b.colorName)
      })
    } else if (sortBy === 'weight') {
      sorted.sort((a, b) => (b.variants[0]?.weightGrams ?? 0) - (a.variants[0]?.weightGrams ?? 0))
    }
    return sorted
  }, [catalog, search, selectedCategory, selectedSubtype, onlyFavorites, favorites, matchesNozzle, sortBy])

  const handleSelectFilament = (id: string) => {
    markPushNav()
    setCustomDump(null)
    setSelectedId(id)
    setVariantIndex(0)
    setUidIndex(0)
    setProgress(null)
    setWriterOpen(true)
  }

  const handleToggleFavorite = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation()
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      saveFavorites(next)
      return next
    })
  }

  const handleConnect = async (transport: TransportType) => {
    setConnError(null)
    setConnecting(transport)
    try {
      const info = await chameleonService.connect(transport, addLog)
      setDevice(info)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setConnError(msg)
      addLog('error', t.app.connFailed(msg))
    } finally {
      setConnecting(null)
    }
  }

  const handleDisconnect = async () => {
    await chameleonService.disconnect()
    setDevice(null)
    addLog('info', t.app.disconnectedLog)
  }

  const handleDetectTag = async () => {
    setBusy(true)
    setProgress(null)
    try {
      const info = await chameleonService.detectTag(addLog, false)
      setLastInspection(info)
      if (info.kind === 'gen1a-ufuid' && writeMode === 'fuid-gen2') {
        addLog('info', t.app.gen1aTipLog)
      }
      const updated = await chameleonService.refreshDeviceInfo().catch(() => null)
      if (updated) setDevice(updated)
    } catch (err) {
      addLog('error', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const recordHistory = (uid: string, mode: WriteMode, verified: boolean, slot?: number) => {
    const label = customDump
      ? customDump.name
      : selectedFilament
        ? `${selectedFilament.subtype} ${selectedFilament.colorName}`
        : uid
    const entry: WriteHistoryEntry = {
      id: `${Date.now()}`,
      timestamp: new Date().toISOString(),
      filamentId: customDump ? '' : selectedFilament?.id ?? '',
      label,
      colorHex: activeMeta?.colorHex ?? '#00a23b',
      colors: activeMeta?.colors ?? ['#00a23b'],
      uid,
      mode,
      verified,
      slot,
    }
    setHistory((prev) => {
      const next = [entry, ...prev.filter((h) => !(h.uid === uid && h.mode === mode))].slice(0, 16)
      saveWriteHistory(next)
      return next
    })
  }

  const handleWrite = async () => {
    if (!activeBytes || !activeMeta) return
    setBusy(true)
    setProgress({ current: 0, total: 100, label: t.app.starting })
    try {
      if (writeMode === 'fuid-gen2') {
        const res = await chameleonService.writeFuidOrGen2(
          activeBytes,
          (current, total, label) => setProgress({ current, total, label }),
          addLog,
        )
        const ok = res.uidMatched && res.verifiedBlocks === 64
        recordHistory(activeMeta.uid, 'fuid-gen2', ok)
        setProgress({
          current: 1,
          total: 1,
          label: ok ? t.app.verified64 : t.app.partialVerify(res.verifiedBlocks),
        })
      } else if (writeMode === 'gen1a-ufuid') {
        const res = await chameleonService.writeGen1aOrUfuid(
          activeBytes,
          { sealAfterWrite: sealUfuidAfterWrite },
          (current, total, label) => setProgress({ current, total, label }),
          addLog,
        )
        const ok = res.uidMatched && res.verifiedBlocks === 64
        recordHistory(activeMeta.uid, 'gen1a-ufuid', ok)
        setProgress({
          current: 1,
          total: 1,
          label: res.sealed ? t.app.verifiedSealed : ok ? t.app.verified64 : t.app.partialVerify(res.verifiedBlocks),
        })
      } else {
        const nickname = customDump
          ? customDump.name
          : selectedFilament
            ? `${selectedFilament.subtype} ${selectedFilament.colorName}`
            : `Bambu ${activeMeta.uid}`
        await chameleonService.emulateInSlot(
          emuSlot,
          activeBytes,
          nickname,
          (current, total, label) => setProgress({ current, total, label }),
          addLog,
        )
        recordHistory(activeMeta.uid, 'emu-slot', true, emuSlot + 1)
        setProgress({ current: 1, total: 1, label: t.app.emulatingSlot(emuSlot + 1) })
      }
      const updated = await chameleonService.refreshDeviceInfo().catch(() => null)
      if (updated) setDevice(updated)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      addLog('error', msg)
      setProgress(null)
    } finally {
      setBusy(false)
    }
  }

  const handleSealOnly = async () => {
    const confirmed = window.confirm(t.app.sealConfirm)
    if (!confirmed) return
    setBusy(true)
    try {
      await chameleonService.sealUfuid(addLog)
    } catch (err) {
      addLog('error', err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const handleModalScan = async (readFullDump: boolean) => {
    setScanningModal(true)
    setScanError(null)
    setScanResult(null)
    try {
      const res = await chameleonService.detectTag(addLog, readFullDump)
      setScanResult(res)
      setLastInspection(res)
      const updated = await chameleonService.refreshDeviceInfo().catch(() => null)
      if (updated) setDevice(updated)
    } catch (err) {
      setScanError(err instanceof Error ? err.message : String(err))
    } finally {
      setScanningModal(false)
    }
  }

  const handleMatchInLibrary = (variantId: string, uid: string) => {
    if (!catalog) return
    const byUid = catalog.filaments.find((f) => f.variants.some((v) => v.uids.some((u) => u.uid === uid)))
    const byVar = catalog.filaments.find((f) => f.variants.some((v) => v.variantId === variantId))
    const match = byUid ?? byVar
    if (match) {
      markPushNav()
      setCustomDump(null)
      setSelectedCategory('ALL')
      setSelectedSubtype('ALL')
      setSelectedNozzle(null)
      setNozzleFilterMode('supported')
      setSearch('')
      setSelectedId(match.id)
      const vi = match.variants.findIndex((v) => v.variantId === variantId || v.uids.some((u) => u.uid === uid))
      setVariantIndex(Math.max(0, vi))
      setUidIndex(0)
      setGuideOpen(false)
      setGuideSection(null)
      setWriterOpen(true)
    } else if (variantId) {
      markPushNav()
      setGuideOpen(false)
      setGuideSection(null)
      setSearch(variantId)
    }
  }

  const collapsedLabel = customDump
    ? customDump.name
    : selectedFilament
      ? `${selectedFilament.subtype} ${selectedFilament.colorName}`
      : ''
  const collapsedColors = customDump
    ? customDump.meta.colors
    : (selectedFilament?.variants[variantIndex] ?? selectedFilament?.variants[0])?.colors ?? ['#888888']

  return (
    <div className="app-shell">
      <Header
        device={device}
        filamentCount={catalog?.stats.filamentCount ?? 0}
        variantCount={catalog?.stats.variantCount ?? 0}
        guideOpen={guideOpen}
        settingsOpen={settingsOpen}
        onGoHome={() => {
          markPushNav()
          setGuideOpen(false)
          setGuideSection(null)
          setImportOpen(false)
          setSettingsOpen(false)
          setWriterOpen(false)
          window.requestAnimationFrame(handleScrollToTop)
        }}
        onToggleGuide={() => {
          markPushNav()
          setGuideOpen((v) => {
            if (v) setGuideSection(null)
            return !v
          })
        }}
        onOpenSettings={() => setSettingsOpen(true)}
        onOpenImport={() => setImportOpen(true)}
        onToggleConnFocus={() => {
          if (guideOpen) {
            markPushNav()
            setGuideOpen(false)
            setGuideSection(null)
            window.requestAnimationFrame(() => {
              document.getElementById('connection-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            })
          } else {
            document.getElementById('connection-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
        }}
      />

      {guideOpen ? (
        <GuideView
          catalog={catalog}
          theme={resolvedTheme}
          show3D={show3D}
          initialSection={guideSection}
          onEnable3D={() => setShow3D(true)}
          onSelectSection={(sectionId) => {
            markPushNav()
            setGuideSection(sectionId)
          }}
          onCopyShareLink={handleCopyShareLink}
          shareCopied={shareCopied}
          onBack={() => {
            markPushNav()
            setGuideOpen(false)
            setGuideSection(null)
          }}
        />
      ) : (
      <main
        ref={workspaceRef}
        className={`workspace ${writerOpen ? 'writer-open' : ''} ${isResizingSplit ? 'resizing' : ''}`}
        style={
          writerRatio !== null
            ? ({ '--writer-width': `${(writerRatio * 100).toFixed(2)}%` } as React.CSSProperties)
            : undefined
        }
      >
        <section ref={libraryPaneRef} className="library-pane" aria-label={t.app.libraryAriaLabel}>
          <ConnectionBar
            device={device}
            connecting={connecting}
            error={connError}
            platform={platform}
            onConnect={handleConnect}
            onDisconnect={handleDisconnect}
            onDismissError={() => setConnError(null)}
          />

          {/* Toolbar */}
          <div className="toolbar">
            <div className="search-wrap">
              <Search size={15} className="search-icon" />
              <input
                id="search-filaments"
                type="search"
                className="search-input"
                placeholder={t.app.searchPlaceholder}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label={t.app.clearSearch}
                  onClick={() => setSearch('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <select
              id="select-nozzle"
              className={`toolbar-select toolbar-nozzle-select ${selectedNozzle ? 'active' : ''}`}
              aria-label={t.nozzle.filterAriaLabel}
              value={selectedNozzle ?? ''}
              onChange={(e) => {
                const val = e.target.value
                handleSelectNozzle(isNozzleId(val) ? val : null)
              }}
            >
              <option value="">{t.nozzle.allNozzles}</option>
              {NOZZLE_TYPES.map((type) => (
                <optgroup key={type} label={t.nozzle.types[type]}>
                  {NOZZLE_SPECS.filter((n) => n.type === type).map((spec) => (
                    <option key={spec.id} value={spec.id}>
                      {t.nozzle.optionLabel(spec.size, t.nozzle.types[spec.type])}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>

            <button
              id="btn-filter-favorites"
              type="button"
              className={`toolbar-toggle ${onlyFavorites ? 'active' : ''}`}
              onClick={() => {
                markPushNav()
                setOnlyFavorites((v) => !v)
              }}
            >
              <Star size={14} fill={onlyFavorites ? 'currentColor' : 'none'} />
              <span className="hide-xs">{t.app.favorites}</span>
            </button>

            <select
              id="select-sort"
              className="toolbar-select"
              aria-label={t.app.sortAriaLabel}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
            >
              <option value="category">{t.app.sortCategory}</option>
              <option value="name">{t.app.sortName}</option>
              <option value="scans">{t.app.sortScans}</option>
              <option value="weight">{t.app.sortWeight}</option>
            </select>
          </div>

          {/* Active Nozzle Support Filter Bar */}
          {selectedNozzle && (
            <div className="nozzle-filter-bar" role="region" aria-label={t.nozzle.filterAriaLabel}>
              <div className="nozzle-filter-pills">
                <button
                  type="button"
                  className={`chip subtle ${nozzleFilterMode === 'supported' ? 'active' : ''}`}
                  onClick={() => setNozzleFilterMode('supported')}
                >
                  {t.nozzle.modeSupported}{' '}
                  <span className="chip-count">{nozzleCounts.recommended + nozzleCounts.compatible}</span>
                </button>
                {nozzleCounts.recommended > 0 && (
                  <button
                    type="button"
                    className={`chip subtle ${nozzleFilterMode === 'recommended' ? 'active' : ''}`}
                    onClick={() => setNozzleFilterMode('recommended')}
                  >
                    {t.nozzle.modeRecommended} <span className="chip-count">{nozzleCounts.recommended}</span>
                  </button>
                )}
                {nozzleCounts.notRecommended > 0 && (
                  <button
                    type="button"
                    className={`chip subtle ${nozzleFilterMode === 'all-usable' ? 'active' : ''}`}
                    onClick={() => setNozzleFilterMode('all-usable')}
                  >
                    {t.nozzle.modeIncludeNotRec}{' '}
                    <span className="chip-count">
                      {nozzleCounts.recommended + nozzleCounts.compatible + nozzleCounts.notRecommended}
                    </span>
                  </button>
                )}
              </div>
              <div className="nozzle-filter-meta">
                {nozzleCounts.incompatible > 0 && (
                  <span className="nozzle-hidden-note">
                    {t.nozzle.hiddenIncompatible(nozzleCounts.incompatible)}
                  </span>
                )}
                <button
                  type="button"
                  className="crumb-reset"
                  onClick={() => handleSelectNozzle(null)}
                >
                  {t.nozzle.clearNozzle}
                </button>
              </div>
            </div>
          )}

          {/* Categories */}
          {catalog && (
            <div className="chip-row" role="tablist" aria-label={t.app.categoriesAriaLabel}>
              <button
                type="button"
                className={`chip ${selectedCategory === 'ALL' ? 'active' : ''}`}
                onClick={() => {
                  markPushNav()
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                {t.app.all} <span className="chip-count">{totalScopeCount}</span>
              </button>
              {catalog.categories
                .filter(
                  (cat) =>
                    (!onlyFavorites && !selectedNozzle) ||
                    (categoryCounts[cat] ?? 0) > 0 ||
                    selectedCategory === cat,
                )
                .map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`chip ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => {
                      markPushNav()
                      setSelectedCategory(cat)
                      setSelectedSubtype('ALL')
                    }}
                  >
                    {cat} <span className="chip-count">{categoryCounts[cat] ?? 0}</span>
                  </button>
                ))}
            </div>
          )}

          {/* Subtypes (Layer 2) */}
          {availableSubtypes.length > 1 && (
            <div className="chip-row" aria-label={t.app.subtypesAriaLabel}>
              <button
                type="button"
                className={`chip subtle ${selectedSubtype === 'ALL' ? 'active' : ''}`}
                onClick={() => {
                  markPushNav()
                  setSelectedSubtype('ALL')
                }}
              >
                {t.app.allCategory(selectedCategory)} <span className="chip-count">{categoryCounts[selectedCategory] ?? 0}</span>
              </button>
              {availableSubtypes.map((opt) => (
                <button
                  key={opt.subtype}
                  type="button"
                  className={`chip subtle ${selectedSubtype === opt.subtype ? 'active' : ''}`}
                  onClick={() => {
                    markPushNav()
                    setSelectedSubtype((prev) => (prev === opt.subtype ? 'ALL' : opt.subtype))
                  }}
                >
                  {opt.label} <span className="chip-count">{opt.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Active layer breadcrumb */}
          {selectedCategory !== 'ALL' && (
            <div className="filter-breadcrumb" aria-label={t.app.activeFilterAriaLabel}>
              <button
                type="button"
                className="crumb-btn"
                onClick={() => {
                  markPushNav()
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                {t.app.all}
              </button>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className={`crumb-btn ${selectedSubtype === 'ALL' ? 'current' : ''}`}
                onClick={() => {
                  markPushNav()
                  setSelectedSubtype('ALL')
                }}
              >
                {selectedCategory}
              </button>
              {selectedSubtype !== 'ALL' && (
                <>
                  <span className="crumb-sep">›</span>
                  <span className="crumb-current">{shortSubtypeLabel(selectedCategory, selectedSubtype, t.app.standard)}</span>
                </>
              )}
              <button
                type="button"
                className="crumb-reset"
                onClick={() => {
                  markPushNav()
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                {t.app.reset}
              </button>
            </div>
          )}

          {/* Recent Writes */}
          {history.length > 0 && (
            <div className="recent-strip" aria-label={t.app.recentWritesAriaLabel}>
              <span className="recent-label">{t.app.recent}</span>
              {history.slice(0, 6).map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="recent-pill"
                  title={`${h.label} (${h.uid})`}
                  onClick={() => {
                    if (h.filamentId) handleSelectFilament(h.filamentId)
                  }}
                >
                  <span
                    className="recent-dot"
                    style={{
                      background:
                        h.colors.length >= 2
                          ? `linear-gradient(135deg, ${h.colors[0]} 50%, ${h.colors[1]} 50%)`
                          : h.colorHex,
                    }}
                  />
                  <span>{h.label}</span>
                </button>
              ))}
            </div>
          )}

          {/* Results Count */}
          {catalog && (() => {
            const res = t.app.showingResults(filteredFilaments.length, catalog.stats.filamentCount)
            return (
              <div className="results-meta">
                <span>
                  {res.before}<strong>{res.count}</strong>{res.after}
                </span>
              </div>
            )
          })()}

          {/* Grid / Loading / Error */}
          {loadError ? (
            <div className="empty-state">
              <p style={{ margin: 0, color: 'var(--danger)', fontWeight: 600 }}>{t.app.failedToLoad}</p>
              <p style={{ margin: 0, fontSize: 13 }}>{loadError}</p>
            </div>
          ) : !catalog ? (
            <div className="empty-state">
              <Loader2 size={24} className="spinner" />
              <p style={{ margin: 0 }}>{t.app.loadingLibrary}</p>
            </div>
          ) : filteredFilaments.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>{t.app.noMatchingTitle}</p>
              <p style={{ margin: 0, fontSize: 13 }}>{t.app.noMatchingDesc}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  markPushNav()
                  setSearch('')
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                  setSelectedNozzle(null)
                  setNozzleFilterMode('supported')
                  setOnlyFavorites(false)
                }}
              >
                {t.app.resetFilters}
              </button>
            </div>
          ) : (
            <div className="filament-grid">
              {filteredFilaments.map((f) => (
                <FilamentCard
                  key={f.id}
                  filament={f}
                  selected={!customDump && selectedId === f.id}
                  favorite={favorites.includes(f.id)}
                  nozzleSupport={
                    selectedNozzle
                      ? getNozzleSupport(getFilamentNozzleProfile(f.subtype, f.category), selectedNozzle)
                      : null
                  }
                  onSelect={() => handleSelectFilament(f.id)}
                  onToggleFavorite={(e) => handleToggleFavorite(f.id, e)}
                />
              ))}
            </div>
          )}
          <footer className="app-footer">
            <span>
              {t.app.footerLibPrefix}
              <a href="https://github.com/queengooborg/Bambu-Lab-RFID-Library" target="_blank" rel="noreferrer">
                queengooborg/Bambu-Lab-RFID-Library
              </a>
              {catalog ? t.app.footerBundled(catalog.stats.bundledUidCount) : ''}
            </span>
            <span>
              {t.app.footerPoweredBy}
              <a href="https://github.com/taichunmin/chameleon-ultra.js" target="_blank" rel="noreferrer">
                chameleon-ultra.js
              </a>
              {t.app.footerRunsLocally}
            </span>
          </footer>
        </section>

        {writerOpen && (
          <div
            className={`split-resizer ${isResizingSplit ? 'dragging' : ''}`}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={t.app.resizerAriaLabel}
            aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
            aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
            aria-valuenow={Math.round((writerRatio ?? 0.35) * 100)}
            title={t.app.resizerTitle}
            onPointerDown={handleSplitPointerDown}
            onPointerMove={handleSplitPointerMove}
            onPointerUp={finishSplitDrag}
            onPointerCancel={finishSplitDrag}
            onLostPointerCapture={finishSplitDrag}
            onDoubleClick={handleSplitReset}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                const ws = workspaceRef.current
                const current =
                  writerRatio ??
                  (ws
                    ? Math.min(
                        MAX_SPLIT_RATIO,
                        Math.max(MIN_SPLIT_RATIO, 400 / Math.max(1, ws.getBoundingClientRect().width)),
                      )
                    : 0.35)
                const delta = e.key === 'ArrowLeft' ? 0.02 : -0.02
                const next = Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, current + delta))
                setWriterRatio(next)
                saveSplitRatio(next)
              } else if (e.key === 'Enter' || e.key === 'Home') {
                e.preventDefault()
                handleSplitReset()
              }
            }}
          />
        )}

        <WriterPanel
          filament={selectedFilament}
          customDump={customDump}
          variantIndex={variantIndex}
          uidIndex={uidIndex}
          onChangeVariant={(idx) => {
            setVariantIndex(idx)
            setUidIndex(0)
          }}
          onChangeUid={setUidIndex}
          onClearCustom={() => setCustomDump(null)}
          favorite={selectedFilament ? favorites.includes(selectedFilament.id) : false}
          onToggleFavorite={() => selectedFilament && handleToggleFavorite(selectedFilament.id)}
          show3D={show3D}
          activeNozzle={selectedNozzle}
          onSelectNozzle={(id) => handleSelectNozzle(selectedNozzle === id ? null : id)}
          onCopyShareLink={handleCopyShareLink}
          shareCopied={shareCopied}
          device={device}
          platform={platform}
          writeMode={writeMode}
          onChangeWriteMode={setWriteMode}
          sealUfuidAfterWrite={sealUfuidAfterWrite}
          onToggleSealAfterWrite={setSealUfuidAfterWrite}
          emuSlot={emuSlot}
          onChangeEmuSlot={setEmuSlot}
          activeMeta={activeMeta}
          activeBytes={activeBytes}
          validationIssues={validationIssues}
          busy={busy}
          progress={progress}
          lastInspection={lastInspection}
          logs={logs}
          onClearLogs={() => setLogs([])}
          onDetectTag={handleDetectTag}
          onWrite={handleWrite}
          onSealOnly={handleSealOnly}
          open={writerOpen}
          onClose={() => {
            markPushNav()
            setWriterOpen(false)
          }}
        />
      </main>
      )}

      {!guideOpen && showBackToTop && (
        <button
          id="btn-back-to-top"
          type="button"
          className="back-to-top-pill"
          onClick={handleScrollToTop}
          aria-label={t.app.backToTopAria}
          title={t.app.backToTopTitle}
        >
          <ArrowUp size={15} />
          <span>{t.app.backToTop}</span>
        </button>
      )}

      {!guideOpen && !writerOpen && (customDump || selectedFilament) && (
        <button
          id="btn-expand-writer-pill"
          type="button"
          className="writer-collapsed-pill"
          onClick={() => {
            markPushNav()
            setWriterOpen(true)
          }}
          aria-label={t.app.openInspectorFor(collapsedLabel)}
        >
          <span
            className="writer-collapsed-swatch"
            style={{
              background:
                collapsedColors.length >= 2
                  ? `linear-gradient(135deg, ${collapsedColors[0]} 50%, ${collapsedColors[1]} 50%)`
                  : collapsedColors[0] ?? '#888888',
            }}
          />
          <span className="writer-collapsed-label">{collapsedLabel}</span>
          <PanelRightOpen size={15} />
        </button>
      )}

      <ImportCustomModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={(entry) => {
          setCustomDump(entry)
          setProgress(null)
          addLog('success', t.app.importedLog(entry.name, entry.meta.uid))
          setGuideOpen(false)
          setGuideSection(null)
          setWriterOpen(true)
        }}
        device={device}
        scanning={scanningModal}
        scanResult={scanResult}
        scanError={scanError}
        onScan={handleModalScan}
        onMatchInLibrary={handleMatchInLibrary}
      />

      <SettingsModal
        open={settingsOpen}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        accentTheme={accentTheme}
        show3D={show3D}
        catalog={catalog}
        favoritesCount={favorites.length}
        historyCount={history.length}
        onChangeThemeMode={setThemeMode}
        onChangeAccentTheme={setAccentTheme}
        onChangeShow3D={setShow3D}
        onClearStorage={handleClearStorage}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  )
}

export default App
