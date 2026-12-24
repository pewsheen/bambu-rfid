import CryptoKit
import Foundation

struct ParsedBambuMeta {
    let uid: String
    let atqa: String
    let sak: String
    let bccValid: Bool
    let aclValid: Bool
    let keysMatchKdf: Bool
    let signaturePresent: Bool
    let variantId: String
    let materialId: String
    let filamentType: String
    let detailedType: String
    let colorHex: String
    let colors: [String]
    let alpha: Int
    let weightGrams: Int
    let diameterMm: Double
    let dryingTempC: Int
    let dryingTimeH: Int
    let bedTempC: Int
    let minHotendC: Int
    let maxHotendC: Int
    let productionDate: String

    var validationIssues: [String] {
        var issues: [String] = []
        if !bccValid { issues.append("Invalid Block 0 BCC checksum.") }
        if !aclValid { issues.append("Sector ACL does not match 87878769.") }
        if !keysMatchKdf { issues.append("Sector keys do not match HKDF-SHA256 derivation.") }
        if !signaturePresent { issues.append("RSA-2048 signature blocks appear empty.") }
        return issues
    }
}

enum BambuRFID {
    static let dumpSize = 1024
    static let blockSize = 16
    static let sectorCount = 16
    static let totalBlocks = 64
    static let expectedACL = Data([0x87, 0x87, 0x87, 0x69])
    static let salt = Data([0x9A, 0x75, 0x9C, 0xF2, 0xC4, 0xF7, 0xCA, 0xFF, 0x22, 0x2C, 0xB9, 0x76, 0x9B, 0x41, 0xBC, 0x96])
    static let infoA = Data("RFID-A\0".utf8)
    static let infoB = Data("RFID-B\0".utf8)

    static func computeBCC(_ uid4: Data) -> UInt8 {
        guard uid4.count >= 4 else { return 0 }
        let b = Array(uid4.prefix(4))
        return b[0] ^ b[1] ^ b[2] ^ b[3]
    }

    static func deriveKeys(uid4: Data) -> (keysA: [Data], keysB: [Data]) {
        let ikm = SymmetricKey(data: uid4.prefix(4))
        let derivedA = HKDF<SHA256>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: infoA, outputByteCount: 96)
        let derivedB = HKDF<SHA256>.deriveKey(inputKeyMaterial: ikm, salt: salt, info: infoB, outputByteCount: 96)
        let bytesA = derivedA.withUnsafeBytes { Data($0) }
        let bytesB = derivedB.withUnsafeBytes { Data($0) }

