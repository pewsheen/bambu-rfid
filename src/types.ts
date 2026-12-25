export type TransportType = 'serial' | 'ble'

export type WriteMode = 'fuid-gen2' | 'gen1a-ufuid' | 'emu-slot'

export interface UidEntry {
  uid: string
  productionDate: string
  sourcePath: string
  store: 'primary' | 'extra' | 'custom'
  index: number
}

export interface FilamentVariant {
  variantId: string
  materialId: string
  filamentType: string
  detailedType: string
  colorHex: string
  colorRgba: string
  alpha: number
  colors: string[]
  weightGrams: number
  diameterMm: number
  dryingTempC: number
  dryingTimeH: number
  bedTempType: number
  bedTempC: number
  minHotendC: number
  maxHotendC: number
  nozzleDiameterMm: number
  spoolWidthMm: number
  filamentLengthM: number
  totalSourceScans: number
  uids: UidEntry[]
}

export interface FilamentItem {
  id: string
  category: string
  subtype: string
  colorName: string
  variants: FilamentVariant[]
}

export interface LibraryStats {
  totalSourceFiles: number
  totalValidDumps: number
  rejected: Record<string, number>
  filamentCount: number
  variantCount: number
  bundledUidCount: number
  primaryBytes: number
  extraBytes: number
}

export interface LibraryCatalog {
  schemaVersion: number
  sourceRepo: string
  sourceCommit: string
  sourceCommitDate?: string
  generatedAt: string
  stats: LibraryStats
  categories: string[]
  filaments: FilamentItem[]
}

export interface ParsedBambuMeta {
  uid: string
  atqa: string
  sak: string
  bccValid: boolean
  aclValid: boolean
  keysMatchKdf: boolean
  signaturePresent: boolean
  variantId: string
  materialId: string
  filamentType: string
  detailedType: string
  colorHex: string
  colorRgba: string
  alpha: number
  colors: string[]
  weightGrams: number
  diameterMm: number
  dryingTempC: number
  dryingTimeH: number
  bedTempType: number
  bedTempC: number
  minHotendC: number
  maxHotendC: number
  nozzleDiameterMm: number
  spoolWidthMm: number
  productionDate: string
  shortDate: string
  filamentLengthM: number
  trayUid: string
}

export interface CustomDumpEntry {
  id: string
  name: string
  sourceFormat: 'bin' | 'json' | 'nfc'
  bytes: Uint8Array
  meta: ParsedBambuMeta
  addedAt: string
}

export interface DeviceInfo {
  transport: TransportType
  version: string
  deviceType: string
  batteryPercent: number | null
  batteryVoltageMv: number | null
  mode: 'reader' | 'emulator'
  activeSlot: number | null
}

export type TagKind =
  | 'gen1a-ufuid'
  | 'default-key-blank'
  | 'bambu-tag'
  | 'locked-other'
  | 'unknown'

export interface TagInspection {
  uid: string
  atqa: string
  sak: string
  gen1aUnlocked: boolean
  defaultKeySector0: boolean
  bambuKeySector0: boolean
  kind: TagKind
  summary: string
  bambuMeta?: ParsedBambuMeta
  rawDump?: Uint8Array
  readBlocks?: number
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error'

export interface LogEntry {
  id: string
  time: string
  level: LogLevel
  message: string
}

export interface WriteHistoryEntry {
  id: string
  timestamp: string
  filamentId: string
  label: string
  colorHex: string
  colors: string[]
  uid: string
  mode: WriteMode
  verified: boolean
  slot?: number
}

export interface PlatformCapabilities {
  hasWebSerial: boolean
  hasWebBluetooth: boolean
  isIOS: boolean
  isSafari: boolean
  isBluefy: boolean
  isStandalonePwa: boolean
  isMac: boolean
  isWindows: boolean
  isAndroid: boolean
  isSecureContext: boolean
}
