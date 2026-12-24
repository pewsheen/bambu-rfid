import SwiftUI

struct ScanTagSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    let onMatchLibrary: (String, String) -> Void

    @State private var result: TagInspectionResult?
    @State private var errorMsg: String?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Button {
                        Task {
                            errorMsg = nil
                            do {
                                result = try await chameleon.detectTag()
                            } catch {
                                errorMsg = error.localizedDescription
                            }
                        }
                    } label: {
                        HStack {
                            if chameleon.isBusy { ProgressView() }
                            Label("Identify Placed Tag", systemImage: "wave.3.right.circle.fill")
                        }
                    }
                    .disabled(!chameleon.isConnected || chameleon.isBusy)

                    Text("Place any magic tag or Bambu spool tag flat on the LED side of your Chameleon Ultra.")
                        .font(.footnote)
                        .foregroundStyle(.secondary)
                }

                if let errorMsg {
                    Section {
                        Text(errorMsg).foregroundStyle(.red).font(.footnote)
                    }
                }

                if let r = result {
                    Section("Detected Tag") {
                        LabeledContent("UID", value: r.uid)
                        LabeledContent("ATQA / SAK", value: "\(r.atqa) / \(r.sak)")
                        LabeledContent("Gen1a / UFUID", value: r.gen1aUnlocked ? "Unlocked (0x40)" : "No")
                        LabeledContent("Sector 0 Key", value: r.bambuKeySector0 ? "Bambu HKDF" : r.defaultKeySector0 ? "Default FF..FF" : "Locked / Other")
                        Text(r.summary).font(.footnote)
                    }

                    if let meta = r.bambuMeta {
                        Section("Bambu Filament") {
                            LabeledContent("Type", value: meta.detailedType.isEmpty ? meta.filamentType : meta.detailedType)
                            LabeledContent("Variant", value: meta.variantId)
                            LabeledContent("Weight", value: "\(meta.weightGrams) g")
                            Button("Open in Library") {
                                onMatchLibrary(meta.variantId, r.uid)
                                dismiss()
                            }
                        }
                    }
                }
            }
            .navigationTitle("Scan Tag")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
        }
    }
}
