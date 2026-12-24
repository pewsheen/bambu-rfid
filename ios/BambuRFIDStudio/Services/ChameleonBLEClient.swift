import CoreBluetooth
import Foundation

enum ChameleonError: LocalizedError {
    case bluetoothUnavailable
    case notConnected
    case timeout(String)
    case commandFailed(cmd: UInt16, status: UInt16)
    case invalidFrame
    case tagNotFound
    case invalidDump(String)
    case verificationFailed(String)

    var errorDescription: String? {
        switch self {
        case .bluetoothUnavailable: "Bluetooth is turned off or unavailable."
        case .notConnected: "Chameleon Ultra is not connected."
        case .timeout(let msg): "Timed out waiting for response (\(msg))."
        case .commandFailed(let cmd, let status):
            String(format: "Chameleon command %d failed (status 0x%02X).", cmd, status)
        case .invalidFrame: "Received malformed frame from Chameleon Ultra."
        case .tagNotFound: "No RFID tag detected. Place the tag flat on the Chameleon Ultra LED side."
        case .invalidDump(let msg): "Invalid Bambu tag dump: \(msg)"
        case .verificationFailed(let msg): msg
        }
    }
}

enum ChameleonCmd: UInt16 {
    case getAppVersion = 1000
    case changeDeviceMode = 1001
    case setActiveSlot = 1003
    case setSlotTagType = 1004
    case setSlotDataDefault = 1005
    case setSlotEnable = 1006
    case setSlotTagNick = 1007
    case slotDataConfigSave = 1009
    case getActiveSlot = 1018
    case getBatteryInfo = 1025
    case hf14aScan = 2000
    case mf1AuthOneKeyBlock = 2007
    case mf1ReadOneBlock = 2008
    case mf1WriteOneBlock = 2009
    case hf14aRaw = 2010
    case mf1WriteEmuBlockData = 4000
    case hf14aSetAntiCollData = 4001
}

struct DiscoveredChameleon: Identifiable, Hashable {
    let id: UUID
    let peripheral: CBPeripheral
    let name: String
    let rssi: Int

    static func == (lhs: DiscoveredChameleon, rhs: DiscoveredChameleon) -> Bool {
        lhs.id == rhs.id
    }

    func hash(into hasher: inout Hasher) {
        hasher.combine(id)
    }
}

struct TagInspectionResult {
    let uid: String
    let atqa: String
    let sak: String
    let gen1aUnlocked: Bool
    let defaultKeySector0: Bool
    let bambuKeySector0: Bool
    let summary: String
    let bambuMeta: ParsedBambuMeta?
}

struct ChameleonLogLine: Identifiable {
    enum Level { case info, success, warn, error }
    let id = UUID()
    let time: String
    let level: Level
    let message: String
}

/// Native CoreBluetooth client for Chameleon Ultra / Lite using the Nordic UART Service (NUS)
/// and the exact 0x11 0xEF binary frame protocol from chameleon-ultra.js.
@MainActor
final class ChameleonBLEClient: NSObject, ObservableObject {
    nonisolated static var nusServiceUUID: CBUUID { CBUUID(string: "6E400001-B5A3-F393-E0A9-E50E24DCCA9E") }
    nonisolated static var nusRxCharUUID: CBUUID  { CBUUID(string: "6E400002-B5A3-F393-E0A9-E50E24DCCA9E") } // Write to Chameleon
    nonisolated static var nusTxCharUUID: CBUUID  { CBUUID(string: "6E400003-B5A3-F393-E0A9-E50E24DCCA9E") } // Notify from Chameleon

