import type { ParsedBambuMeta } from '../types'

export const DUMP_SIZE = 1024
export const BLOCK_SIZE = 16
export const SECTOR_COUNT = 16
export const BLOCKS_PER_SECTOR = 4
export const TOTAL_BLOCKS = 64
export const EXPECTED_ACL_HEX = '87878769'

// Publicly documented HKDF-SHA256 salt from Bambu-Research-Group/RFID-Tag-Guide
const BAMBU_KDF_SALT = hexToBytes('9A759CF2C4F7CAFF222CB9769B41BC96')
const INFO_KEY_A = new TextEncoder().encode('RFID-A\0')
const INFO_KEY_B = new TextEncoder().encode('RFID-B\0')

export function bytesToHex(bytes: Uint8Array, separator = ''): string {
  const parts: string[] = []
  for (let i = 0; i < bytes.length; i++) {
    parts.push(bytes[i].toString(16).padStart(2, '0').toUpperCase())
  }
  return parts.join(separator)
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  if (clean.length % 2 !== 0) {
    throw new Error(`Invalid hex string length: ${clean.length}`)
  }
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

function readAscii(buf: Uint8Array, offset: number, length: number): string {
  let end = offset + length
  while (end > offset && buf[end - 1] === 0) end--
  let out = ''
  for (let i = offset; i < end; i++) {
    const c = buf[i]
    if (c >= 0x20 && c <= 0x7e) out += String.fromCharCode(c)
  }
  return out.trim()
}

function readU16LE(buf: Uint8Array, offset: number): number {
  return buf[offset] | (buf[offset + 1] << 8)
}

function readF32LE(buf: Uint8Array, offset: number): number {
  const view = new DataView(buf.buffer, buf.byteOffset + offset, 4)
  return view.getFloat32(0, true)
}

export function computeBcc(uid4: Uint8Array): number {
  return (uid4[0] ^ uid4[1] ^ uid4[2] ^ uid4[3]) & 0xff
}

export async function deriveBambuKeys(uid4: Uint8Array): Promise<{
  keysA: Uint8Array[]
  keysB: Uint8Array[]
}> {
  if (uid4.length !== 4) {
    throw new Error(`Expected 4-byte UID for Bambu key derivation, got ${uid4.length}`)
  }
  const subtle = globalThis.crypto?.subtle
  if (!subtle) {
    throw new Error('Web Crypto API (crypto.subtle) is unavailable in this context (requires HTTPS or localhost).')
  }

  const baseKey = await subtle.importKey('raw', toArrayBuffer(uid4), 'HKDF', false, ['deriveBits'])
  const saltBuf = toArrayBuffer(BAMBU_KDF_SALT)

  const [bitsA, bitsB] = await Promise.all([
    subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: saltBuf, info: toArrayBuffer(INFO_KEY_A) }, baseKey, 96 * 8),
    subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: saltBuf, info: toArrayBuffer(INFO_KEY_B) }, baseKey, 96 * 8),
  ])

  const bufA = new Uint8Array(bitsA)
  const bufB = new Uint8Array(bitsB)
  const keysA: Uint8Array[] = []
  const keysB: Uint8Array[] = []

  for (let s = 0; s < SECTOR_COUNT; s++) {
    keysA.push(bufA.slice(s * 6, s * 6 + 6))
    keysB.push(bufB.slice(s * 6, s * 6 + 6))
  }

  return { keysA, keysB }
}

export function extractSectorKeys(dump: Uint8Array): {
  keysA: Uint8Array[]
  keysB: Uint8Array[]
} {
  if (dump.length !== DUMP_SIZE) {
    throw new Error(`Expected ${DUMP_SIZE}-byte dump, got ${dump.length}`)
  }
  const keysA: Uint8Array[] = []
  const keysB: Uint8Array[] = []
  for (let s = 0; s < SECTOR_COUNT; s++) {
    const trailerOffset = s * 64 + 48
    keysA.push(dump.slice(trailerOffset, trailerOffset + 6))
    keysB.push(dump.slice(trailerOffset + 10, trailerOffset + 16))
  }
  return { keysA, keysB }
}

