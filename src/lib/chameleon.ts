import {
  Buffer as CuBuffer,
  ChameleonUltra,
  DeviceMode,
  DeviceModel,
  FreqType,
  Mf1KeyType,
  Slot,
  TagType,
} from 'chameleon-ultra.js'
import WebbleAdapter from 'chameleon-ultra.js/plugin/WebbleAdapter'
import WebserialAdapter from 'chameleon-ultra.js/plugin/WebserialAdapter'
import type { DeviceInfo, LogLevel, TagInspection, TransportType } from '../types'
import {
  BLOCK_SIZE,
  DUMP_SIZE,
  SECTOR_COUNT,
  TOTAL_BLOCKS,
  bytesEqual,
  bytesToHex,
  deriveBambuKeys,
  extractSectorKeys,
  hexToBytes,
  parseAndVerifyBambuDump,
  validateForWrite,
} from './bambuRfid'

export type LogFn = (level: LogLevel, message: string) => void
export type ProgressFn = (current: number, total: number, label: string) => void

const WELL_KNOWN_KEYS = [
  hexToBytes('FFFFFFFFFFFF'),
  hexToBytes('A0A1A2A3A4A5'),
  hexToBytes('D3F7D3F7D3F7'),
  hexToBytes('000000000000'),
]

function toCuBuf(bytes: Uint8Array): CuBuffer {
  return CuBuffer.from(bytes)
}

function dedupeKeys(keys: Uint8Array[]): CuBuffer[] {
  const seen = new Set<string>()
  const out: CuBuffer[] = []
  for (const k of keys) {
    if (k.length !== 6) continue
    const h = bytesToHex(k)
    if (seen.has(h)) continue
    seen.add(h)
    out.push(toCuBuf(k))
  }
  return out
}

export class ChameleonService {
  private ultra: ChameleonUltra | null = null
  private transport: TransportType | null = null
  private onUnexpectedDisconnect: ((reason: string) => void) | null = null

  setDisconnectHandler(handler: ((reason: string) => void) | null): void {
    this.onUnexpectedDisconnect = handler
  }

  isConnected(): boolean {
    return Boolean(this.ultra?.isConnected())
  }

  getTransport(): TransportType | null {
    return this.transport
  }

  async connect(transport: TransportType, onLog?: LogFn): Promise<DeviceInfo> {
    if (this.ultra) {
      await this.disconnect().catch(() => {})
    }

    const ultra = new ChameleonUltra()
    const adapter = transport === 'serial' ? new WebserialAdapter() : new WebbleAdapter()
    await ultra.use(adapter)

    ultra.emitter.on('disconnect', () => {
      if (this.ultra === ultra) {
        this.ultra = null
        this.transport = null
        this.onUnexpectedDisconnect?.('Chameleon Ultra disconnected.')
      }
    })

    onLog?.('info', transport === 'serial' ? 'Requesting USB Serial port…' : 'Scanning for Chameleon Ultra via Bluetooth LE…')
    await ultra.connect()

    this.ultra = ultra
    this.transport = transport
    const info = await this.refreshDeviceInfo()
    onLog?.('success', `Connected to ${info.deviceType} (fw ${info.version}) via ${transport === 'serial' ? 'USB Serial' : 'Bluetooth LE'}.`)
    return info
  }

  async disconnect(): Promise<void> {
    const ultra = this.ultra
    this.ultra = null
    this.transport = null
    if (ultra) {
      await ultra.disconnect().catch(() => {})
    }
  }

  private requireUltra(): ChameleonUltra {
    if (!this.ultra || !this.ultra.isConnected()) {
      throw new Error('Chameleon Ultra is not connected.')
    }
    return this.ultra
  }

