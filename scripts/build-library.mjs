#!/usr/bin/env node
/**
 * Builds the compact, validated Bambu Lab Filament RFID Library from
 * https://github.com/queengooborg/Bambu-Lab-RFID-Library
 *
 * Outputs into public/library/:
 *  - catalog.json     Compact searchable metadata for every unique filament + variant
 *  - dumps.bin        Primary 1024-byte MIFARE Classic 1K dump per unique variant (indexed by primaryOffset)
 *  - dumps-extra.bin  Up to MAX_UIDS_PER_VARIANT - 1 extra verified dumps per variant (lazy-loaded)
 *
 * Usage:
 *   node scripts/build-library.mjs [/path/to/Bambu-Lab-RFID-Library]
 *   (or BAMBU_LIBRARY_PATH=/path/to/repo npm run sync-library)
 */

import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const OUT_DIR = path.join(ROOT, 'public', 'library')
const REPO_URL = 'https://github.com/queengooborg/Bambu-Lab-RFID-Library.git'
const MAX_UIDS_PER_VARIANT = 4
const DUMP_SIZE = 1024
const EXPECTED_ACL = '87878769'
const BAMBU_SALT = Buffer.from('9a759cf2c4f7caff222cb9769b41bc96', 'hex')

function deriveKeyA(uid) {
  return Buffer.from(crypto.hkdfSync('sha256', uid, BAMBU_SALT, Buffer.from('RFID-A\0'), 96))
}

function deriveKeyB(uid) {
  return Buffer.from(crypto.hkdfSync('sha256', uid, BAMBU_SALT, Buffer.from('RFID-B\0'), 96))
}

function readAscii(buf, off, len) {
  return buf.subarray(off, off + len).toString('ascii').replace(/\0+$/g, '').replace(/[^\x20-\x7E]/g, '').trim()
}

function rgbaToHexCss(buf) {
  return `#${buf.subarray(0, 3).toString('hex').toUpperCase()}`
}

function rgbaHex(buf) {
  return buf.subarray(0, 4).toString('hex').toUpperCase()
}

function walkDumps(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkDumps(full, out)
    } else if (entry.name.endsWith('-dump.bin')) {
      out.push(full)
    }
  }
  return out
}

function validateDump(buf) {
  if (buf.length !== DUMP_SIZE) return 'invalid_length'
  const bcc = buf[0] ^ buf[1] ^ buf[2] ^ buf[3]
  if (bcc !== buf[4]) return 'invalid_bcc'

  const uid = buf.subarray(0, 4)
  const expectedA = deriveKeyA(uid)
  const expectedB = deriveKeyB(uid)

  for (let s = 0; s < 16; s++) {
    const trailer = buf.subarray(s * 64 + 48, s * 64 + 64)
    const acl = trailer.subarray(6, 10).toString('hex')
    if (acl !== EXPECTED_ACL) return 'invalid_acl'
    const keyA = trailer.subarray(0, 6)
    const keyB = trailer.subarray(10, 16)
    if (keyA.every((b) => b === 0) || keyB.every((b) => b === 0)) return 'zero_key'
    if (!keyA.equals(expectedA.subarray(s * 6, s * 6 + 6))) return 'kdf_a_mismatch'
    if (!keyB.equals(expectedB.subarray(s * 6, s * 6 + 6))) return 'kdf_b_mismatch'
  }

  // Ensure RSA-2048 signature blocks (40..62, skipping sector trailers) are populated
  let nonZeroSigBytes = 0
  for (let b = 40; b < 64; b++) {
    if (b % 4 === 3) continue
    for (let i = 0; i < 16; i++) {
      if (buf[b * 16 + i] !== 0) nonZeroSigBytes++
    }
  }
  if (nonZeroSigBytes < 100) return 'missing_signature'
  return null
}

