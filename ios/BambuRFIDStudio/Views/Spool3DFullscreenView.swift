import SwiftUI

struct Spool3DFullscreenView: View {
    @Environment(\.dismiss) private var dismiss

    let title: String
    let subtitle: String
    let colors: [String]
    let alpha: Int
    let subtype: String
    let variantId: String
    let weightGrams: Int

    @State private var autoRotate = false

    var body: some View {
        ZStack(alignment: .top) {
            LinearGradient(
                colors: [Color(.systemBackground), Color(.secondarySystemBackground)],
                startPoint: .top,
                endPoint: .bottom
            )
            .ignoresSafeArea()

            SpoolSceneView(
                colors: colors,
                alpha: alpha,
                subtype: subtype,
                variantId: variantId,
                weightGrams: weightGrams,
                autoRotate: autoRotate,
                allowZoom: true
            )
            .ignoresSafeArea()

            VStack {
                HStack(alignment: .center) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(subtitle)
                            .font(.caption.weight(.semibold))
                            .foregroundStyle(Color(hex: "#00A23B"))
                            .textCase(.uppercase)
                        Text(title)
                            .font(.title3.bold())
                    }
                    Spacer()
                    Button { autoRotate.toggle() } label: {
                        Image(systemName: autoRotate ? "pause.fill" : "play.fill")
                            .padding(10)
                            .background(.ultraThinMaterial, in: Circle())
                    }
                    Button { dismiss() } label: {
                        Image(systemName: "xmark")
                            .font(.body.weight(.semibold))
                            .padding(10)
                            .background(.ultraThinMaterial, in: Circle())
                    }
                }
                .padding()

                Spacer()

                Text("Drag freely (360°+) · Pinch to zoom · Double-tap to reset")
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: Capsule())
                    .padding(.bottom, 24)
            }
        }
    }
}