  async refreshDeviceInfo(): Promise<DeviceInfo> {
    const ultra = this.requireUltra()
    const transport = this.transport ?? 'ble'

    const [version, model, mode, activeSlot, battery] = await Promise.all([
      ultra.cmdGetAppVersion().catch(() => 'unknown'),
      ultra.cmdGetDeviceModel().catch(() => DeviceModel.ULTRA),
      ultra.cmdGetDeviceMode().catch(() => DeviceMode.TAG),
      ultra.cmdSlotGetActive().catch(() => null),
      ultra.cmdGetBatteryInfo().catch(() => null),
    ])

    const deviceType =
      model === DeviceModel.ULTRA
        ? 'Chameleon Ultra'
        : model === DeviceModel.LITE
          ? 'Chameleon Lite'
          : `Chameleon (${String(model)})`

    return {
      transport,
      version: String(version),
      deviceType,
      batteryPercent: battery ? battery.level : null,
      batteryVoltageMv: battery ? battery.voltage : null,
      mode: mode === DeviceMode.READER ? 'reader' : 'emulator',
      activeSlot: activeSlot !== null ? Number(activeSlot) : null,
    }
  }

  private async probeGen1aWakeup(ultra: ChameleonUltra): Promise<boolean> {
    try {
      await ultra.mf1Halt().catch(() => {})
      const r1 = await ultra.cmdHf14aRaw({
        activateRfField: true,
        keepRfField: true,
        dataBitLength: 7,
        data: toCuBuf(new Uint8Array([0x40])),
        timeout: 400,
      })
      if (r1.length < 1 || r1[0] !== 0x0a) return false
      const r2 = await ultra.cmdHf14aRaw({
        keepRfField: true,
        data: toCuBuf(new Uint8Array([0x43])),
        timeout: 400,
      })
      return r2.length >= 1 && r2[0] === 0x0a
    } catch {
      return false
    } finally {
      await ultra.mf1Halt().catch(() => {})
    }
  }