    private static let keyA: UInt8 = 0x60
    private static let keyB: UInt8 = 0x61
    private static let wellKnownKeys: [Data] = [
        Data([0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF]),
        Data([0xA0, 0xA1, 0xA2, 0xA3, 0xA4, 0xA5]),
        Data([0xD3, 0xF7, 0xD3, 0xF7, 0xD3, 0xF7]),
        Data([0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
    ]

    @Published private(set) var bluetoothReady = false
    @Published private(set) var isScanning = false
    @Published private(set) var discovered: [DiscoveredChameleon] = []
    @Published private(set) var isConnected = false
    @Published private(set) var connectedName: String?
    @Published private(set) var firmwareVersion: String?
    @Published private(set) var batteryLevel: Int?
    @Published private(set) var batteryVoltageMv: Int?
    @Published private(set) var activeSlot: Int?
    @Published private(set) var isBusy = false
    @Published private(set) var progress: Double?
    @Published private(set) var progressLabel: String = ""
    @Published private(set) var logs: [ChameleonLogLine] = []

    private var central: CBCentralManager?
    private var peripheral: CBPeripheral?
    private var rxChar: CBCharacteristic?
    private var txChar: CBCharacteristic?
    private var rxBuffer = Data()
    private var pending: [UInt16: CheckedContinuation<(status: UInt16, data: Data), Error>] = [:]

    override init() {
        super.init()
        central = CBCentralManager(delegate: self, queue: .main)
    }

    func log(_ level: ChameleonLogLine.Level, _ message: String) {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm:ss"
        logs.append(ChameleonLogLine(time: formatter.string(from: Date()), level: level, message: message))
        if logs.count > 160 {
            logs.removeFirst(logs.count - 160)
        }
    }

    func clearLogs() { logs.removeAll() }

    func startScan() {
        guard let central, central.state == .poweredOn else {
            log(.warn, "Bluetooth is not powered on yet.")
            return
        }
        discovered.removeAll()
        isScanning = true
        central.scanForPeripherals(withServices: [Self.nusServiceUUID], options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
        log(.info, "Scanning for Chameleon Ultra via Bluetooth LE…")
    }

    func stopScan() {
        central?.stopScan()
        isScanning = false
    }

    func connect(to item: DiscoveredChameleon) {
        stopScan()
        peripheral = item.peripheral
        peripheral?.delegate = self
        connectedName = item.name
        log(.info, "Connecting to \(item.name)…")
        central?.connect(item.peripheral, options: nil)
    }

    func disconnect() {
        if let peripheral {
            central?.cancelPeripheralConnection(peripheral)
        }
        cleanupConnection()
        log(.info, "Disconnected from Chameleon Ultra.")
    }

    private func cleanupConnection() {
        isConnected = false
        rxChar = nil
        txChar = nil
        peripheral = nil
        rxBuffer.removeAll()
        firmwareVersion = nil
        batteryLevel = nil
        batteryVoltageMv = nil
        activeSlot = nil
        let waiters = pending
        pending.removeAll()
        for (_, cont) in waiters {
            cont.resume(throwing: ChameleonError.notConnected)
        }
    }

    // MARK: - Framing (SOF 0x11 0xEF | CMD BE16 | STATUS BE16 | LEN BE16 | HEAD LRC | DATA | DATA LRC)

    private static func lrc(_ bytes: Data) -> UInt8 {
        var sum = 0
        for b in bytes { sum += Int(b) }
        return UInt8((0x100 - sum) & 0xFF)
    }

    private func sendCommand(_ cmd: ChameleonCmd, payload: Data = Data(), timeoutSeconds: Double = 5.0) async throws -> Data {
        guard isConnected, let peripheral, let rxChar else {
            throw ChameleonError.notConnected
        }
        var frame = Data()
        frame.append(contentsOf: [0x11, 0xEF])
        frame.append(contentsOf: [UInt8(cmd.rawValue >> 8), UInt8(cmd.rawValue & 0xFF)])
        frame.append(contentsOf: [0x00, 0x00]) // status
        let len = UInt16(payload.count)
        frame.append(contentsOf: [UInt8(len >> 8), UInt8(len & 0xFF)])
        frame.append(Self.lrc(frame[2..<8]))
        frame.append(payload)
        frame.append(Self.lrc(payload))

        // Capture response continuation before transmitting
        let response: (status: UInt16, data: Data) = try await withCheckedThrowingContinuation { continuation in
            pending[cmd.rawValue] = continuation

            // BLE NUS MTU chunking (20-byte attribute writes without response)
            let chunkSize = 20
            var offset = 0
            while offset < frame.count {
                let end = min(offset + chunkSize, frame.count)
                let slice = frame.subdata(in: offset..<end)
                peripheral.writeValue(slice, for: rxChar, type: .withoutResponse)
                offset = end
            }

            Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: UInt64(timeoutSeconds * 1_000_000_000))
                if let cont = self?.pending.removeValue(forKey: cmd.rawValue) {
                    cont.resume(throwing: ChameleonError.timeout("cmd \(cmd.rawValue)"))
                }
            }
        }

        let isSuccess = response.status == 0x00 || response.status == 0x40 || response.status == 0x68
        guard isSuccess else {
            throw ChameleonError.commandFailed(cmd: cmd.rawValue, status: response.status)
        }
        return response.data
    }

    private func drainRxBuffer() {
        while rxBuffer.count >= 10 {
            guard rxBuffer[rxBuffer.startIndex] == 0x11,
                  rxBuffer[rxBuffer.startIndex + 1] == 0xEF else {
                rxBuffer.removeFirst()
                continue
            }
            let base = rxBuffer.startIndex
            let dataLen = (Int(rxBuffer[base + 6]) << 8) | Int(rxBuffer[base + 7])
            let totalLen = 9 + dataLen + 1
            guard rxBuffer.count >= totalLen else { return }

            let cmd = (UInt16(rxBuffer[base + 2]) << 8) | UInt16(rxBuffer[base + 3])
            let status = (UInt16(rxBuffer[base + 4]) << 8) | UInt16(rxBuffer[base + 5])
            let payload = dataLen > 0 ? Data(rxBuffer[(base + 9)..<(base + 9 + dataLen)]) : Data()
            rxBuffer.removeSubrange(base..<(base + totalLen))

            if let cont = pending.removeValue(forKey: cmd) {
                cont.resume(returning: (status: status, data: payload))
            }
        }
    }

    // MARK: - Device Info & Low-Level Helpers

    func refreshDeviceInfo() async {
        do {
            let ver = try await sendCommand(.getAppVersion)
            if ver.count >= 2 { firmwareVersion = "\(ver[0]).\(ver[1])" }
            let bat = try await sendCommand(.getBatteryInfo)
            if bat.count >= 3 {
                batteryVoltageMv = (Int(bat[0]) << 8) | Int(bat[1])
                batteryLevel = Int(bat[2])
            }
            let slot = try await sendCommand(.getActiveSlot)
            if let s = slot.first { activeSlot = Int(s) }
        } catch {
            log(.warn, "Info refresh warning: \(error.localizedDescription)")
        }
    }

    private func setModeReader() async throws {
        _ = try await sendCommand(.changeDeviceMode, payload: Data([1]))
    }

    private func setModeEmulator() async throws {
        _ = try await sendCommand(.changeDeviceMode, payload: Data([0]))
    }

    private func hf14aRaw(
        data: Data,
        activateRfField: Bool = false,
        waitResponse: Bool = true,
        appendCrc: Bool = false,
        autoSelect: Bool = false,
        keepRfField: Bool = false,
        checkResponseCrc: Bool = false,
        dataBitLength: Int = 0,
        timeoutMs: UInt16 = 800
    ) async throws -> Data {
        var opts: UInt8 = 0
        if activateRfField { opts |= (1 << 7) }
        if waitResponse { opts |= (1 << 6) }
        if appendCrc { opts |= (1 << 5) }
        if autoSelect { opts |= (1 << 4) }
        if keepRfField { opts |= (1 << 3) }
        if checkResponseCrc { opts |= (1 << 2) }

        let totalBits = UInt16((max(data.count, 1) - 1) * 8 + ((dataBitLength + 7) % 8) + 1)
        var payload = Data([opts, UInt8(timeoutMs >> 8), UInt8(timeoutMs & 0xFF), UInt8(totalBits >> 8), UInt8(totalBits & 0xFF)])
        payload.append(data)
        return try await sendCommand(.hf14aRaw, payload: payload, timeoutSeconds: Double(timeoutMs) / 1000.0 + 4.0)
    }

    private func mf1Halt() async {
        _ = try? await hf14aRaw(data: Data([0x50, 0x00]), waitResponse: false, appendCrc: true)
    }

    private func probeGen1aWakeup() async -> Bool {
        defer { Task { await self.mf1Halt() } }
        await mf1Halt()
        guard let r1 = try? await hf14aRaw(data: Data([0x40]), activateRfField: true, keepRfField: true, dataBitLength: 7, timeoutMs: 400),
              r1.first == 0x0A,
              let r2 = try? await hf14aRaw(data: Data([0x43]), keepRfField: true, timeoutMs: 400),
              r2.first == 0x0A else {
            return false
        }
        return true
    }

    private func scanFirstTag() async throws -> (uid: Data, atqa: Data, sak: Data) {
        try await setModeReader()
        let resp = try await sendCommand(.hf14aScan)
        guard !resp.isEmpty else { throw ChameleonError.tagNotFound }
        let uidLen = Int(resp[0])
        guard resp.count >= uidLen + 4 else { throw ChameleonError.invalidFrame }
        let uid = Data(resp[1..<(1 + uidLen)])
        let atqa = Data(resp[(1 + uidLen)..<(3 + uidLen)]) // Chameleon order
        let sak = Data([resp[3 + uidLen]])
        return (uid, atqa, sak)
    }

    private func checkBlockKey(block: UInt8, keyType: UInt8, key: Data) async -> Bool {
        var payload = Data([keyType, block])
        payload.append(key)
        do {
            _ = try await sendCommand(.mf1AuthOneKeyBlock, payload: payload)
            return true
        } catch {
            return false
        }
    }

    private func readBlock(block: UInt8, keyType: UInt8, key: Data) async throws -> Data {
        var payload = Data([keyType, block])
        payload.append(key)
        return try await sendCommand(.mf1ReadOneBlock, payload: payload)
    }

    private func writeBlock(block: UInt8, keyType: UInt8, key: Data, data: Data) async throws {
        var payload = Data([keyType, block])
        payload.append(key)
        payload.append(data)
        _ = try await sendCommand(.mf1WriteOneBlock, payload: payload)
    }

    // MARK: - High-Level Workflows

    func detectTag() async throws -> TagInspectionResult {
        isBusy = true
        defer { isBusy = false }
        log(.info, "Scanning HF ISO14443-A field…")

        let tag = try await scanFirstTag()
        let uidHex = BambuRFID.hexString(tag.uid)
        let atqaHex = BambuRFID.hexString(Data(tag.atqa.reversed()))
        let sakHex = BambuRFID.hexString(tag.sak)
        log(.info, "Found UID \(uidHex) (ATQA \(atqaHex), SAK \(sakHex)).")

        let gen1a = await probeGen1aWakeup()
        let defaultOk = await checkBlockKey(block: 0, keyType: Self.keyA, key: Self.wellKnownKeys[0])

        var bambuOk = false
        var parsedMeta: ParsedBambuMeta?
        if tag.uid.count == 4 {
            let derived = BambuRFID.deriveKeys(uid4: tag.uid)
            bambuOk = await checkBlockKey(block: 0, keyType: Self.keyA, key: derived.keysA[0])
            if bambuOk {
                var dump = Data(count: BambuRFID.dumpSize)
                for b in 0..<20 {
                    let s = b / 4
                    if let blk = try? await readBlock(block: UInt8(b), keyType: Self.keyA, key: derived.keysA[s]), blk.count == 16 {
                        dump.replaceSubrange((b * 16)..<((b + 1) * 16), with: blk)
                    }
                    if b % 4 == 3 {
                        dump.replaceSubrange((b * 16)..<(b * 16 + 6), with: derived.keysA[s])
                        dump.replaceSubrange((b * 16 + 10)..<(b * 16 + 16), with: derived.keysB[s])
                    }
                }
                parsedMeta = BambuRFID.parseAndVerify(dump)
                log(.success, "Authenticated Bambu tag (\(parsedMeta?.variantId ?? uidHex)).")
            }
        }

        let summary: String
        if let meta = parsedMeta {
            summary = "Existing Bambu tag: \(meta.detailedType.isEmpty ? meta.filamentType : meta.detailedType) (\(meta.variantId))"
        } else if gen1a {
            summary = "Unlocked Gen1a / UFUID magic tag (ready for backdoor write + seal)."
        } else if defaultOk {
            summary = "Default-key tag (likely blank FUID or Gen2/CUID magic tag)."
        } else {
            summary = "Non-default, non-Bambu keys (or locked tag)."
        }

        return TagInspectionResult(
            uid: uidHex,
            atqa: atqaHex,
            sak: sakHex,
            gen1aUnlocked: gen1a,
            defaultKeySector0: defaultOk,
            bambuKeySector0: bambuOk,
            summary: summary,
            bambuMeta: parsedMeta
        )
    }

    func writeFuidOrGen2(dump: Data) async throws {
        isBusy = true
        progress = 0
        progressLabel = "Validating dump…"
        defer { isBusy = false }

        let meta = BambuRFID.parseAndVerify(dump)
        let issues = meta.validationIssues
        guard issues.isEmpty else {
            throw ChameleonError.invalidDump(issues.joined(separator: " "))
        }

        let tag = try await scanFirstTag()
        guard tag.uid.count == 4 else {
            throw ChameleonError.invalidDump("Expected 4-byte UID MIFARE Classic 1K tag.")
        }
        let targetKeys = BambuRFID.extractSectorKeys(from: dump)
        let liveKeys = BambuRFID.deriveKeys(uid4: tag.uid)
        let totalSteps = 128.0
        var step = 0.0

        log(.info, "Writing \(meta.uid) in FUID-safe order (data → Block 0 → Sector 0 trailer)…")

        // 1. Sectors 1...15
        for s in 1..<16 {
            let candidates = Self.wellKnownKeys + [liveKeys.keysB[s], liveKeys.keysA[s], targetKeys.keysB[s], targetKeys.keysA[s]]
            let auth = try await findWriteKey(sector: s, candidates: candidates)
            for i in 0..<4 {
                let b = s * 4 + i
                try await writeBlock(block: UInt8(b), keyType: auth.keyType, key: auth.key, data: dump.subdata(in: (b * 16)..<((b + 1) * 16)))
                step += 1
                progress = step / totalSteps
                progressLabel = "Writing block \(b) / 63"
            }
        }

        // 2. Sector 0 blocks 1, 2 -> Block 0 (UID) -> Block 3 (trailer)
        let sec0Candidates = Self.wellKnownKeys + [liveKeys.keysB[0], liveKeys.keysA[0], targetKeys.keysB[0], targetKeys.keysA[0]]
        let auth0 = try await findWriteKey(sector: 0, candidates: sec0Candidates)
        for b in [1, 2, 0, 3] {
            try await writeBlock(block: UInt8(b), keyType: auth0.keyType, key: auth0.key, data: dump.subdata(in: (b * 16)..<((b + 1) * 16)))
            step += 1
            progress = step / totalSteps
            progressLabel = b == 0 ? "Wrote Block 0 (UID)" : "Writing block \(b) / 63"
        }

        // 3. Full verification
        try await verifyTag(expectedDump: dump, expectedUid: meta.uid) { b in
            step += 1
            self.progress = step / totalSteps
            self.progressLabel = "Verifying block \(b) / 63"
        }
        progress = 1.0
        progressLabel = "Verified 64 / 64 blocks!"
    }

    func writeGen1aOrUfuid(dump: Data, sealAfterWrite: Bool) async throws {
        isBusy = true
        progress = 0
        progressLabel = "Writing via Gen1a backdoor…"
        defer { isBusy = false }

        let meta = BambuRFID.parseAndVerify(dump)
        let issues = meta.validationIssues
        guard issues.isEmpty else {
            throw ChameleonError.invalidDump(issues.joined(separator: " "))
        }

        try await setModeReader()
        let totalSteps = 128.0 + (sealAfterWrite ? 1.0 : 0.0)
        var step = 0.0

        await mf1Halt()
        let u1 = try await hf14aRaw(data: Data([0x40]), activateRfField: true, keepRfField: true, dataBitLength: 7)
        let u2 = try await hf14aRaw(data: Data([0x43]), keepRfField: true)
        guard u1.first == 0x0A, u2.first == 0x0A else {
            await mf1Halt()
            throw ChameleonError.verificationFailed("Tag did not respond to Gen1a/UFUID magic unlock.")
        }

        for b in 0..<64 {
            let r1 = try await hf14aRaw(data: Data([0xA0, UInt8(b)]), appendCrc: true, keepRfField: true)
            guard r1.first == 0x0A else {
                await mf1Halt()
                throw ChameleonError.verificationFailed("Gen1a write ACK1 failed at block \(b).")
            }
            let r2 = try await hf14aRaw(data: dump.subdata(in: (b * 16)..<((b + 1) * 16)), appendCrc: true, keepRfField: true)
            guard r2.first == 0x0A else {
                await mf1Halt()
                throw ChameleonError.verificationFailed("Gen1a write ACK2 failed at block \(b).")
            }
            step += 1
            progress = step / totalSteps
            progressLabel = "Writing block \(b) / 63"
        }
        await mf1Halt()

        try await verifyTag(expectedDump: dump, expectedUid: meta.uid) { b in
            step += 1
            self.progress = step / totalSteps
            self.progressLabel = "Verifying block \(b) / 63"
        }

        if sealAfterWrite {
            progressLabel = "Sealing UFUID tag…"
            let sealed = try await sealUfuidInternal()
            progress = 1.0
            progressLabel = sealed ? "Verified & UFUID Sealed!" : "Verified (still answers 0x40)"
        } else {
            progress = 1.0
            progressLabel = "Verified 64 / 64 blocks!"
        }
    }

    func sealUfuidOnly() async throws {
        isBusy = true
        defer { isBusy = false }
        _ = try await sealUfuidInternal()
    }

    private func sealUfuidInternal() async throws -> Bool {
        try await setModeReader()
        log(.warn, "Sending irreversible UFUID seal sequence…")
        await mf1Halt()
        let r1 = try await hf14aRaw(data: Data([0x40]), activateRfField: true, keepRfField: true, dataBitLength: 7)
        guard r1.first == 0x0A else {
            await mf1Halt()
            throw ChameleonError.verificationFailed("Tag did not answer 0x40 unlock.")
        }
        let r2 = try await hf14aRaw(data: Data([0x43]), keepRfField: true)
        guard r2.first == 0x0A else {
            await mf1Halt()
            throw ChameleonError.verificationFailed("Tag did not confirm 0x43 unlock.")
        }
        _ = try? await hf14aRaw(data: Data([0xE1, 0x00]), appendCrc: true, keepRfField: true)
        _ = try? await hf14aRaw(data: Data([0x85, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08]), appendCrc: true)
        await mf1Halt()

        let stillMagic = await probeGen1aWakeup()
        if !stillMagic {
            log(.success, "UFUID sealed! Magic backdoor locked — ready for Bambu AMS.")
            return true
        }
        log(.warn, "Tag still responds to 0x40 after seal command.")
        return false
    }

    func emulateInSlot(slot: Int, dump: Data, nickname: String) async throws {
        isBusy = true
        progress = 0
        progressLabel = "Preparing Slot \(slot + 1)…"
        defer { isBusy = false }

        let s = UInt8(slot)
        let mf1kBE: [UInt8] = [0x03, 0xE9] // TagType.MIFARE_1024 = 1001
        _ = try await sendCommand(.setSlotTagType, payload: Data([s] + mf1kBE))
        _ = try await sendCommand(.setSlotDataDefault, payload: Data([s] + mf1kBE))
        _ = try await sendCommand(.setSlotEnable, payload: Data([s, 2, 1])) // FreqType.HF = 2
        _ = try await sendCommand(.setActiveSlot, payload: Data([s]))

        // Anti-collision: uidlen(1) | uid(4) | atqa(2) | sak(1) | atslen(1)
        var ac = Data([4])
        ac.append(dump[0..<4])
        ac.append(dump[6..<8])
        ac.append(dump[5])
        ac.append(0)
        _ = try await sendCommand(.hf14aSetAntiCollData, payload: ac)

        for b in 0..<64 {
            var p = Data([UInt8(b)])
            p.append(dump.subdata(in: (b * 16)..<((b + 1) * 16)))
            _ = try await sendCommand(.mf1WriteEmuBlockData, payload: p)
            progress = Double(b + 1) / 64.0
            progressLabel = "Uploading block \(b) / 63 to Slot \(slot + 1)"
        }

        let asciiName = String(nickname.unicodeScalars.filter { $0.value >= 0x20 && $0.value <= 0x7E }.prefix(32))
        if !asciiName.isEmpty {
            var nick = Data([s, 2])
            nick.append(Data(asciiName.utf8))
            _ = try? await sendCommand(.setSlotTagNick, payload: nick)
        }

        _ = try await sendCommand(.slotDataConfigSave)
        try await setModeEmulator()
        activeSlot = slot
        progress = 1.0
        progressLabel = "Emulating in Slot \(slot + 1)"
        log(.success, "Loaded & activated Slot \(slot + 1). Switched to Emulator mode.")
    }

    private func findWriteKey(sector: Int, candidates: [Data]) async throws -> (keyType: UInt8, key: Data) {
        let block = UInt8(sector * 4)
        for key in candidates {
            if await checkBlockKey(block: block, keyType: Self.keyB, key: key) {
                return (Self.keyB, key)
            }
        }
        for key in candidates {
            if await checkBlockKey(block: block, keyType: Self.keyA, key: key) {
                return (Self.keyA, key)
            }
        }
        throw ChameleonError.verificationFailed("No valid write key found for Sector \(sector).")
    }

    private func verifyTag(expectedDump: Data, expectedUid: String, onBlock: (Int) -> Void) async throws {
        let scanned = try await scanFirstTag()
        let liveUid = BambuRFID.hexString(scanned.uid)
        guard liveUid == expectedUid else {
            throw ChameleonError.verificationFailed("UID mismatch: expected \(expectedUid), read \(liveUid).")
        }
        let keys = BambuRFID.extractSectorKeys(from: expectedDump)
        var mismatched: [Int] = []
        for s in 0..<16 {
            for i in 0..<4 {
                let b = s * 4 + i
                let expected = expectedDump.subdata(in: (b * 16)..<((b + 1) * 16))
                do {
                    let actual = try await readBlock(block: UInt8(b), keyType: Self.keyB, key: keys.keysB[s])
                    if i < 3 {
                        if actual != expected { mismatched.append(b) }
                    } else {
                        let aclOk = actual.count >= 10 && actual[6..<10] == expected[6..<10]
                        let aOk = await checkBlockKey(block: UInt8(b), keyType: Self.keyA, key: keys.keysA[s])
                        if !aclOk || !aOk { mismatched.append(b) }
                    }
                } catch {
                    mismatched.append(b)
                }
                onBlock(b)
            }
        }
        if !mismatched.isEmpty {
            throw ChameleonError.verificationFailed("Mismatched blocks: \(mismatched)")
        }
        log(.success, "Verified 64 / 64 blocks and UID \(expectedUid).")
    }
}

// MARK: - CBCentralManagerDelegate & CBPeripheralDelegate

private struct MainQueueBox<Value>: @unchecked Sendable {
    let value: Value
}

extension ChameleonBLEClient: CBCentralManagerDelegate, CBPeripheralDelegate {
    nonisolated func centralManagerDidUpdateState(_ central: CBCentralManager) {
        let isPoweredOn = central.state == .poweredOn
        MainActor.assumeIsolated {
            self.bluetoothReady = isPoweredOn
        }
    }