export function hasValidAclBytes(dump: Uint8Array): boolean {
  if (dump.length !== DUMP_SIZE) return false
  for (let s = 0; s < SECTOR_COUNT; s++) {
    const acl = bytesToHex(dump.subarray(s * 64 + 54, s * 64 + 58))
    if (acl !== EXPECTED_ACL_HEX) return false
  }
  return true
}

export function hasRsaSignature(dump: Uint8Array): boolean {
  if (dump.length !== DUMP_SIZE) return false
  let nonZero = 0
  for (let b = 40; b < 64; b++) {
    if (b % 4 === 3) continue
    for (let i = 0; i < 16; i++) {
      if (dump[b * 16 + i] !== 0) nonZero++
    }
  }
  return nonZero >= 100
}

export function parseBambuDumpSync(
  dump: Uint8Array,
  keysMatchKdf = false,
): ParsedBambuMeta {
  if (dump.length !== DUMP_SIZE) {
    throw new Error(`Invalid MIFARE Classic 1K dump length: ${dump.length} (expected ${DUMP_SIZE})`)
  }

  const uidBytes = dump.subarray(0, 4)
  const uid = bytesToHex(uidBytes)
  const bccValid = computeBcc(uidBytes) === dump[4]
  const sak = bytesToHex(dump.subarray(5, 6))
  const atqa = bytesToHex(new Uint8Array([dump[7], dump[6]]))

  const variantId = readAscii(dump, 16, 8)
  const materialId = readAscii(dump, 24, 8)
  const filamentType = readAscii(dump, 32, 16)
  const detailedType = readAscii(dump, 64, 16)

  const rgba = dump.subarray(80, 84)
  const colorHex = `#${bytesToHex(rgba.subarray(0, 3))}`
  const colorRgba = bytesToHex(rgba)
  const alpha = rgba[3]

  const weightGrams = readU16LE(dump, 84)
  const rawDiameter = readF32LE(dump, 88)
  const diameterMm = Number.isFinite(rawDiameter) && rawDiameter > 0 && rawDiameter < 10
    ? Number(rawDiameter.toFixed(2))
    : 1.75

  const dryingTempC = readU16LE(dump, 96)
  const dryingTimeH = readU16LE(dump, 98)
  const bedTempType = readU16LE(dump, 100)
  const bedTempC = readU16LE(dump, 102)
  const maxHotendC = readU16LE(dump, 104)
  const minHotendC = readU16LE(dump, 106)

  const rawNozzle = readF32LE(dump, 128 + 12)
  const nozzleDiameterMm = Number.isFinite(rawNozzle) && rawNozzle > 0 && rawNozzle < 2
    ? Number(rawNozzle.toFixed(2))
    : 0.4

  const trayUid = bytesToHex(dump.subarray(144, 160))
  const rawSpoolWidth = readU16LE(dump, 160 + 4) / 100
  const spoolWidthMm = rawSpoolWidth > 0 && rawSpoolWidth < 200 ? Number(rawSpoolWidth.toFixed(2)) : 0

  const productionDate = readAscii(dump, 192, 16)
  const shortDate = readAscii(dump, 208, 16)
  const filamentLengthM = readU16LE(dump, 224 + 4)

  const colors = [colorHex]
  const extraFmt = readU16LE(dump, 256)
  const extraColorCount = readU16LE(dump, 256 + 2)
  if (extraFmt === 2 && extraColorCount >= 2) {
    // Block 16 holds secondary color reversed (ABGR)
    const c2 = new Uint8Array([dump[263], dump[262], dump[261]])
    colors.push(`#${bytesToHex(c2)}`)
  }

  return {
    uid,
    atqa,
    sak,
    bccValid,
    aclValid: hasValidAclBytes(dump),
    keysMatchKdf,
    signaturePresent: hasRsaSignature(dump),
    variantId,
    materialId,
    filamentType,
    detailedType,
    colorHex,
    colorRgba,
    alpha,
    colors,
    weightGrams,
    diameterMm,
    dryingTempC,
    dryingTimeH,
    bedTempType,
    bedTempC,
    minHotendC,
    maxHotendC,
    nozzleDiameterMm,
    spoolWidthMm,
    productionDate,
    shortDate,
    filamentLengthM,
    trayUid,
  }
}

