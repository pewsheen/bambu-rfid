import SwiftUI

/// Adaptive root layout designed for standard iPhones, iPads, and iPhone Duo.
/// - Folded iPhone Duo outer display (466×678 pt, compact width): single NavigationStack.
/// - Unfolded iPhone Duo inner display (890×626 / 951×669 pt, regular width): dual-pane split
///   keeping selection & Bluetooth connection state continuous across fold/unfold transitions.
/// - On iOS 27.1+ (Xcode 27.1), uses ArrangementView(.split) and vertical toolbar prioritization
///   so controls stay clear of the hinge crease and adapt smoothly to Duo's asymmetric safe areas.
struct RootView: View {
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    @State private var selectedFilament: FilamentItem?
    @State private var showConnection = false
    @State private var showScan = false

    var body: some View {
        Group {
            #if compiler(>=6.4) && canImport(SwiftUI, _version: 8.1) && !targetEnvironment(macCatalyst)
            if #available(iOS 27.1, *) {
                duoArrangementShell
            } else {
                standardSplitShell
            }
            #else
            standardSplitShell
            #endif
        }
        .sheet(isPresented: $showConnection) {
            ConnectionSheet()
        }
        .sheet(isPresented: $showScan) {
            ScanTagSheet { variantId, uid in
                if let match = library.catalog?.filaments.first(where: { f in
                    f.variants.contains { v in v.variantId == variantId || v.uids.contains { $0.uid == uid } }
                }) {
                    selectedFilament = match
                }
            }
        }
        .onAppear {
            if selectedFilament == nil {
                selectedFilament = library.catalog?.filaments.first {
                    $0.subtype == "PLA Basic" && $0.colorName == "Bambu Green"
                } ?? library.catalog?.filaments.first
            }
        }
    }

    private var standardSplitShell: some View {
        NavigationSplitView {
            LibraryListView(
                selectedFilament: $selectedFilament,
                onOpenConnection: { showConnection = true },
                onOpenScan: { showScan = true }
            )
        } detail: {
            detailContainer
        }
        .navigationSplitViewStyle(.balanced)
    }

    #if compiler(>=6.4) && canImport(SwiftUI, _version: 8.1) && !targetEnvironment(macCatalyst)
    @available(iOS 27.1, *)
    private var duoArrangementShell: some View {
        ArrangementView {
            NavigationStack {
                LibraryListView(
                    selectedFilament: $selectedFilament,
                    onOpenConnection: { showConnection = true },
                    onOpenScan: { showScan = true }
                )
            }
            .splitArrangementLayoutRatio(0.46)
        } secondary: {
            NavigationStack {
                detailContainer
            }
        }
        .arrangementViewStyle(.split.axes([.horizontal, .vertical]))
        .toolbarVerticalBehavior(.automatic)
    }
    #endif

    @ViewBuilder
    private var detailContainer: some View {
        if let filament = selectedFilament {
            FilamentDetailView(
                filament: filament,
                onOpenConnection: { showConnection = true },
                onOpenScan: { showScan = true }
            )
        } else {
            ContentUnavailableView(
                "Select a Filament",
                systemImage: "circle.dotted.circle",
                description: Text("Choose any Bambu filament from the library to preview its 3D spool and write or emulate an RFID tag.")
            )
        }
    }
}
