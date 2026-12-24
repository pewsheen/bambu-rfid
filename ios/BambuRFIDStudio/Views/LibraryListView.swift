import SwiftUI

struct LibraryListView: View {
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    @Binding var selectedFilament: FilamentItem?
    let onOpenConnection: () -> Void
    let onOpenScan: () -> Void

    @State private var searchText = ""
    @State private var selectedCategory = "ALL"
    @State private var onlyFavorites = false

    private var filtered: [FilamentItem] {
        guard let catalog = library.catalog else { return [] }
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return catalog.filaments.filter { f in
            if onlyFavorites && !library.favorites.contains(f.id) { return false }
            if selectedCategory != "ALL" && f.category != selectedCategory { return false }
            guard !q.isEmpty else { return true }
            if f.colorName.lowercased().contains(q) || f.subtype.lowercased().contains(q) || f.category.lowercased().contains(q) {
                return true
            }
            return f.variants.contains { v in
                v.variantId.lowercased().contains(q) ||
                v.materialId.lowercased().contains(q) ||
                v.colorHex.lowercased().contains(q) ||
                v.uids.contains { $0.uid.lowercased().contains(q) }
            }
        }
    }

    var body: some View {
        Group {
            if let error = library.loadError {
                ContentUnavailableView("Library Error", systemImage: "exclamationmark.triangle", description: Text(error))
            } else if let catalog = library.catalog {
                VStack(spacing: 0) {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            categoryChip("ALL", title: "All", count: catalog.stats.filamentCount)
                            ForEach(catalog.categories, id: \.self) { cat in
                                let count = catalog.filaments.filter { $0.category == cat }.count
                                categoryChip(cat, title: cat, count: count)
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, 8)
                    }

                    List(filtered, selection: $selectedFilament) { item in
                        FilamentRow(
                            item: item,
                            isFavorite: library.favorites.contains(item.id),
                            onToggleFav: { library.toggleFavorite(item.id) }
                        )
                        .tag(item)
                        .onTapGesture { selectedFilament = item }
                    }
                    .listStyle(.plain)
                }
            } else {
                ProgressView("Loading Bambu RFID Library…")
            }
        }
        .navigationTitle("Bambu RFID")
        .searchable(text: $searchText, prompt: "Color, type, variant, or UID")
        .toolbar {
            ToolbarItem(placement: .topBarLeading) {
                Button(action: onOpenConnection) {
                    Label(
                        chameleon.isConnected ? (chameleon.batteryLevel.map { "BLE \($0)%" } ?? "Connected") : "Connect",
                        systemImage: chameleon.isConnected ? "dot.radiowaves.left.and.right" : "antenna.radiowaves.left.and.right"
                    )
                }
                .tint(chameleon.isConnected ? Color(hex: "#00A23B") : nil)
            }
            ToolbarItem(placement: .primaryAction) {
                Button(action: onOpenScan) {
                    Label("Scan Tag", systemImage: "wave.3.right.circle")
                }
            }
            ToolbarItem(placement: .primaryAction) {
                Button { onlyFavorites.toggle() } label: {
                    Label("Favorites", systemImage: onlyFavorites ? "star.fill" : "star")
                }
                .tint(onlyFavorites ? .yellow : nil)
            }
        }
    }

    private func categoryChip(_ value: String, title: String, count: Int) -> some View {
        let active = selectedCategory == value
        return Button {
            selectedCategory = value
        } label: {
            HStack(spacing: 4) {
                Text(title).fontWeight(.medium)
                Text("\(count)").font(.caption2).opacity(0.75)
            }
            .font(.subheadline)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(active ? Color.primary : Color(.secondarySystemFill), in: Capsule())
            .foregroundStyle(active ? Color(.systemBackground) : Color.primary)
        }
        .buttonStyle(.plain)
    }
}

private struct FilamentRow: View {
    let item: FilamentItem
    let isFavorite: Bool
    let onToggleFav: () -> Void

    var body: some View {
        let primary = item.primaryVariant
        let colors = primary?.colors ?? ["#888888"]
        HStack(spacing: 12) {
            ZStack {
                if colors.count >= 2 {
                    Circle().fill(
                        LinearGradient(
                            colors: [Color(hex: colors[0]), Color(hex: colors[1])],
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    )
                } else {
                    Circle().fill(Color(hex: colors[0], alpha: Double(primary?.alpha ?? 255) / 255.0))
                }
                Circle().strokeBorder(Color.primary.opacity(0.18), lineWidth: 2)
                Circle().fill(Color(.systemBackground)).frame(width: 14, height: 14)
                Circle().strokeBorder(Color.primary.opacity(0.22), lineWidth: 1.5).frame(width: 14, height: 14)
            }
            .frame(width: 38, height: 38)

            VStack(alignment: .leading, spacing: 2) {
                Text(item.subtype)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .textCase(.uppercase)
                Text(item.colorName)
                    .font(.body.weight(.semibold))
                if let p = primary {
                    Text("\(p.colorHex) · \(p.weightGrams >= 1000 ? "1kg" : "\(p.weightGrams)g") · \(p.variantId)")
                        .font(.caption.monospaced())
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            Button(action: onToggleFav) {
                Image(systemName: isFavorite ? "star.fill" : "star")
                    .foregroundStyle(isFavorite ? .yellow : .secondary)
            }
            .buttonStyle(.borderless)
        }
        .padding(.vertical, 3)
    }
}