export async function parseAndVerifyBambuDump(dump: Uint8Array): Promise<ParsedBambuMeta> {
  if (dump.length !== DUMP_SIZE) {
    throw new Error(`Invalid MIFARE Classic 1K dump length: ${dump.length} (expected ${DUMP_SIZE})`)
  }
  const uid = dump.subarray(0, 4)
  let keysMatchKdf = false
  try {
    const derived = await deriveBambuKeys(uid)
    const actual = extractSectorKeys(dump)
    keysMatchKdf = true
    for (let s = 0; s < SECTOR_COUNT; s++) {
      if (!bytesEqual(derived.keysA[s], actual.keysA[s]) || !bytesEqual(derived.keysB[s], actual.keysB[s])) {
        keysMatchKdf = false
        break
      }
    }
  } catch {
    keysMatchKdf = false
  }
  return parseBambuDumpSync(dump, keysMatchKdf)
}

export function validateForWrite(meta: ParsedBambuMeta, dump: Uint8Array): string[] {
  const issues: string[] = []
  if (dump.length !== DUMP_SIZE) issues.push(`Dump is ${dump.length} bytes (must be 1024 bytes).`)
  if (!meta.bccValid) issues.push('Block 0 BCC checksum does not match UID bytes.')
  if (!meta.aclValid) issues.push('Sector trailers do not match standard Bambu access bits (87878769).')
  if (!meta.keysMatchKdf) issues.push('Sector A/B keys do not match HKDF-SHA256 derivation for this UID.')
  if (!meta.signaturePresent) issues.push('RSA-2048 signature blocks (40–62) appear empty.')
  return issues
}

export function formatProductionDate(raw: string): string {
  // Format in block 12 is YYYY_MM_DD_HH_mm
  const m = /^(\d{4})_(\d{2})_(\d{2})(?:_(\d{2})_(\d{2}))?$/.exec(raw)
  if (!m) return raw || 'Unknown'
  const [, y, mo, d, h, mi] = m
  return h && mi ? `${y}-${mo}-${d} ${h}:${mi}` : `${y}-${mo}-${d}`
}

export function formatUidSpaced(uid: string): string {
  const clean = uid.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  return clean.match(/.{1,2}/g)?.join(' ') ?? clean
}

export function exportToFlipperNfc(dump: Uint8Array): string {
  if (dump.length !== DUMP_SIZE) throw new Error('Expected 1024-byte dump')
  const uidSpaced = bytesToHex(dump.subarray(0, 4), ' ')
  const atqaSpaced = bytesToHex(new Uint8Array([dump[7], dump[6]]), ' ')
  const sakHex = bytesToHex(dump.subarray(5, 6))
  const lines = [
    'Filetype: Flipper NFC device',
    'Version: 4',
    '# Device type can be ISO14443-3A, ISO14443-3B, ISO14443-4A, ISO14443-4B, ISO15693-3, FeliCa, NTAG/Ultralight, Mifare Classic, Mifare Plus, Mifare DESFire, SLIX, ST25TB, EMV',
    'Device type: Mifare Classic',
    `UID: ${uidSpaced}`,
    `ATQA: ${atqaSpaced}`,
    `SAK: ${sakHex}`,
    'Mifare Classic type: 1K',
    'Data format version: 2',
  ]
  for (let b = 0; b < TOTAL_BLOCKS; b++) {
    lines.push(`Block ${b}: ${bytesToHex(dump.subarray(b * 16, b * 16 + 16), ' ')}`)
  }
  return lines.join('\n') + '\n'
}

export const CHAMELEON_ULTRA_GUI_TAG_MIFARE_1K = 1001

