import SwiftUI

@main
struct BambuRFIDStudioApp: App {
    @StateObject private var library = LibraryStore()
    @StateObject private var chameleon = ChameleonBLEClient()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(library)
                .environmentObject(chameleon)
        }
    }
}
