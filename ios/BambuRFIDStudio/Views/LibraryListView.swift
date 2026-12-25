import SwiftUI

struct LibraryListView: View {
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    @Binding var selectedFilament: FilamentItem?
    let onOpenConnection: () -> Void
    let onOpenScan: () -> Void

    @State private var searchText = ""
    @State private var selectedCategory = "ALL"
    @State private var selectedSubtype = "ALL"
    @State private var onlyFavorites = false

    private struct SubtypeOption: Identifiable {
        var id: String { subtype }
        let subtype: String
        let label: String
        let count: Int
    }

    private var availableSubtypes: [SubtypeOption] {
        guard let catalog = library.catalog, selectedCategory != "ALL" else { return [] }
        var counts: [String: Int] = [:]
        for item in catalog.filaments where item.category == selectedCategory {
            if onlyFavorites && !library.favorites.contains(item.id) { continue }
            counts[item.subtype, default: 0] += 1
        }
        return counts
            .map { SubtypeOption(subtype: $0.key, label: Self.shortSubtypeLabel(category: selectedCategory, subtype: $0.key), count: $0.value) }
            .sorted { $0.label.localizedCaseInsensitiveCompare($1.label) == .orderedAscending }
    }

    private var categoryCounts: [String: Int] {
        guard let catalog = library.catalog else { return [:] }
        var counts: [String: Int] = [:]
        for item in catalog.filaments {
            if onlyFavorites && !library.favorites.contains(item.id) { continue }
            counts[item.category, default: 0] += 1
        }
        return counts
    }

    private var allDisplayCount: Int {
        guard let catalog = library.catalog else { return 0 }
        return onlyFavorites ? catalog.filaments.filter { library.favorites.contains($0.id) }.count : catalog.stats.filamentCount
    }

