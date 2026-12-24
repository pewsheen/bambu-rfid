import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { LibraryCatalog } from '../../types'
import { DUMP_SIZE, computeBcc, hasRsaSignature, hasValidAclBytes } from '../bambuRfid'

describe('generated Bambu RFID library', () => {
  const catalogPath = path.resolve(process.cwd(), 'public/library/catalog.json')
  const primaryPath = path.resolve(process.cwd(), 'public/library/dumps.bin')
  const extraPath = path.resolve(process.cwd(), 'public/library/dumps-extra.bin')

  it('has consistent catalog metadata and binary dump pack sizes', () => {
    const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as LibraryCatalog
    const primary = new Uint8Array(fs.readFileSync(primaryPath))
    const extra = new Uint8Array(fs.readFileSync(extraPath))

    expect(catalog.filaments.length).toBe(catalog.stats.filamentCount)
    expect(catalog.filaments.length).toBeGreaterThan(200)
    expect(primary.length).toBe(catalog.stats.variantCount * DUMP_SIZE)
    expect(extra.length).toBe(catalog.stats.extraBytes)
    expect(extra.length % DUMP_SIZE).toBe(0)

    const seenPrimary = new Set<number>()
    const seenExtra = new Set<number>()
    const seenIds = new Set<string>()

    for (const fil of catalog.filaments) {
      expect(seenIds.has(fil.id)).toBe(false)
      seenIds.add(fil.id)
      expect(fil.variants.length).toBeGreaterThan(0)
      for (const variant of fil.variants) {
        expect(variant.uids.length).toBeGreaterThan(0)
        for (const u of variant.uids) {
          const buf = u.store === 'primary' ? primary : extra
          const offset = u.index * DUMP_SIZE
          expect(offset + DUMP_SIZE).toBeLessThanOrEqual(buf.length)
          if (u.store === 'primary') {
            expect(seenPrimary.has(u.index)).toBe(false)
            seenPrimary.add(u.index)
          } else {
            expect(seenExtra.has(u.index)).toBe(false)
            seenExtra.add(u.index)
          }
          const dump = buf.subarray(offset, offset + DUMP_SIZE)
          expect(computeBcc(dump.subarray(0, 4))).toBe(dump[4])
          expect(hasValidAclBytes(dump)).toBe(true)
          expect(hasRsaSignature(dump)).toBe(true)
        }
      }
    }
  })
})
