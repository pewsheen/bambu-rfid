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
  getDumpBytes,
  loadFavorites,
  loadLibraryCatalog,
  loadTheme,
  loadWriteHistory,
  saveFavorites,
  saveTheme,
  saveWriteHistory,
} from './lib/libraryStore'
import { detectPlatform } from './lib/platform'
import { ConnectionBar } from './components/ConnectionBar'
import { FilamentCard } from './components/FilamentCard'
import { GuideView } from './components/GuideView'
import { Header } from './components/Header'
import { ImportCustomModal } from './components/ImportCustomModal'
import { ScanModal } from './components/ScanModal'
import { WriterPanel } from './components/WriterPanel'

type SortOption = 'category' | 'name' | 'scans' | 'weight'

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

function shortSubtypeLabel(category: string, subtype: string): string {
  if (subtype.startsWith('Support for ')) return subtype.slice('Support for '.length)
  if (subtype === category) return 'Standard'
  if (subtype.startsWith(`${category} `)) {
    const trimmed = subtype.slice(category.length + 1)
    return trimmed.startsWith('for ') ? trimmed.slice(4) : trimmed
  }
  if (subtype.startsWith(`${category}-`)) return subtype.slice(category.length + 1)
  return subtype
}

export const App: React.FC = () => {
  const platform = useMemo(() => detectPlatform(), [])

  const [theme, setTheme] = useState<'light' | 'dark'>(() => loadTheme())
  const [catalog, setCatalog] = useState<LibraryCatalog | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Filters
  const [search, setSearch] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [selectedSubtype, setSelectedSubtype] = useState<string>('ALL')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [sortBy, setSortBy] = useState<SortOption>('category')

  // Persistence
  const [favorites, setFavorites] = useState<string[]>(() => loadFavorites())
  const [history, setHistory] = useState<WriteHistoryEntry[]>(() => loadWriteHistory())

  // Selection
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [variantIndex, setVariantIndex] = useState(0)
  const [uidIndex, setUidIndex] = useState(0)
  const [customDump, setCustomDump] = useState<CustomDumpEntry | null>(null)
  const [writerOpen, setWriterOpen] = useState(false)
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

  // Modals
  const [scanOpen, setScanOpen] = useState(false)
  const [scanningModal, setScanningModal] = useState(false)
  const [scanResult, setScanResult] = useState<TagInspection | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(false)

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

  // Theme sync
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    saveTheme(theme)
  }, [theme])

  // Load library catalog on boot
  useEffect(() => {
    loadLibraryCatalog()
      .then((cat) => {
        setCatalog(cat)
        const starter = cat.filaments.find((f) => f.subtype === 'PLA Basic' && f.colorName === 'Bambu Green')
          ?? cat.filaments[0]
        if (starter) setSelectedId(starter.id)
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)))
  }, [])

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

  // Subtypes for active category (with counts & short labels)
  const availableSubtypes = useMemo(() => {
    if (!catalog || selectedCategory === 'ALL') return []
    const counts = new Map<string, number>()
    for (const f of catalog.filaments) {
      if (f.category !== selectedCategory) continue
      if (onlyFavorites && !favorites.includes(f.id)) continue
      counts.set(f.subtype, (counts.get(f.subtype) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([subtype, count]) => ({
        subtype,
        label: shortSubtypeLabel(selectedCategory, subtype),
        count,
      }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [catalog, selectedCategory, onlyFavorites, favorites])

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    if (!catalog) return counts
    for (const f of catalog.filaments) {
      if (onlyFavorites && !favorites.includes(f.id)) continue
      counts[f.category] = (counts[f.category] || 0) + 1
    }
    return counts
  }, [catalog, onlyFavorites, favorites])

  const totalScopeCount = useMemo(() => {
    if (!catalog) return 0
    return onlyFavorites ? catalog.filaments.filter((f) => favorites.includes(f.id)).length : catalog.stats.filamentCount
  }, [catalog, onlyFavorites, favorites])

  // Filtered & sorted filaments
  const filteredFilaments = useMemo(() => {
    if (!catalog) return []
    const q = search.trim().toLowerCase()
    const list = catalog.filaments.filter((f) => {
      if (onlyFavorites && !favorites.includes(f.id)) return false
      if (selectedCategory !== 'ALL' && f.category !== selectedCategory) return false
      if (selectedSubtype !== 'ALL' && f.subtype !== selectedSubtype) return false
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
  }, [catalog, search, selectedCategory, selectedSubtype, onlyFavorites, favorites, sortBy])

  const handleSelectFilament = (id: string) => {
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
      addLog('error', `Connection failed: ${msg}`)
    } finally {
      setConnecting(null)
    }
  }

  const handleDisconnect = async () => {
    await chameleonService.disconnect()
    setDevice(null)
    addLog('info', 'Disconnected from Chameleon Ultra.')
  }

  const handleDetectTag = async () => {
    setBusy(true)
    setProgress(null)
    try {
      const info = await chameleonService.detectTag(addLog, false)
      setLastInspection(info)
      if (info.kind === 'gen1a-ufuid' && writeMode === 'fuid-gen2') {
        addLog('info', 'Tip: Gen1a/UFUID tag detected — switch target to "UFUID / Gen1a" to write & seal.')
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
    setProgress({ current: 0, total: 100, label: 'Starting…' })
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
          label: ok ? 'Verified 64 / 64 blocks!' : `Partial verify (${res.verifiedBlocks}/64)`,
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
          label: res.sealed ? 'Verified & UFUID Sealed!' : ok ? 'Verified 64 / 64 blocks!' : `Partial verify (${res.verifiedBlocks}/64)`,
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
        setProgress({ current: 1, total: 1, label: `Emulating in Slot ${emuSlot + 1}` })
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
    const confirmed = window.confirm(
      'Sealing a UFUID tag is IRREVERSIBLE and permanently locks its UID and magic backdoor so it works in a Bambu AMS. Proceed?',
    )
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
      setCustomDump(null)
      setSelectedCategory('ALL')
      setSelectedSubtype('ALL')
      setSearch('')
      setSelectedId(match.id)
      const vi = match.variants.findIndex((v) => v.variantId === variantId || v.uids.some((u) => u.uid === uid))
      setVariantIndex(Math.max(0, vi))
      setUidIndex(0)
      setGuideOpen(false)
      setWriterOpen(true)
    } else if (variantId) {
      setGuideOpen(false)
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
        theme={theme}
        writerOpen={writerOpen && !guideOpen}
        guideOpen={guideOpen}
        onToggleGuide={() => setGuideOpen((v) => !v)}
        onToggleWriter={() => {
          if (guideOpen) {
            setGuideOpen(false)
            setWriterOpen(true)
          } else {
            setWriterOpen((v) => !v)
          }
        }}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenScan={() => setScanOpen(true)}
        onOpenImport={() => setImportOpen(true)}
        onToggleConnFocus={() => {
          if (guideOpen) {
            setGuideOpen(false)
            window.requestAnimationFrame(() => {
              document.getElementById('connection-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
            })
          } else {
            document.getElementById('connection-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }
        }}
      />

      {guideOpen ? (
        <GuideView catalog={catalog} theme={theme} onBack={() => setGuideOpen(false)} />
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
        <section ref={libraryPaneRef} className="library-pane" aria-label="Filament RFID Library">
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
                placeholder="Search color, type, variant, or UID…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button
                  type="button"
                  className="search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearch('')}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <button
              id="btn-filter-favorites"
              type="button"
              className={`toolbar-toggle ${onlyFavorites ? 'active' : ''}`}
              onClick={() => setOnlyFavorites((v) => !v)}
            >
              <Star size={14} fill={onlyFavorites ? 'currentColor' : 'none'} />
              <span className="hide-xs">Favorites</span>
            </button>

            <select
              id="select-sort"
              className="toolbar-select"
              aria-label="Sort filaments"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
            >
              <option value="category">Sort: Material</option>
              <option value="name">Sort: Color Name</option>
              <option value="scans">Sort: Most Scanned</option>
              <option value="weight">Sort: Spool Weight</option>
            </select>
          </div>

          {/* Categories */}
          {catalog && (
            <div className="chip-row" role="tablist" aria-label="Material categories">
              <button
                type="button"
                className={`chip ${selectedCategory === 'ALL' ? 'active' : ''}`}
                onClick={() => {
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                All <span className="chip-count">{totalScopeCount}</span>
              </button>
              {catalog.categories
                .filter((cat) => !onlyFavorites || (categoryCounts[cat] ?? 0) > 0 || selectedCategory === cat)
                .map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`chip ${selectedCategory === cat ? 'active' : ''}`}
                    onClick={() => {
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
            <div className="chip-row" aria-label="Material subtypes">
              <button
                type="button"
                className={`chip subtle ${selectedSubtype === 'ALL' ? 'active' : ''}`}
                onClick={() => setSelectedSubtype('ALL')}
              >
                All {selectedCategory} <span className="chip-count">{categoryCounts[selectedCategory] ?? 0}</span>
              </button>
              {availableSubtypes.map((opt) => (
                <button
                  key={opt.subtype}
                  type="button"
                  className={`chip subtle ${selectedSubtype === opt.subtype ? 'active' : ''}`}
                  onClick={() => setSelectedSubtype((prev) => (prev === opt.subtype ? 'ALL' : opt.subtype))}
                >
                  {opt.label} <span className="chip-count">{opt.count}</span>
                </button>
              ))}
            </div>
          )}

          {/* Active layer breadcrumb */}
          {selectedCategory !== 'ALL' && (
            <div className="filter-breadcrumb" aria-label="Active filter path">
              <button
                type="button"
                className="crumb-btn"
                onClick={() => {
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                All
              </button>
              <span className="crumb-sep">›</span>
              <button
                type="button"
                className={`crumb-btn ${selectedSubtype === 'ALL' ? 'current' : ''}`}
                onClick={() => setSelectedSubtype('ALL')}
              >
                {selectedCategory}
              </button>
              {selectedSubtype !== 'ALL' && (
                <>
                  <span className="crumb-sep">›</span>
                  <span className="crumb-current">{shortSubtypeLabel(selectedCategory, selectedSubtype)}</span>
                </>
              )}
              <button
                type="button"
                className="crumb-reset"
                onClick={() => {
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                }}
              >
                Reset
              </button>
            </div>
          )}

          {/* Recent Writes */}
          {history.length > 0 && (
            <div className="recent-strip" aria-label="Recent writes">
              <span className="recent-label">Recent</span>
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
          {catalog && (
            <div className="results-meta">
              <span>
                Showing <strong>{filteredFilaments.length}</strong> of {catalog.stats.filamentCount} filaments
              </span>
              <a
                className="mono commit-link"
                href={`https://github.com/${catalog.sourceRepo}/commit/${catalog.sourceCommit}`}
                target="_blank"
                rel="noreferrer"
                title={`View commit ${catalog.sourceCommit} on GitHub`}
              >
                {catalog.sourceRepo}@{catalog.sourceCommit}
                {catalog.sourceCommitDate ? ` (${catalog.sourceCommitDate.slice(0, 10)})` : ''}
              </a>
            </div>
          )}

          {/* Grid / Loading / Error */}
          {loadError ? (
            <div className="empty-state">
              <p style={{ margin: 0, color: 'var(--danger)', fontWeight: 600 }}>Failed to load library</p>
              <p style={{ margin: 0, fontSize: 13 }}>{loadError}</p>
            </div>
          ) : !catalog ? (
            <div className="empty-state">
              <Loader2 size={24} className="spinner" />
              <p style={{ margin: 0 }}>Loading validated Bambu RFID library…</p>
            </div>
          ) : filteredFilaments.length === 0 ? (
            <div className="empty-state">
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>No matching filaments</p>
              <p style={{ margin: 0, fontSize: 13 }}>Try clearing your search or switching material filters.</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSearch('')
                  setSelectedCategory('ALL')
                  setSelectedSubtype('ALL')
                  setOnlyFavorites(false)
                }}
              >
                Reset filters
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
                  onSelect={() => handleSelectFilament(f.id)}
                  onToggleFavorite={(e) => handleToggleFavorite(f.id, e)}
                />
              ))}
            </div>
          )}
          <footer className="app-footer">
            <span>
              Library generated from{' '}
              <a href="https://github.com/queengooborg/Bambu-Lab-RFID-Library" target="_blank" rel="noreferrer">
                queengooborg/Bambu-Lab-RFID-Library
              </a>
              {catalog ? ` (${catalog.stats.bundledUidCount} verified UIDs bundled offline)` : ''}
            </span>
            <span>
              Powered by{' '}
              <a href="https://github.com/taichunmin/chameleon-ultra.js" target="_blank" rel="noreferrer">
                chameleon-ultra.js
              </a>{' '}
              · Runs 100% locally in your browser
            </span>
          </footer>
        </section>

        {writerOpen && (
          <div
            className={`split-resizer ${isResizingSplit ? 'dragging' : ''}`}
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label="Resize filament library and inspector panes"
            aria-valuemin={Math.round(MIN_SPLIT_RATIO * 100)}
            aria-valuemax={Math.round(MAX_SPLIT_RATIO * 100)}
            aria-valuenow={Math.round((writerRatio ?? 0.35) * 100)}
            title="Drag to resize panes (double-click to reset)"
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
          onClose={() => setWriterOpen(false)}
        />
      </main>
      )}

      {!guideOpen && showBackToTop && (
        <button
          id="btn-back-to-top"
          type="button"
          className="back-to-top-pill"
          onClick={handleScrollToTop}
          aria-label="Scroll back to top"
          title="Back to top"
        >
          <ArrowUp size={15} />
          <span>Top</span>
        </button>
      )}

      {!guideOpen && !writerOpen && (customDump || selectedFilament) && (
        <button
          id="btn-expand-writer-pill"
          type="button"
          className="writer-collapsed-pill"
          onClick={() => setWriterOpen(true)}
          aria-label={`Open inspector for ${collapsedLabel}`}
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

      <ScanModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        device={device}
        scanning={scanningModal}
        result={scanResult}
        error={scanError}
        onScan={handleModalScan}
        onMatchInLibrary={handleMatchInLibrary}
      />

      <ImportCustomModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImport={(entry) => {
          setCustomDump(entry)
          setProgress(null)
          addLog('success', `Imported custom dump: ${entry.name} (${entry.meta.uid}).`)
          setGuideOpen(false)
          setWriterOpen(true)
        }}
      />
    </div>
  )
}

export default App