  async detectTag(onLog?: LogFn, readFullIfBambu = false): Promise<TagInspection> {
    const ultra = this.requireUltra()
    await ultra.cmdChangeDeviceMode(DeviceMode.READER)
    onLog?.('info', 'Scanning HF ISO14443-A field for tag…')

    const tags = await ultra.cmdHf14aScan()
    if (!tags || tags.length === 0) {
      throw new Error('No RFID tag detected. Place the tag flat on the Chameleon Ultra LED side.')
    }

    const tag = tags[0]
    const uidBytes = new Uint8Array(tag.uid)
    const uid = bytesToHex(uidBytes)
    const atqa = bytesToHex(new Uint8Array(tag.atqa).reverse())
    const sak = bytesToHex(new Uint8Array(tag.sak))

    onLog?.('info', `Found tag UID ${uid} (ATQA ${atqa}, SAK ${sak}). Checking tag capabilities…`)

    const gen1aUnlocked = await this.probeGen1aWakeup(ultra)
    if (gen1aUnlocked) {
      onLog?.('success', 'Tag responds to Gen1a/UFUID magic backdoor (0x40/0x43).')
    }

    // Test default factory key (FF..FF) on block 0
    let defaultKeySector0 = false
    try {
      defaultKeySector0 = await ultra.cmdMf1CheckBlockKey({
        block: 0,
        keyType: Mf1KeyType.KEY_A,
        key: toCuBuf(WELL_KNOWN_KEYS[0]),
      })
    } catch {
      defaultKeySector0 = false
    }

    // If 4-byte UID, test Bambu HKDF-SHA256 derived Sector 0 Key A
    let bambuKeySector0 = false
    let derived: { keysA: Uint8Array[]; keysB: Uint8Array[] } | null = null
    if (uidBytes.length === 4) {
      try {
        derived = await deriveBambuKeys(uidBytes)
        bambuKeySector0 = await ultra.cmdMf1CheckBlockKey({
          block: 0,
          keyType: Mf1KeyType.KEY_A,
          key: toCuBuf(derived.keysA[0]),
        })
      } catch {
        bambuKeySector0 = false
      }
    }

    if (bambuKeySector0 && derived) {
      onLog?.('success', 'Authenticated Sector 0 with derived Bambu Lab HKDF key!')
      let rawDump: Uint8Array | undefined
      let readBlocks = 0
      try {
        const blocksToRead = readFullIfBambu ? TOTAL_BLOCKS : 20
        const buf = new Uint8Array(DUMP_SIZE)
        for (let b = 0; b < blocksToRead; b++) {
          const s = Math.trunc(b / 4)
          try {
            const blk = await ultra.cmdMf1ReadBlock({
              block: b,
              keyType: Mf1KeyType.KEY_A,
              key: toCuBuf(derived.keysA[s]),
            })
            buf.set(blk, b * 16)
            readBlocks++
          } catch {
            // Leave unreadable block zeroed
          }
          if (b % 4 === 3) {
            buf.set(derived.keysA[s], b * 16)
            buf.set(derived.keysB[s], b * 16 + 10)
          }
        }
        rawDump = readFullIfBambu ? buf : undefined
        const bambuMeta = await parseAndVerifyBambuDump(buf)
        return {
          uid,
          atqa,
          sak,
          gen1aUnlocked,
          defaultKeySector0,
          bambuKeySector0,
          kind: 'bambu-tag',
          summary: `${bambuMeta.detailedType || bambuMeta.filamentType || 'Bambu Filament'} (${bambuMeta.variantId || uid})`,
          bambuMeta,
          rawDump,
          readBlocks,
        }
      } catch (err) {
        onLog?.('warn', `Detected Bambu key but failed reading blocks: ${err instanceof Error ? err.message : String(err)}`)
      }
    }

    if (gen1aUnlocked) {
      return {
        uid,
        atqa,
        sak,
        gen1aUnlocked,
        defaultKeySector0,
        bambuKeySector0,
        kind: 'gen1a-ufuid',
        summary: 'Unlocked Gen1a / UFUID magic tag (ready for backdoor write + optional seal).',
      }
    }

    if (defaultKeySector0) {
      return {
        uid,
        atqa,
        sak,
        gen1aUnlocked,
        defaultKeySector0,
        bambuKeySector0,
        kind: 'default-key-blank',
        summary: 'Default key tag (likely blank FUID or Gen2/CUID magic tag). Ready to write.',
      }
    }

    return {
      uid,
      atqa,
      sak,
      gen1aUnlocked,
      defaultKeySector0,
      bambuKeySector0,
      kind: 'locked-other',
      summary: 'Tag uses non-default, non-Bambu keys (or is locked/incompatible).',
    }
  }

  private async findSectorWriteKey(
    ultra: ChameleonUltra,
    sector: number,
    candidates: CuBuffer[],
  ): Promise<{ keyType: Mf1KeyType; key: CuBuffer }> {
    const block = sector * 4
    // Prefer Key B first because Bambu ACL 87878769 only allows writes with Key B!
    for (const key of candidates) {
      try {
        const ok = await ultra.cmdMf1CheckBlockKey({ block, keyType: Mf1KeyType.KEY_B, key })
        if (ok) return { keyType: Mf1KeyType.KEY_B, key }
      } catch (err) {
        if (!ultra.isConnected()) throw err
      }
    }
    for (const key of candidates) {
      try {
        const ok = await ultra.cmdMf1CheckBlockKey({ block, keyType: Mf1KeyType.KEY_A, key })
        if (ok) return { keyType: Mf1KeyType.KEY_A, key }
      } catch (err) {
        if (!ultra.isConnected()) throw err
      }
    }
    throw new Error(`No valid key found for Sector ${sector}.`)
  }

