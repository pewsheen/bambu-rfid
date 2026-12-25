import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  CHAMELEON_ULTRA_GUI_TAG_MIFARE_1K,
  DUMP_SIZE,
  buildCuguiCardFilename,
  bytesToHex,
  computeBcc,
  deriveBambuKeys,
  exportToChameleonGuiJson,
  exportToFlipperNfc,
  exportToKeyBin,
  exportToPm3Json,
  formatProductionDate,
  formatUidSpaced,
  parseAndVerifyBambuDump,
  parseImportedDumpFile,
  validateForWrite,
} from '../bambuRfid'

const primaryDumpsPath = path.resolve(process.cwd(), 'public/library/dumps.bin')
const catalogPath = path.resolve(process.cwd(), 'public/library/catalog.json')

describe('bambuRfid crypto & parser', () => {
  it('computes BCC XOR checksum correctly', () => {
    expect(computeBcc(new Uint8Array([0x0a, 0x8b, 0xd1, 0xf2]))).toBe(0xa2)
  })

  it('formats Bambu production timestamps', () => {
    expect(formatProductionDate('2024_11_05_15_07')).toBe('2024-11-05 15:07')
    expect(formatProductionDate('2024_11_05')).toBe('2024-11-05')
  })

  it('derives exact HKDF-SHA256 Sector A and B keys matching real Bambu dumps', async () => {
    const dumps = fs.readFileSync(primaryDumpsPath)
    const sample = new Uint8Array(dumps.subarray(0, DUMP_SIZE))
    const uid = sample.subarray(0, 4)

    const { keysA, keysB } = await deriveBambuKeys(uid)
    expect(keysA).toHaveLength(16)
    expect(keysB).toHaveLength(16)

    for (let s = 0; s < 16; s++) {
      const trailer = sample.subarray(s * 64 + 48, s * 64 + 64)
      expect(bytesToHex(keysA[s])).toBe(bytesToHex(trailer.subarray(0, 6)))
      expect(bytesToHex(keysB[s])).toBe(bytesToHex(trailer.subarray(10, 16)))
    }

    const meta = await parseAndVerifyBambuDump(sample)
    expect(meta.bccValid).toBe(true)
    expect(meta.aclValid).toBe(true)
    expect(meta.keysMatchKdf).toBe(true)
    expect(meta.signaturePresent).toBe(true)
    expect(validateForWrite(meta, sample)).toEqual([])
  })

  it('round-trips dumps through Flipper .nfc, Proxmark3 .json, Chameleon Ultra GUI .json, and raw .bin', () => {
    const dumps = fs.readFileSync(primaryDumpsPath)
    const sample = new Uint8Array(dumps.subarray(0, DUMP_SIZE))

    const nfcText = exportToFlipperNfc(sample)
    const fromNfc = parseImportedDumpFile('test.nfc', new TextEncoder().encode(nfcText))
    expect(fromNfc.format).toBe('nfc')
    expect(bytesToHex(fromNfc.bytes)).toBe(bytesToHex(sample))

    const jsonText = exportToPm3Json(sample)
    expect(JSON.parse(jsonText).Created).toBe('proxmark3')
    const fromJson = parseImportedDumpFile('test.json', new TextEncoder().encode(jsonText))
    expect(fromJson.format).toBe('json')
    expect(bytesToHex(fromJson.bytes)).toBe(bytesToHex(sample))

    const cuguiText = exportToChameleonGuiJson(sample, {
      name: 'PLA Basic - Bambu Green',
      colorHex: '#00AE42',
    })
    const cugui = JSON.parse(cuguiText)
    expect(cugui.tag).toBe(CHAMELEON_ULTRA_GUI_TAG_MIFARE_1K)
    expect(cugui.uid).toBe(formatUidSpaced(bytesToHex(sample.subarray(0, 4))))
    expect(cugui.sak).toBe(sample[5])
    expect(cugui.atqa).toEqual([sample[7], sample[6]])
    expect(cugui.ats).toEqual([])
    expect(cugui.color).toBe('#00ae42')
    expect(cugui.data).toHaveLength(64)
    expect(cugui.data[0]).toHaveLength(16)
    expect(cugui.extra).toEqual({})
    expect(cugui.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)

    const fromCugui = parseImportedDumpFile('PLA Basic.json', new TextEncoder().encode(cuguiText))
    expect(fromCugui.format).toBe('json')
    expect(bytesToHex(fromCugui.bytes)).toBe(bytesToHex(sample))

    const fromBin = parseImportedDumpFile('test.bin', sample)
    expect(fromBin.format).toBe('bin')
    expect(bytesToHex(fromBin.bytes)).toBe(bytesToHex(sample))

    const keyBin = exportToKeyBin(sample)
    expect(keyBin.length).toBe(192)
    expect(bytesToHex(keyBin.subarray(0, 6))).toBe(bytesToHex(sample.subarray(48, 54)))
    expect(bytesToHex(keyBin.subarray(96, 102))).toBe(bytesToHex(sample.subarray(58, 64)))
  })

  it('sanitizes Chameleon Ultra GUI filenames without extra dots before .json', () => {
    expect(buildCuguiCardFilename('PLA Matte 1.75 / Ivory: White', '0a8bd1f2')).toBe(
      'PLA Matte 1 75 Ivory White (0A8BD1F2).json',
    )
    expect(buildCuguiCardFilename('...', '')).toBe('Bambu Filament.json')
  })

  it('flags corrupted BCC and zeroed signature during validation', async () => {
    const dumps = fs.readFileSync(primaryDumpsPath)
    const bad = new Uint8Array(dumps.subarray(0, DUMP_SIZE))
    bad[4] ^= 0xff
    bad.fill(0, 40 * 16, 62 * 16)
    const meta = await parseAndVerifyBambuDump(bad)
    const issues = validateForWrite(meta, bad)
    expect(meta.bccValid).toBe(false)
    expect(meta.signaturePresent).toBe(false)
    expect(issues.length).toBeGreaterThanOrEqual(2)
  })

  it('decodes dual-color filaments cleanly', async () => {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
    const dumps = fs.readFileSync(primaryDumpsPath)
    const dual = catalog.filaments
      .flatMap((f: { variants: Array<{ colors: string[]; uids: Array<{ index: number }> }> }) => f.variants)
      .find((v: { colors: string[] }) => v.colors.length >= 2)
    expect(dual).toBeDefined()
    const start = dual.uids[0].index * DUMP_SIZE
    const meta = await parseAndVerifyBambuDump(new Uint8Array(dumps.subarray(start, start + DUMP_SIZE)))
    expect(meta.colors).toHaveLength(2)
    expect(meta.colors[0]).toBe(dual.colors[0])
    expect(meta.colors[1]).toBe(dual.colors[1])
  })
})
