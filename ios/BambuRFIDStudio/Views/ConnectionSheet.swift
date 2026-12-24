import SwiftUI

struct ConnectionSheet: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    var body: some View {
        NavigationStack {
            List {
                if chameleon.isConnected {
                    Section("Connected Device") {
                        LabeledContent("Device", value: chameleon.connectedName ?? "Chameleon Ultra")
                        if let fw = chameleon.firmwareVersion {
                            LabeledContent("Firmware", value: fw)
                        }
                        if let bat = chameleon.batteryLevel {
                            LabeledContent("Battery", value: "\(bat)%")
                        }
                        if let slot = chameleon.activeSlot {
                            LabeledContent("Active Slot", value: "Slot \(slot + 1)")
                        }
                        Button("Disconnect", role: .destructive) {
                            chameleon.disconnect()
                        }
                    }
                } else {
                    Section {
                        if !chameleon.bluetoothReady {
                            Label("Waiting for Bluetooth to turn on…", systemImage: "antenna.radiowaves.left.and.right.slash")
                                .foregroundStyle(.secondary)
                        } else if chameleon.isScanning {
                            HStack {
                                ProgressView()
                                Text("Scanning for Chameleon Ultra…")
                            }
                        } else {
                            Button("Scan for Devices") {
                                chameleon.startScan()
                            }
                        }
                    }

                    Section("Nearby Devices") {
                        if chameleon.discovered.isEmpty {
                            Text("Keep your Chameleon Ultra awake near your iPhone.")
                                .font(.footnote)
                                .foregroundStyle(.secondary)
                        } else {
                            ForEach(chameleon.discovered) { item in
                                Button {
                                    chameleon.connect(to: item)
                                } label: {
                                    HStack {
                                        VStack(alignment: .leading) {
                                            Text(item.name).font(.headline)
                                            Text("Signal: \(item.rssi) dBm").font(.caption).foregroundStyle(.secondary)
                                        }
                                        Spacer()
                                        Text("Connect").font(.subheadline.weight(.semibold)).foregroundStyle(Color(hex: "#00A23B"))
                                    }
                                }
                            }
                        }
                    }
                }
            }
            .navigationTitle("Chameleon Ultra")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") { dismiss() }
                }
            }
            .onAppear {
                if !chameleon.isConnected && chameleon.bluetoothReady {
                    chameleon.startScan()
                }
            }
            .onDisappear {
                chameleon.stopScan()
            }
        }
    }
}