  /**
   * Writes a verified 1024-byte Bambu dump to an FUID (write-once Block 0) or Gen2/CUID tag.
   *
   * Write order is intentionally FUID-safe:
   *  1. Sectors 1..15 (data blocks 0..2 before sector trailer 3)
   *  2. Sector 0 data blocks 1 and 2
   *  3. Block 0 (UID/manufacturer block — fuses on FUID!)
   *  4. Sector 0 trailer (block 3 — locks Sector 0 keys & ACL last)
   *  5. Full anticollision UID + 64-block readback verification using target Bambu keys
   */
  async writeFuidOrGen2(
    dump: Uint8Array,
    onProgress?: ProgressFn,
    onLog?: LogFn,
  ): Promise<{ verifiedBlocks: number; uidMatched: boolean }> {
    const ultra = this.requireUltra()
    const meta = await parseAndVerifyBambuDump(dump)
    const issues = validateForWrite(meta, dump)
    if (issues.length > 0) {
      throw new Error(`Refusing to write invalid dump: ${issues.join(' ')}`)
    }

    await ultra.cmdChangeDeviceMode(DeviceMode.READER)
    const tags = await ultra.cmdHf14aScan()
    if (!tags || tags.length === 0) {
      throw new Error('No tag detected. Place your FUID or Gen2/CUID tag on the Chameleon Ultra LED side.')
    }
    const liveUid = new Uint8Array(tags[0].uid)
    if (liveUid.length !== 4) {
      throw new Error(`Expected a 4-byte UID MIFARE Classic 1K tag, found ${liveUid.length}-byte UID.`)
    }
    onLog?.('info', `Target tag detected: UID ${bytesToHex(liveUid)}. Writing Bambu UID ${meta.uid} in FUID-safe order…`)

    const targetKeys = extractSectorKeys(dump)
    let liveBambuKeys: { keysA: Uint8Array[]; keysB: Uint8Array[] } | null = null
    try {
      liveBambuKeys = await deriveBambuKeys(liveUid)
    } catch {
      liveBambuKeys = null
    }

    const totalSteps = TOTAL_BLOCKS + TOTAL_BLOCKS // write + verify
    let step = 0

    // 1. Sectors 1..15 (data blocks before sector trailer)
    for (let s = 1; s < SECTOR_COUNT; s++) {
      const candidates = dedupeKeys([
        ...WELL_KNOWN_KEYS,
        ...(liveBambuKeys ? [liveBambuKeys.keysB[s], liveBambuKeys.keysA[s]] : []),
        targetKeys.keysB[s],
        targetKeys.keysA[s],
      ])
      const { keyType, key } = await this.findSectorWriteKey(ultra, s, candidates)
      for (let i = 0; i < 4; i++) {
        const block = s * 4 + i
        const data = dump.subarray(block * BLOCK_SIZE, (block + 1) * BLOCK_SIZE)
        await ultra.cmdMf1WriteBlock({ block, keyType, key, data: toCuBuf(data) })
        step++
        onProgress?.(step, totalSteps, `Writing block ${block} / 63`)
      }
      onLog?.('info', `Wrote Sector ${s} (blocks ${s * 4}–${s * 4 + 3}).`)
    }

    // 2. Sector 0: blocks 1, 2 first; then Block 0 (UID); then Block 3 (trailer) last
    const sec0Candidates = dedupeKeys([
      ...WELL_KNOWN_KEYS,
      ...(liveBambuKeys ? [liveBambuKeys.keysB[0], liveBambuKeys.keysA[0]] : []),
      targetKeys.keysB[0],
      targetKeys.keysA[0],
    ])
    const sec0Auth = await this.findSectorWriteKey(ultra, 0, sec0Candidates)

    for (const block of [1, 2]) {
      const data = dump.subarray(block * BLOCK_SIZE, (block + 1) * BLOCK_SIZE)
      await ultra.cmdMf1WriteBlock({ block, keyType: sec0Auth.keyType, key: sec0Auth.key, data: toCuBuf(data) })
      step++
      onProgress?.(step, totalSteps, `Writing block ${block} / 63`)
    }
    onLog?.('info', 'Wrote Sector 0 data blocks (1–2). Writing Block 0 (UID)…')

    try {
      const block0 = dump.subarray(0, BLOCK_SIZE)
      await ultra.cmdMf1WriteBlock({ block: 0, keyType: sec0Auth.keyType, key: sec0Auth.key, data: toCuBuf(block0) })
      step++
      onProgress?.(step, totalSteps, 'Wrote Block 0 (UID)')
      onLog?.('success', `Block 0 written with UID ${meta.uid}.`)
    } catch (err) {
      throw new Error(
        `Failed to write Block 0 (UID). Is this tag already UID-locked or not a magic FUID/Gen2 card? (${err instanceof Error ? err.message : String(err)})`,
      )
    }

    const block3 = dump.subarray(3 * BLOCK_SIZE, 4 * BLOCK_SIZE)
    await ultra.cmdMf1WriteBlock({ block: 3, keyType: sec0Auth.keyType, key: sec0Auth.key, data: toCuBuf(block3) })
    step++
    onProgress?.(step, totalSteps, 'Wrote Sector 0 trailer (keys & ACL)')
    onLog?.('info', 'Wrote Sector 0 trailer. Starting full 64-block verification…')

    // 3. Full verification pass
    const verifyRes = await this.verifyWrittenTag(ultra, dump, meta.uid, (b) => {
      step++
      onProgress?.(step, totalSteps, `Verifying block ${b} / 63`)
    }, onLog)

    return verifyRes
  }