        var keysA: [Data] = []
        var keysB: [Data] = []
        for s in 0..<sectorCount {
            let start = s * 6
            keysA.append(Data(bytesA[start..<(start + 6)]))
            keysB.append(Data(bytesB[start..<(start + 6)]))
        }
        return (keysA, keysB)
    }

    static func extractSectorKeys(from dump: Data) -> (keysA: [Data], keysB: [Data]) {
        var keysA: [Data] = []
        var keysB: [Data] = []
        let bytes = Array(dump)
        for s in 0..<sectorCount {
            let trailer = s * 64 + 48
            keysA.append(Data(bytes[trailer..<(trailer + 6)]))
            keysB.append(Data(bytes[(trailer + 10)..<(trailer + 16)]))
        }
        return (keysA, keysB)
    }

    static func parseAndVerify(_ dump: Data) -> ParsedBambuMeta {
        let bytes = Array(dump)
        let uidBytes = Data(bytes[0..<4])
        let uid = hexString(uidBytes)
        let bccValid = computeBCC(uidBytes) == bytes[4]
        let sak = String(format: "%02X", bytes[5])
        let atqa = String(format: "%02X%02X", bytes[7], bytes[6])

        var aclValid = true
        for s in 0..<sectorCount {
            let t = s * 64 + 54
            if Data(bytes[t..<(t + 4)]) != expectedACL {
                aclValid = false
                break
            }
        }

        let derived = deriveKeys(uid4: uidBytes)
        let actual = extractSectorKeys(from: dump)
        var keysMatchKdf = true
        for s in 0..<sectorCount {
            if derived.keysA[s] != actual.keysA[s] || derived.keysB[s] != actual.keysB[s] {
                keysMatchKdf = false
                break
            }
        }

        var nonZeroSig = 0
        for b in 40..<64 where b % 4 != 3 {
            let start = b * 16
            for i in 0..<16 where bytes[start + i] != 0 {
                nonZeroSig += 1
            }
        }
        let signaturePresent = nonZeroSig >= 100

        let variantId = readASCII(bytes, 16, 8)
        let materialId = readASCII(bytes, 24, 8)
        let filamentType = readASCII(bytes, 32, 16)
        let detailedType = readASCII(bytes, 64, 16)
        let colorHex = String(format: "#%02X%02X%02X", bytes[80], bytes[81], bytes[82])
        let alpha = Int(bytes[83])

        var colors = [colorHex]
        let extraFmt = readU16LE(bytes, 256)
        let extraCount = readU16LE(bytes, 258)
        if extraFmt == 2 && extraCount >= 2 {
            // Secondary color in block 16 is reversed ABGR
            colors.append(String(format: "#%02X%02X%02X", bytes[263], bytes[262], bytes[261]))
        }

        return ParsedBambuMeta(
            uid: uid,
            atqa: atqa,
            sak: sak,
            bccValid: bccValid,
            aclValid: aclValid,
            keysMatchKdf: keysMatchKdf,
            signaturePresent: signaturePresent,
            variantId: variantId,
            materialId: materialId,
            filamentType: filamentType,
            detailedType: detailedType,
            colorHex: colorHex,
            colors: colors,
            alpha: alpha,
            weightGrams: readU16LE(bytes, 84),
            diameterMm: Double(readF32LE(bytes, 88)),
            dryingTempC: readU16LE(bytes, 96),
            dryingTimeH: readU16LE(bytes, 98),
            bedTempC: readU16LE(bytes, 102),
            minHotendC: readU16LE(bytes, 106),
            maxHotendC: readU16LE(bytes, 104),
            productionDate: readASCII(bytes, 192, 16)
        )
    }

    static func hexString(_ data: Data, separator: String = "") -> String {
        data.map { String(format: "%02X", $0) }.joined(separator: separator)
    }

    static func formatDate(_ raw: String) -> String {
        let parts = raw.split(separator: "_")
        if parts.count >= 5 {
            return "\(parts[0])-\(parts[1])-\(parts[2]) \(parts[3]):\(parts[4])"
        }
        return raw.isEmpty ? "Unknown" : raw
    }

    static func exportFlipperNFC(_ dump: Data) -> String {
        let b = Array(dump)
        var lines = [
            "Filetype: Flipper NFC device",
            "Version: 4",
            "Device type: Mifare Classic",
            "UID: \(hexString(Data(b[0..<4]), separator: " "))",
            "ATQA: \(String(format: "%02X %02X", b[7], b[6]))",
            "SAK: \(String(format: "%02X", b[5]))",
            "Mifare Classic type: 1K",
            "Data format version: 2",
        ]
        for blk in 0..<totalBlocks {
            let start = blk * 16
            lines.append("Block \(blk): \(hexString(Data(b[start..<(start + 16)]), separator: " "))")
        }
        return lines.joined(separator: "\n") + "\n"
    }

    private static func readASCII(_ bytes: [UInt8], _ offset: Int, _ length: Int) -> String {
        var slice = bytes[offset..<(offset + length)]
        while let last = slice.last, last == 0 { slice.removeLast() }
        let filtered = slice.filter { $0 >= 0x20 && $0 <= 0x7E }
        return String(bytes: filtered, encoding: .ascii)?.trimmingCharacters(in: .whitespaces) ?? ""
    }

    private static func readU16LE(_ bytes: [UInt8], _ offset: Int) -> Int {
        Int(bytes[offset]) | (Int(bytes[offset + 1]) << 8)
    }

    private static func readF32LE(_ bytes: [UInt8], _ offset: Int) -> Float {
        let raw: UInt32 =
            UInt32(bytes[offset]) |
            (UInt32(bytes[offset + 1]) << 8) |
            (UInt32(bytes[offset + 2]) << 16) |
            (UInt32(bytes[offset + 3]) << 24)
        return Float(bitPattern: raw)
    }
}
