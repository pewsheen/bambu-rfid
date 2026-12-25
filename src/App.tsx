import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Search, Star, X } from 'lucide-react'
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
import { Header } from './components/Header'
import { ImportCustomModal } from './components/ImportCustomModal'
import { ScanModal } from './components/ScanModal'
import { WriterPanel } from './components/WriterPanel'

type SortOption = 'category' | 'name' | 'scans' | 'weight'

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
  const [mobileWriterOpen, setMobileWriterOpen] = useState(false)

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

  const addLog = useCallback((level: LogLevel, message: string) => {
    setLogs((prev) => [
      ...prev.slice(-150),
      { id: `${Date.now()}-${Math.random()}`, time: formatNowTime(), level, message },
    ])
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
    if (window.matchMedia('(max-width: 780px)').matches) {
      setMobileWriterOpen(true)
    }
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
      if (window.matchMedia('(max-width: 780px)').matches) setMobileWriterOpen(true)
    } else if (variantId) {
      setSearch(variantId)
    }
  }

  return (
    <div className="app-shell">
      <Header
        device={device}
        filamentCount={catalog?.stats.filamentCount ?? 0}
        variantCount={catalog?.stats.variantCount ?? 0}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onOpenScan={() => setScanOpen(true)}
        onOpenImport={() => setImportOpen(true)}
        onToggleConnFocus={() =>
          document.getElementById('connection-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      />

      <ConnectionBar
        device={device}
        connecting={connecting}
        error={connError}
        platform={platform}
        onConnect={handleConnect}
        onDisconnect={handleDisconnect}
        onDismissError={() => setConnError(null)}
      />

      <main className="workspace">
        <section className="library-pane" aria-label="Filament RFID Library">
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
              <span className="mono">
                {catalog.sourceRepo}@{catalog.sourceCommit}
              </span>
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
        </section>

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
          mobileOpen={mobileWriterOpen}
          onCloseMobile={() => setMobileWriterOpen(false)}
        />
      </main>

      <footer className="app-footer">
        <span>
          Library generated from{' '}
          <a href="https://github.com/pewsheen/bambu-lab-rfid-library" target="_blank" rel="noreferrer">
            pewsheen/bambu-lab-rfid-library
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
          if (window.matchMedia('(max-width: 780px)').matches) setMobileWriterOpen(true)
        }}
      />
    </div>
  )
}

export default App