  /**
   * Writes a verified 1024-byte Bambu dump using Gen1a magic backdoor (for UFUID / Gen1a tags),
   * verifies all 64 blocks + UID, and optionally seals UFUID tags.
   */
  async writeGen1aOrUfuid(
    dump: Uint8Array,
    opts: { sealAfterWrite: boolean },
    onProgress?: ProgressFn,
    onLog?: LogFn,
  ): Promise<{ verifiedBlocks: number; uidMatched: boolean; sealed: boolean }> {
    const ultra = this.requireUltra()
    const meta = await parseAndVerifyBambuDump(dump)
    const issues = validateForWrite(meta, dump)
    if (issues.length > 0) {
      throw new Error(`Refusing to write invalid dump: ${issues.join(' ')}`)
    }

    await ultra.cmdChangeDeviceMode(DeviceMode.READER)
    onLog?.('info', 'Writing all 64 blocks via Gen1a/UFUID magic backdoor…')

    const totalSteps = TOTAL_BLOCKS + TOTAL_BLOCKS + (opts.sealAfterWrite ? 1 : 0)
    let step = 0

    await ultra._mf1Gen1aAuth(async () => {
      for (let b = 0; b < TOTAL_BLOCKS; b++) {
        const blockData = dump.subarray(b * BLOCK_SIZE, (b + 1) * BLOCK_SIZE)
        const r1 = await ultra.cmdHf14aRaw({
          appendCrc: true,
          keepRfField: true,
          data: toCuBuf(new Uint8Array([0xa0, b])),
        })
        if (r1[0] !== 0x0a) throw new Error(`Gen1a write ACK1 failed at block ${b}`)
        const r2 = await ultra.cmdHf14aRaw({
          appendCrc: true,
          keepRfField: true,
          data: toCuBuf(blockData),
        })
        if (r2[0] !== 0x0a) throw new Error(`Gen1a write ACK2 failed at block ${b}`)
        step++
        onProgress?.(step, totalSteps, `Writing block ${b} / 63`)
      }
    })

    onLog?.('info', 'All 64 blocks written. Verifying UID and block contents…')
    const verifyRes = await this.verifyWrittenTag(ultra, dump, meta.uid, (b) => {
      step++
      onProgress?.(step, totalSteps, `Verifying block ${b} / 63`)
    }, onLog)

    let sealed = false
    if (opts.sealAfterWrite) {
      if (!verifyRes.uidMatched || verifyRes.verifiedBlocks !== TOTAL_BLOCKS) {
        throw new Error('Verification did not pass 64/64 blocks — aborting UFUID seal to keep tag recoverable.')
      }
      onProgress?.(step, totalSteps, 'Sealing UFUID tag…')
      sealed = await this.sealUfuid(onLog)
      step++
      onProgress?.(totalSteps, totalSteps, sealed ? 'Verified & Sealed' : 'Verified (Seal check failed)')
    }

    return { ...verifyRes, sealed }
  }