function generateUuidV4(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const h = bytesToHex(bytes).toLowerCase()
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

function normalizeColorHex(raw?: string): string {
  const clean = (raw ?? '').trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`
  return '#ff5722'
}

/**
 * Builds a clean filename with no extra dots before `.json`, because Chameleon
 * Ultra GUI derives imported card names via `basename(file.path).split('.')[0]`.
 */
export function buildCuguiCardFilename(name: string, uidHex: string): string {
  const safeName = name
    .replace(/\./g, ' ')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Bambu Filament'
  const safeUid = uidHex.replace(/[^0-9a-fA-F]/g, '').toUpperCase()
  return safeUid ? `${safeName} (${safeUid}).json` : `${safeName}.json`
}

/**
 * Exports a 1024-byte MIFARE Classic 1K dump as a native Chameleon Ultra GUI
 * `CardSave` JSON record so it imports immediately with name, color, UID, SAK,
 * and ATQA intact (no manual metadata dialog required).
 *
 * Byte-order note: Chameleon Ultra GUI's `scan14443aTag()` stores ATQA reversed
 * (`[dump[7], dump[6]]`, e.g. `[0, 4]`), and `setMf1AntiCollision()` reverses it
 * back to ISO14443-3A wire order (`[dump[6], dump[7]]`) when writing to hardware.
 */
export function exportToChameleonGuiJson(
  dump: Uint8Array,
  options: { name: string; colorHex?: string },
): string {
  if (dump.length !== DUMP_SIZE) throw new Error('Expected 1024-byte dump')
  const data: number[][] = []
  for (let b = 0; b < TOTAL_BLOCKS; b++) {
    data.push(Array.from(dump.subarray(b * BLOCK_SIZE, b * BLOCK_SIZE + BLOCK_SIZE)))
  }
  return JSON.stringify(
    {
      id: generateUuidV4(),
      uid: formatUidSpaced(bytesToHex(dump.subarray(0, 4))),
      sak: dump[5],
      atqa: [dump[7], dump[6]],
      ats: [],
      name: options.name.trim() || `Bambu ${bytesToHex(dump.subarray(0, 4))}`,
      tag: CHAMELEON_ULTRA_GUI_TAG_MIFARE_1K,
      color: normalizeColorHex(options.colorHex),
      data,
      extra: {},
    },
    null,
    2,
  )
}

export function exportToPm3Json(dump: Uint8Array): string {
  if (dump.length !== DUMP_SIZE) throw new Error('Expected 1024-byte dump')
  const blocks: Record<string, string> = {}
  for (let b = 0; b < TOTAL_BLOCKS; b++) {
    blocks[String(b)] = bytesToHex(dump.subarray(b * 16, b * 16 + 16))
  }
  const sectorKeys: Record<string, Record<string, unknown>> = {}
  for (let s = 0; s < SECTOR_COUNT; s++) {
    const t = dump.subarray(s * 64 + 48, s * 64 + 64)
    sectorKeys[String(s)] = {
      KeyA: bytesToHex(t.subarray(0, 6)),
      KeyB: bytesToHex(t.subarray(10, 16)),
      AccessConditions: bytesToHex(t.subarray(6, 10)),
    }
  }
  return JSON.stringify(
    {
      // Chameleon Ultra GUI detects Proxmark3 JSON specifically by this value.
      Created: 'proxmark3',
      FileType: 'mfc v2',
      Card: {
        UID: bytesToHex(dump.subarray(0, 4)),
        ATQA: bytesToHex(new Uint8Array([dump[7], dump[6]])),
        SAK: bytesToHex(dump.subarray(5, 6)),
      },
      blocks,
      SectorKeys: sectorKeys,
    },
    null,
    2,
  )
}

export function exportToKeyBin(dump: Uint8Array): Uint8Array {
  const { keysA, keysB } = extractSectorKeys(dump)
  const out = new Uint8Array(192)
  for (let s = 0; s < SECTOR_COUNT; s++) {
    out.set(keysA[s], s * 6)
    out.set(keysB[s], 96 + s * 6)
  }
  return out
}

export function parseImportedDumpFile(
  fileName: string,
  bytes: Uint8Array,
): { bytes: Uint8Array; format: 'bin' | 'json' | 'nfc' } {
  const ext = fileName.toLowerCase().split('.').pop() ?? ''
  if (ext === 'bin') {
    if (bytes.length !== DUMP_SIZE) {
      throw new Error(`Invalid .bin dump size: ${bytes.length} bytes (expected 1024).`)
    }
    return { bytes: new Uint8Array(bytes), format: 'bin' }
  }

  const text = new TextDecoder().decode(bytes)
  if (ext === 'json') {
    const json = JSON.parse(text) as { blocks?: Record<string, string>; data?: unknown }
    if (json.blocks && typeof json.blocks === 'object') {
      const out = new Uint8Array(DUMP_SIZE)
      for (let b = 0; b < TOTAL_BLOCKS; b++) {
        const hex = json.blocks[String(b)]
        if (!hex) throw new Error(`Missing block ${b} in JSON dump.`)
        const row = hexToBytes(hex.replaceAll('-', '0'))
        if (row.length !== 16) throw new Error(`Block ${b} has invalid byte length (${row.length}).`)
        out.set(row, b * 16)
      }
      return { bytes: out, format: 'json' }
    }
    // Chameleon Ultra GUI CardSave JSON format (`data`: 64 arrays of 16 byte ints)
    if (Array.isArray(json.data) && json.data.length === TOTAL_BLOCKS) {
      const out = new Uint8Array(DUMP_SIZE)
      for (let b = 0; b < TOTAL_BLOCKS; b++) {
        const row = json.data[b]
        if (!Array.isArray(row) || row.length !== BLOCK_SIZE) {
          throw new Error(`Block ${b} in Chameleon Ultra GUI JSON has invalid byte length.`)
        }
        for (let i = 0; i < BLOCK_SIZE; i++) {
          const val = Number(row[i])
          if (!Number.isInteger(val) || val < 0 || val > 255) {
            throw new Error(`Block ${b} byte ${i} in Chameleon Ultra GUI JSON is out of range.`)
          }
          out[b * BLOCK_SIZE + i] = val
        }
      }
      return { bytes: out, format: 'json' }
    }
    throw new Error('JSON file does not contain a Proxmark3 "blocks" map or Chameleon Ultra GUI "data" array.')
  }

  if (ext === 'nfc') {
    const out = new Uint8Array(DUMP_SIZE)
    let found = 0
    for (const line of text.split(/\r?\n/)) {
      const match = /^Block\s+(\d+):\s*([0-9A-Fa-f?\s-]+)$/.exec(line.trim())
      if (!match) continue
      const blockNo = Number(match[1])
      if (blockNo < 0 || blockNo >= TOTAL_BLOCKS) continue
      const hexClean = match[2].replace(/\s+/g, '').replace(/[?-]/g, '0')
      if (hexClean.length !== 32) continue
      out.set(hexToBytes(hexClean), blockNo * 16)
      found++
    }
    if (found < TOTAL_BLOCKS) {
      throw new Error(`Flipper .nfc file only contained ${found} / 64 MIFARE Classic 1K blocks.`)
    }
    return { bytes: out, format: 'nfc' }
  }

  throw new Error(`Unsupported file type ".${ext}". Please choose a .bin, .json, or .nfc dump file.`)
}

export function triggerFileDownload(data: Uint8Array | string, filename: string, mime = 'application/octet-stream'): void {
  const blobPart = typeof data === 'string' ? data : toArrayBuffer(data)
  const blob = new Blob([blobPart], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/**
 * On mobile/iOS Safari, opens the native Share Sheet when file sharing is
 * supported so users can save the file (e.g. Save to Files or AirDrop) before
 * importing it into Chameleon Ultra GUI. Falls back to a browser download.
 */
export async function shareOrDownloadFile(
  data: Uint8Array | string,
  filename: string,
  mime = 'application/octet-stream',
  preferShare = false,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  if (preferShare && typeof File !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const blobPart = typeof data === 'string' ? data : toArrayBuffer(data)
    const file = new File([blobPart], filename, { type: mime })
    if (!navigator.canShare || navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: filename })
        return 'shared'
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return 'cancelled'
        // Fall through to standard download if share fails for another reason.
      }
    }
  }
  triggerFileDownload(data, filename, mime)
  return 'downloaded'
}