    nonisolated func centralManager(
        _ central: CBCentralManager,
        didDiscover peripheral: CBPeripheral,
        advertisementData: [String: Any],
        rssi RSSI: NSNumber
    ) {
        let id = peripheral.identifier
        let name = peripheral.name ?? (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? "Chameleon Ultra"
        let rssi = RSSI.intValue
        let boxedPeripheral = MainQueueBox(value: peripheral)
        MainActor.assumeIsolated {
            let item = DiscoveredChameleon(id: id, peripheral: boxedPeripheral.value, name: name, rssi: rssi)
            if !self.discovered.contains(item) {
                self.discovered.append(item)
            }
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
        let boxedPeripheral = MainQueueBox(value: peripheral)
        MainActor.assumeIsolated {
            self.log(.info, "BLE link opened. Discovering Nordic UART service…")
            boxedPeripheral.value.discoverServices([Self.nusServiceUUID])
        }
    }

    nonisolated func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
        let errorMessage = error?.localizedDescription
        MainActor.assumeIsolated {
            self.cleanupConnection()
            if let errorMessage {
                self.log(.warn, "Disconnected: \(errorMessage)")
            }
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
        guard let service = peripheral.services?.first(where: { $0.uuid == Self.nusServiceUUID }) else { return }
        peripheral.discoverCharacteristics([Self.nusRxCharUUID, Self.nusTxCharUUID], for: service)
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
        guard let chars = service.characteristics else { return }
        let boxedPeripheral = MainQueueBox(value: peripheral)
        let boxedChars = MainQueueBox(value: chars)
        MainActor.assumeIsolated {
            for char in boxedChars.value {
                if char.uuid == Self.nusRxCharUUID {
                    self.rxChar = char
                } else if char.uuid == Self.nusTxCharUUID {
                    self.txChar = char
                    boxedPeripheral.value.setNotifyValue(true, for: char)
                }
            }
            if self.rxChar != nil && self.txChar != nil {
                self.isConnected = true
                self.log(.success, "Connected to \(self.connectedName ?? "Chameleon Ultra") via Bluetooth LE.")
                Task { @MainActor in
                    await self.refreshDeviceInfo()
                }
            }
        }
    }

    nonisolated func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
        guard characteristic.uuid == Self.nusTxCharUUID, let data = characteristic.value else { return }
        MainActor.assumeIsolated {
            self.rxBuffer.append(data)
            self.drainRxBuffer()
        }
    }
}