  /**
   * Sends the irreversible UFUID seal sequence documented in Bambu-Lab-RFID-Tag-Guide:
   *   hf 14a raw -a -k -b 7 40
   *   hf 14a raw -k 43
   *   hf 14a raw -k -c e100
   *   hf 14a raw -c 85000000000000000000000000000008
   */
  async sealUfuid(onLog?: LogFn): Promise<boolean> {
    const ultra = this.requireUltra()
    await ultra.cmdChangeDeviceMode(DeviceMode.READER)
    onLog?.('warn', 'Sending irreversible UFUID seal command sequence…')

    try {
      await ultra.mf1Halt().catch(() => {})
      const r1 = await ultra.cmdHf14aRaw({
        activateRfField: true,
        keepRfField: true,
        dataBitLength: 7,
        data: toCuBuf(new Uint8Array([0x40])),
      })
      if (r1[0] !== 0x0a) throw new Error('Tag did not answer Gen1a unlock (0x40).')

      const r2 = await ultra.cmdHf14aRaw({
        keepRfField: true,
        data: toCuBuf(new Uint8Array([0x43])),
      })
      if (r2[0] !== 0x0a) throw new Error('Tag did not confirm Gen1a unlock (0x43).')

      await ultra.cmdHf14aRaw({
        keepRfField: true,
        appendCrc: true,
        data: toCuBuf(new Uint8Array([0xe1, 0x00])),
      })

      await ultra.cmdHf14aRaw({
        appendCrc: true,
        data: toCuBuf(hexToBytes('85000000000000000000000000000008')),
      })
    } finally {
      await ultra.mf1Halt().catch(() => {})
    }

    const stillMagic = await this.probeGen1aWakeup(ultra)
    if (!stillMagic) {
      onLog?.('success', 'UFUID tag sealed! Magic backdoor no longer responds — ready for Bambu AMS.')
      return true
    }
    onLog?.('warn', 'Tag still answered Gen1a wakeup after seal command. Confirm this is a genuine UFUID (not plain Gen1a).')
    return false
  }