function parseDumpMeta(buf) {
  const uidHex = buf.subarray(0, 4).toString('hex').toUpperCase()
  const atqaHex = Buffer.from([buf[7], buf[6]]).toString('hex').toUpperCase()
  const sakHex = buf.subarray(5, 6).toString('hex').toUpperCase()

  const variantId = readAscii(buf, 16, 8)
  const materialId = readAscii(buf, 24, 8)
  const filamentType = readAscii(buf, 32, 16)
  const detailedType = readAscii(buf, 64, 16)

  const colorRgba = rgbaHex(buf.subarray(80, 84))
  const colorHex = rgbaToHexCss(buf.subarray(80, 84))
  const alpha = buf[83]
  const weightGrams = buf.readUInt16LE(84)
  const diameterMm = Number(buf.readFloatLE(88).toFixed(2))

  const dryingTempC = buf.readUInt16LE(96)
  const dryingTimeH = buf.readUInt16LE(98)
  const bedTempType = buf.readUInt16LE(100)
  const bedTempC = buf.readUInt16LE(102)
  const maxHotendC = buf.readUInt16LE(104)
  const minHotendC = buf.readUInt16LE(106)

  const nozzleDiameterMm = Number(buf.readFloatLE(128 + 12).toFixed(2))
  const spoolWidthMm = Number((buf.readUInt16LE(160 + 4) / 100).toFixed(2))
  const productionDate = readAscii(buf, 192, 16)
  const shortDate = readAscii(buf, 208, 16)
  const filamentLengthM = buf.readUInt16LE(224 + 4)

  const colors = [colorHex]
  const colorsRgba = [colorRgba]
  const extraFmt = buf.readUInt16LE(256)
  const extraColorCount = buf.readUInt16LE(256 + 2)
  if (extraFmt === 2 && extraColorCount >= 2) {
    // Block 16 stores second color in reverse ABGR order
    const c2Raw = buf.subarray(256 + 4, 256 + 8)
    const c2Rgba = Buffer.from([c2Raw[3], c2Raw[2], c2Raw[1], c2Raw[0]])
    colors.push(rgbaToHexCss(c2Rgba))
    colorsRgba.push(rgbaHex(c2Rgba))
  }

  return {
    uid: uidHex,
    atqa: atqaHex,
    sak: sakHex,
    variantId,
    materialId,
    filamentType,
    detailedType,
    colorRgba,
    colorHex,
    alpha,
    colors,
    colorsRgba,
    weightGrams,
    diameterMm: Number.isFinite(diameterMm) && diameterMm > 0 && diameterMm < 10 ? diameterMm : 1.75,
    dryingTempC,
    dryingTimeH,
    bedTempType,
    bedTempC,
    maxHotendC,
    minHotendC,
    nozzleDiameterMm: Number.isFinite(nozzleDiameterMm) && nozzleDiameterMm > 0 && nozzleDiameterMm < 2 ? nozzleDiameterMm : 0.4,
    spoolWidthMm: Number.isFinite(spoolWidthMm) && spoolWidthMm > 0 && spoolWidthMm < 200 ? spoolWidthMm : 0,
    productionDate,
    shortDate,
    filamentLengthM,
  }
}

function resolveLibraryDir() {
  const positionalArg = process.argv.slice(2).find((a) => !a.startsWith('-'))
  const arg = positionalArg || process.env.BAMBU_LIBRARY_PATH
  if (arg && fs.existsSync(arg)) return { dir: path.resolve(arg), cleanup: false }

  const tmp = path.join(ROOT, '.cache-bambu-rfid-library')
  if (fs.existsSync(tmp)) {
    console.log(`Updating cached library clone at ${tmp}...`)
    execSync('git fetch --depth 1 origin main && git reset --hard FETCH_HEAD', { cwd: tmp, stdio: 'inherit' })
  } else {
    console.log(`Cloning ${REPO_URL} into ${tmp}...`)
    execSync(`git clone --depth 1 ${REPO_URL} "${tmp}"`, { stdio: 'inherit' })
  }
  return { dir: tmp, cleanup: false }
}

function getCommitMeta(dir) {
  try {
    const sha = execSync('git rev-parse --short=8 HEAD', { cwd: dir, encoding: 'utf8' }).trim()
    const full = execSync('git rev-parse HEAD', { cwd: dir, encoding: 'utf8' }).trim()
    const date = execSync('git show -s --format=%cI HEAD', { cwd: dir, encoding: 'utf8' }).trim()
    return { sha, full, date }
  } catch {
    return { sha: 'unknown', full: 'unknown', date: '' }
  }
}