    private var hasActiveFilters: Bool {
        selectedCategory != "ALL" || selectedSubtype != "ALL" || onlyFavorites || !searchText.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    private var filtered: [FilamentItem] {
        guard let catalog = library.catalog else { return [] }
        let q = searchText.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        return catalog.filaments.filter { f in
            if onlyFavorites && !library.favorites.contains(f.id) { return false }
            if selectedCategory != "ALL" && f.category != selectedCategory { return false }
            if selectedSubtype != "ALL" && f.subtype != selectedSubtype { return false }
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
                    // Layer 1: Material Category (e.g. PLA, PETG, ABS)
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            categoryChip("ALL", title: "All", count: allDisplayCount)
                            ForEach(catalog.categories, id: \.self) { cat in
                                let count = categoryCounts[cat] ?? 0
                                if !onlyFavorites || count > 0 || selectedCategory == cat {
                                    categoryChip(cat, title: cat, count: count)
                                }
                            }
                        }
                        .padding(.horizontal, 16)
                        .padding(.top, 8)
                        .padding(.bottom, availableSubtypes.count > 1 ? 6 : 8)
                    }

                    // Layer 2: Subtype within selected category (e.g. PETG > Matte)
                    if availableSubtypes.count > 1 {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 6) {
                                subtypeChip("ALL", title: "All \(selectedCategory)", count: categoryCounts[selectedCategory] ?? 0)
                                ForEach(availableSubtypes) { option in
                                    subtypeChip(option.subtype, title: option.label, count: option.count)
                                }
                            }
                            .padding(.horizontal, 16)
                            .padding(.bottom, 8)
                        }
                        .transition(.opacity.combined(with: .move(edge: .top)))
                    }

                    // Breadcrumb path showing active layer filter
                    if selectedCategory != "ALL" || onlyFavorites {
                        filterBreadcrumb
                            .padding(.horizontal, 16)
                            .padding(.bottom, 6)
                            .transition(.opacity)
                    }

                    Divider()

                    if filtered.isEmpty {
                        ContentUnavailableView {
                            Label("No Matching Filaments", systemImage: "line.3.horizontal.decrease.circle")
                        } description: {
                            Text("Try a different material layer or clear your active filters.")
                        } actions: {
                            if hasActiveFilters {
                                Button("Clear Filters") {
                                    clearFilters()
                                }
                                .buttonStyle(.bordered)
                            }
                        }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                    } else {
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
                }
                .animation(.snappy(duration: 0.2), value: selectedCategory)
                .animation(.snappy(duration: 0.2), value: selectedSubtype)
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
                Button {
                    onlyFavorites.toggle()
                    if selectedCategory != "ALL" && selectedSubtype != "ALL" {
                        let stillExists = availableSubtypes.contains { $0.subtype == selectedSubtype }
                        if !stillExists { selectedSubtype = "ALL" }
                    }
                } label: {
                    Label("Favorites", systemImage: onlyFavorites ? "star.fill" : "star")
                }
                .tint(onlyFavorites ? .yellow : nil)
            }
        }
    }

    private var filterBreadcrumb: some View {
        HStack(spacing: 4) {
            Button("All") {
                selectedCategory = "ALL"
                selectedSubtype = "ALL"
            }
            .foregroundStyle(.secondary)

            if selectedCategory != "ALL" {
                Image(systemName: "chevron.right")
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(.tertiary)

                Button(selectedCategory) {
                    selectedSubtype = "ALL"
                }
                .fontWeight(selectedSubtype == "ALL" ? .semibold : .regular)
                .foregroundStyle(selectedSubtype == "ALL" ? Color.primary : Color.secondary)
            }

            if selectedSubtype != "ALL" {
                Image(systemName: "chevron.right")
                    .font(.system(size: 9, weight: .semibold))
                    .foregroundStyle(.tertiary)

                Text(Self.shortSubtypeLabel(category: selectedCategory, subtype: selectedSubtype))
                    .fontWeight(.semibold)
                    .foregroundStyle(Color(hex: "#00A23B"))
                    .lineLimit(1)
            }

            if onlyFavorites {
                Text(selectedCategory != "ALL" ? "· ★" : "Favorites")
                    .foregroundStyle(.yellow)
            }

            Spacer(minLength: 6)

            Text("\(filtered.count)")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.secondary)

            if selectedCategory != "ALL" || onlyFavorites {
                Button("Reset") {
                    clearFilters()
                }
                .font(.caption.weight(.medium))
                .foregroundStyle(Color(hex: "#00A23B"))
                .padding(.leading, 4)
            }
        }
        .font(.caption)
        .buttonStyle(.plain)
    }

    private func categoryChip(_ value: String, title: String, count: Int) -> some View {
        let active = selectedCategory == value
        return Button {
            if selectedCategory != value {
                selectedCategory = value
                selectedSubtype = "ALL"
            }
        } label: {
            HStack(spacing: 4) {
                Text(title).fontWeight(.medium)
                Text("\(count)").font(.caption2.monospacedDigit()).opacity(0.75)
            }
            .font(.subheadline)
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(active ? Color.primary : Color(.secondarySystemFill), in: Capsule())
            .foregroundStyle(active ? Color(.systemBackground) : Color.primary)
        }
        .buttonStyle(.plain)
    }

    private func subtypeChip(_ value: String, title: String, count: Int) -> some View {
        let active = selectedSubtype == value
        let accent = Color(hex: "#00A23B")
        return Button {
            selectedSubtype = (value != "ALL" && selectedSubtype == value) ? "ALL" : value
        } label: {
            HStack(spacing: 4) {
                Text(title).fontWeight(active ? .semibold : .medium)
                Text("\(count)").font(.caption2.monospacedDigit()).opacity(0.72)
            }
            .font(.caption)
            .padding(.horizontal, 10)
            .padding(.vertical, 5)
            .background(active ? accent.opacity(0.16) : Color(.secondarySystemFill).opacity(0.75), in: Capsule())
            .overlay(
                Capsule().strokeBorder(active ? accent.opacity(0.35) : Color.clear, lineWidth: 1)
            )
            .foregroundStyle(active ? accent : Color.primary)
        }
        .buttonStyle(.plain)
    }

    private func clearFilters() {
        selectedCategory = "ALL"
        selectedSubtype = "ALL"
        onlyFavorites = false
        searchText = ""
    }

    private static func shortSubtypeLabel(category: String, subtype: String) -> String {
        if subtype.hasPrefix("Support for ") {
            return String(subtype.dropFirst("Support for ".count))
        }
        if subtype == category {
            return "Standard"
        }
        if subtype.hasPrefix("\(category) ") {
            let trimmed = String(subtype.dropFirst(category.count + 1))
            return trimmed.hasPrefix("for ") ? String(trimmed.dropFirst(4)) : trimmed
        }
        if subtype.hasPrefix("\(category)-") {
            return String(subtype.dropFirst(category.count + 1))
        }
        return subtype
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