  private async verifyWrittenTag(
    ultra: ChameleonUltra,
    expectedDump: Uint8Array,
    expectedUid: string,
    onBlock: (b: number) => void,
    onLog?: LogFn,
  ): Promise<{ verifiedBlocks: number; uidMatched: boolean }> {
    const tags = await ultra.cmdHf14aScan()
    const liveUid = tags && tags[0] ? bytesToHex(new Uint8Array(tags[0].uid)) : ''
    const uidMatched = liveUid === expectedUid
    if (!uidMatched) {
      onLog?.('error', `UID mismatch after write: expected ${expectedUid}, read ${liveUid || 'none'}.`)
    }

    const { keysA, keysB } = extractSectorKeys(expectedDump)
    let verifiedBlocks = 0
    const mismatched: number[] = []

    for (let s = 0; s < SECTOR_COUNT; s++) {
      for (let i = 0; i < 4; i++) {
        const b = s * 4 + i
        const expected = expectedDump.subarray(b * BLOCK_SIZE, (b + 1) * BLOCK_SIZE)
        try {
          // Read using Key B so we can also read back the exact Key B bytes in sector trailers?
          // Note: MIFARE Classic never exposes Key A in reads; with ACL 87878769 Key B is also masked on read.
          // Therefore compare data blocks byte-for-byte, and for trailers compare ACL bytes (6..9).
          const actual = new Uint8Array(
            await ultra.cmdMf1ReadBlock({
              block: b,
              keyType: Mf1KeyType.KEY_B,
              key: toCuBuf(keysB[s]),
            }),
          )
          if (i < 3) {
            if (bytesEqual(actual, expected)) verifiedBlocks++
            else mismatched.push(b)
          } else {
            // Confirm Key A authenticates and ACL bytes match 87878769
            const aclMatch = bytesEqual(actual.subarray(6, 10), expected.subarray(6, 10))
            const keyAOk = await ultra.cmdMf1CheckBlockKey({
              block: b,
              keyType: Mf1KeyType.KEY_A,
              key: toCuBuf(keysA[s]),
            })
            if (aclMatch && keyAOk) verifiedBlocks++
            else mismatched.push(b)
          }
        } catch {
          mismatched.push(b)
        }
        onBlock(b)
      }
    }

    if (mismatched.length === 0 && uidMatched) {
      onLog?.('success', `Verified 64 / 64 blocks and UID ${expectedUid}.`)
    } else {
      onLog?.(
        'error',
        `Verification found issues: UID match=${uidMatched}, matched=${verifiedBlocks}/64, mismatched blocks=[${mismatched.join(', ')}].`,
      )
    }

    return { verifiedBlocks, uidMatched }
  }

  /**
   * Loads the selected Bambu filament tag dump into one of Chameleon Ultra's 8 HF emulator slots.
   */
  async emulateInSlot(
    slotNumber: number,
    dump: Uint8Array,
    nickname: string,
    onProgress?: ProgressFn,
    onLog?: LogFn,
  ): Promise<void> {
    const ultra = this.requireUltra()
    const meta = await parseAndVerifyBambuDump(dump)
    const issues = validateForWrite(meta, dump)
    if (issues.length > 0) {
      throw new Error(`Invalid dump: ${issues.join(' ')}`)
    }

    const slot = slotNumber as Slot
    onLog?.('info', `Configuring Chameleon Ultra HF Slot ${slotNumber + 1} for ${nickname} (${meta.uid})…`)

    await ultra.slotChangeTagTypeAndActive(slot, TagType.MIFARE_1024, null)
    await ultra.cmdSlotSetEnable(slot, FreqType.HF, true)
    await ultra.cmdSlotSetActive(slot)

    // Block 0 layout: UID (0..3), BCC (4), SAK (5), ATQA LSB..MSB (6..7)
    await ultra.cmdHf14aSetAntiCollData({
      uid: toCuBuf(dump.subarray(0, 4)),
      sak: toCuBuf(dump.subarray(5, 6)),
      atqa: toCuBuf(dump.subarray(6, 8)),
    })

    for (let b = 0; b < TOTAL_BLOCKS; b++) {
      await ultra.cmdMf1EmuWriteBlock(b, toCuBuf(dump.subarray(b * BLOCK_SIZE, (b + 1) * BLOCK_SIZE)))
      onProgress?.(b + 1, TOTAL_BLOCKS, `Uploading block ${b} / 63 to Slot ${slotNumber + 1}`)
    }

    // Slot nicknames must be 1..32 UTF-8 bytes
    const trimmedName = nickname.replace(/[^\x20-\x7E]/g, '').slice(0, 32).trim()
    if (trimmedName) {
      await ultra.cmdSlotSetFreqName(slot, FreqType.HF, trimmedName).catch(() => {})
    }

    await ultra.cmdSlotSaveSettings()
    await ultra.cmdChangeDeviceMode(DeviceMode.TAG)
    onLog?.('success', `Saved & activated Slot ${slotNumber + 1} (${meta.uid}). Device switched to Emulator mode.`)
  }
}

export const chameleonService = new ChameleonService()