function checkUpstream() {
  const catalogPath = path.join(OUT_DIR, 'catalog.json')
  let localCommit = 'none'
  let localDate = ''
  if (fs.existsSync(catalogPath)) {
    const existing = JSON.parse(fs.readFileSync(catalogPath, 'utf8'))
    localCommit = existing.sourceCommit || 'none'
    localDate = existing.sourceCommitDate || ''
  }
  const remoteOut = execSync(`git ls-remote ${REPO_URL} HEAD`, { encoding: 'utf8' }).trim()
  const remoteFull = remoteOut.split(/\s+/)[0] || ''
  const remoteShort = remoteFull.slice(0, 8)
  const upToDate = Boolean(remoteFull && localCommit !== 'none' && remoteFull.startsWith(localCommit))
  console.log(`Upstream: queengooborg/Bambu-Lab-RFID-Library`)
  console.log(`  Local commit:   ${localCommit}${localDate ? ` (${localDate})` : ''}`)
  console.log(`  Remote HEAD:    ${remoteShort} (${remoteFull})`)
  console.log(`  Status:         ${upToDate ? 'UP TO DATE' : 'UPDATE AVAILABLE'}`)
  if (!upToDate && process.argv.includes('--strict')) {
    process.exit(1)
  }
}

function slugify(str) {
  return str
    .toLowerCase()
    .replaceAll('+', '-plus')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function main() {
  if (process.argv.includes('--check')) {
    checkUpstream()
    return
  }
  const { dir: libDir } = resolveLibraryDir()
  const commitMeta = getCommitMeta(libDir)
  const sourceCommit = commitMeta.sha
  const files = walkDumps(libDir).sort()

  const rejected = {}
  const filamentGroups = new Map()
  let totalValid = 0

  for (const filePath of files) {
    const rel = path.relative(libDir, filePath).split(path.sep).join('/')
    const parts = rel.split('/')
    if (parts.length < 4) continue

    const category = parts[0]
    const subtype = parts[1]
    const colorName = parts[2]
    const buf = fs.readFileSync(filePath)

    const reason = validateDump(buf)
    if (reason) {
      rejected[reason] = (rejected[reason] || 0) + 1
      continue
    }

    const meta = parseDumpMeta(buf)
    totalValid++

    const filKey = `${category}::${subtype}::${colorName}`
    if (!filamentGroups.has(filKey)) {
      filamentGroups.set(filKey, {
        id: slugify(`${category}-${subtype}-${colorName}`),
        category,
        subtype,
        colorName,
        variants: new Map(),
      })
    }

    const filGroup = filamentGroups.get(filKey)
    const varKey = [
      meta.variantId,
      meta.materialId,
      meta.weightGrams,
      meta.diameterMm,
      meta.colorsRgba.join(','),
    ].join('|')

    if (!filGroup.variants.has(varKey)) {
      filGroup.variants.set(varKey, {
        meta,
        dumps: [],
        seenUids: new Set(),
      })
    }

    const vGroup = filGroup.variants.get(varKey)
    if (!vGroup.seenUids.has(meta.uid)) {
      vGroup.seenUids.add(meta.uid)
      vGroup.dumps.push({
        uid: meta.uid,
        productionDate: meta.productionDate,
        sourcePath: rel,
        buf,
      })
    }
  }

  // Build sorted catalog + packed binary files
  const primaryChunks = []
  const extraChunks = []
  let primaryIdx = 0
  let extraIdx = 0
  const filaments = []

  const sortedFilaments = [...filamentGroups.values()].sort((a, b) => {
    return a.category.localeCompare(b.category) ||
      a.subtype.localeCompare(b.subtype) ||
      a.colorName.localeCompare(b.colorName)
  })

  for (const fg of sortedFilaments) {
    const variants = []
    const sortedVariants = [...fg.variants.values()].sort((a, b) => {
      // Prefer 1000g first, then most scanned UIDs, then variantId
      const wa = a.meta.weightGrams === 1000 ? 0 : 1
      const wb = b.meta.weightGrams === 1000 ? 0 : 1
      return wa - wb || b.dumps.length - a.dumps.length || a.meta.variantId.localeCompare(b.meta.variantId)
    })

    for (const vg of sortedVariants) {
      // Prefer newest production dates first
      vg.dumps.sort((a, b) => b.productionDate.localeCompare(a.productionDate) || a.uid.localeCompare(b.uid))
      const selected = vg.dumps.slice(0, MAX_UIDS_PER_VARIANT)
      const [primary, ...extras] = selected

      const uids = [
        {
          uid: primary.uid,
          productionDate: primary.productionDate,
          sourcePath: primary.sourcePath,
          store: 'primary',
          index: primaryIdx,
        },
      ]
      primaryChunks.push(primary.buf)
      primaryIdx++

      for (const ex of extras) {
        uids.push({
          uid: ex.uid,
          productionDate: ex.productionDate,
          sourcePath: ex.sourcePath,
          store: 'extra',
          index: extraIdx,
        })
        extraChunks.push(ex.buf)
        extraIdx++
      }

      const m = vg.meta
      variants.push({
        variantId: m.variantId,
        materialId: m.materialId,
        filamentType: m.filamentType,
        detailedType: m.detailedType,
        colorHex: m.colorHex,
        colorRgba: m.colorRgba,
        alpha: m.alpha,
        colors: m.colors,
        weightGrams: m.weightGrams,
        diameterMm: m.diameterMm,
        dryingTempC: m.dryingTempC,
        dryingTimeH: m.dryingTimeH,
        bedTempType: m.bedTempType,
        bedTempC: m.bedTempC,
        minHotendC: m.minHotendC,
        maxHotendC: m.maxHotendC,
        nozzleDiameterMm: m.nozzleDiameterMm,
        spoolWidthMm: m.spoolWidthMm,
        filamentLengthM: m.filamentLengthM,
        totalSourceScans: vg.dumps.length,
        uids,
      })
    }

    filaments.push({
      id: fg.id,
      category: fg.category,
      subtype: fg.subtype,
      colorName: fg.colorName,
      variants,
    })
  }

  fs.mkdirSync(OUT_DIR, { recursive: true })
  const primaryBuf = Buffer.concat(primaryChunks)
  const extraBuf = Buffer.concat(extraChunks)
  fs.writeFileSync(path.join(OUT_DIR, 'dumps.bin'), primaryBuf)
  fs.writeFileSync(path.join(OUT_DIR, 'dumps-extra.bin'), extraBuf)

  const catalog = {
    schemaVersion: 1,
    sourceRepo: 'queengooborg/Bambu-Lab-RFID-Library',
    sourceCommit,
    ...(commitMeta.date ? { sourceCommitDate: commitMeta.date } : {}),
    generatedAt: new Date().toISOString(),
    stats: {
      totalSourceFiles: files.length,
      totalValidDumps: totalValid,
      rejected,
      filamentCount: filaments.length,
      variantCount: primaryIdx,
      bundledUidCount: primaryIdx + extraIdx,
      primaryBytes: primaryBuf.length,
      extraBytes: extraBuf.length,
    },
    categories: [...new Set(filaments.map((f) => f.category))],
    filaments,
  }

  const catalogJson = JSON.stringify(catalog)
  fs.writeFileSync(path.join(OUT_DIR, 'catalog.json'), catalogJson)

  console.log('Built Bambu RFID Library:')
  console.log(`  Source commit:     ${sourceCommit}`)
  console.log(`  Valid dumps:       ${totalValid} / ${files.length} (rejected: ${JSON.stringify(rejected)})`)
  console.log(`  Unique filaments:  ${filaments.length}`)
  console.log(`  Unique variants:   ${primaryIdx}`)
  console.log(`  Bundled UIDs:      ${primaryIdx + extraIdx} (primary=${primaryIdx}, extra=${extraIdx})`)
  console.log(`  catalog.json:      ${(catalogJson.length / 1024).toFixed(1)} KB`)
  console.log(`  dumps.bin:         ${(primaryBuf.length / 1024).toFixed(1)} KB`)
  console.log(`  dumps-extra.bin:   ${(extraBuf.length / 1024).toFixed(1)} KB`)
}

main()
