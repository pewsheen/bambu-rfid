import Foundation
import SwiftUI

struct UidEntry: Codable, Identifiable, Hashable {
    var id: String { "\(store)-\(index)-\(uid)" }
    let uid: String
    let productionDate: String
    let sourcePath: String
    let store: String
    let index: Int
}

struct FilamentVariant: Codable, Identifiable, Hashable {
    var id: String { "\(variantId)-\(materialId)-\(weightGrams)-\(colorRgba)" }
    let variantId: String
    let materialId: String
    let filamentType: String
    let detailedType: String
    let colorHex: String
    let colorRgba: String
    let alpha: Int
    let colors: [String]
    let weightGrams: Int
    let diameterMm: Double
    let dryingTempC: Int
    let dryingTimeH: Int
    let bedTempType: Int
    let bedTempC: Int
    let minHotendC: Int
    let maxHotendC: Int
    let nozzleDiameterMm: Double
    let spoolWidthMm: Double
    let filamentLengthM: Int
    let totalSourceScans: Int
    let uids: [UidEntry]
}

struct FilamentItem: Codable, Identifiable, Hashable {
    let id: String
    let category: String
    let subtype: String
    let colorName: String
    let variants: [FilamentVariant]

    var primaryVariant: FilamentVariant? { variants.first }
}

struct LibraryStats: Codable {
    let totalSourceFiles: Int
    let totalValidDumps: Int
    let filamentCount: Int
    let variantCount: Int
    let bundledUidCount: Int
    let primaryBytes: Int
    let extraBytes: Int
}

struct LibraryCatalog: Codable {
    let schemaVersion: Int
    let sourceRepo: String
    let sourceCommit: String
    let generatedAt: String
    let stats: LibraryStats
    let categories: [String]
    let filaments: [FilamentItem]
}

@MainActor
final class LibraryStore: ObservableObject {
    @Published private(set) var catalog: LibraryCatalog?
    @Published private(set) var loadError: String?
    @Published var favorites: Set<String> = []

    private var primaryData: Data?
    private var extraData: Data?
    private let favoritesKey = "bambu-rfid.favorites.v1"

    init() {
        if let saved = UserDefaults.standard.array(forKey: favoritesKey) as? [String] {
            favorites = Set(saved)
        }
        load()
    }

    func load() {
        do {
            guard let url = Bundle.main.url(forResource: "catalog", withExtension: "json", subdirectory: "library")
                ?? Bundle.main.url(forResource: "catalog", withExtension: "json") else {
                loadError = "Bundled library/catalog.json not found in app resources."
                return
            }
            let data = try Data(contentsOf: url)
            catalog = try JSONDecoder().decode(LibraryCatalog.self, from: data)
            loadError = nil
        } catch {
            loadError = error.localizedDescription
        }
    }

    func dumpBytes(for entry: UidEntry) throws -> Data {
        let size = 1024
        if entry.store == "primary" {
            if primaryData == nil {
                guard let url = Bundle.main.url(forResource: "dumps", withExtension: "bin", subdirectory: "library")
                    ?? Bundle.main.url(forResource: "dumps", withExtension: "bin") else {
                    throw NSError(domain: "LibraryStore", code: 1, userInfo: [NSLocalizedDescriptionKey: "Missing dumps.bin"])
                }
                primaryData = try Data(contentsOf: url)
            }
            guard let data = primaryData else { throw NSError(domain: "LibraryStore", code: 2) }
            let start = entry.index * size
            guard start + size <= data.count else { throw NSError(domain: "LibraryStore", code: 3) }
            return Data(data[start..<(start + size)])
        } else {
            if extraData == nil {
                guard let url = Bundle.main.url(forResource: "dumps-extra", withExtension: "bin", subdirectory: "library")
                    ?? Bundle.main.url(forResource: "dumps-extra", withExtension: "bin") else {
                    throw NSError(domain: "LibraryStore", code: 4, userInfo: [NSLocalizedDescriptionKey: "Missing dumps-extra.bin"])
                }
                extraData = try Data(contentsOf: url)
            }
            guard let data = extraData else { throw NSError(domain: "LibraryStore", code: 5) }
            let start = entry.index * size
            guard start + size <= data.count else { throw NSError(domain: "LibraryStore", code: 6) }
            return Data(data[start..<(start + size)])
        }
    }

    func toggleFavorite(_ id: String) {
        if favorites.contains(id) {
            favorites.remove(id)
        } else {
            favorites.insert(id)
        }
        UserDefaults.standard.set(Array(favorites), forKey: favoritesKey)
    }
}

extension Color {
    init(hex: String, alpha: Double = 1.0) {
        let clean = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
        var value: UInt64 = 0
        Scanner(string: clean).scanHexInt64(&value)
        let r = Double((value >> 16) & 0xFF) / 255.0
        let g = Double((value >> 8) & 0xFF) / 255.0
        let b = Double(value & 0xFF) / 255.0
        self.init(.sRGB, red: r, green: g, blue: b, opacity: alpha)
    }
}
