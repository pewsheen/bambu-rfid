import SwiftUI

enum iOSWriteMode: String, CaseIterable, Identifiable {
    case fuidGen2 = "FUID / Gen2"
    case gen1aUfuid = "UFUID / Gen1a"
    case emuSlot = "Emulator Slot"
    var id: String { rawValue }
}

struct FilamentDetailView: View {
    @EnvironmentObject private var library: LibraryStore
    @EnvironmentObject private var chameleon: ChameleonBLEClient

    let filament: FilamentItem
    let onOpenConnection: () -> Void
    let onOpenScan: () -> Void

    @State private var variantIndex = 0
    @State private var uidIndex = 0
    @State private var writeMode: iOSWriteMode = .fuidGen2
    @State private var sealAfterWrite = true
    @State private var confirmSeal = false
    @State private var emuSlot = 0
    @State private var autoRotate3D = true
    @State private var show3DFullscreen = false
    @State private var showSealConfirmAlert = false
    @State private var activeDump: Data?
    @State private var activeMeta: ParsedBambuMeta?
    @State private var statusMessage: String?

    private var variant: FilamentVariant? {
        guard !filament.variants.isEmpty else { return nil }
        return filament.variants[min(variantIndex, filament.variants.count - 1)]
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                // Live SceneKit 3D Filament Spool
                ZStack(alignment: .topTrailing) {
                    if !show3DFullscreen {
                        SpoolSceneView(
                            colors: variant?.colors ?? ["#00AE42"],
                            alpha: variant?.alpha ?? 255,
                            subtype: filament.subtype,
                            variantId: activeMeta?.variantId ?? variant?.variantId ?? "",
                            weightGrams: activeMeta?.weightGrams ?? variant?.weightGrams ?? 1000,
                            autoRotate: autoRotate3D
                        )
                        .frame(height: 240)
                        .background(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .fill(Color(.secondarySystemGroupedBackground))
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                    }

                    HStack(spacing: 6) {
                        Button { autoRotate3D.toggle() } label: {
                            Image(systemName: autoRotate3D ? "pause.fill" : "play.fill")
                                .font(.caption.bold())
                                .padding(8)
                                .background(.ultraThinMaterial, in: Circle())
                        }
                        Button { show3DFullscreen = true } label: {
                            Label("3D View", systemImage: "view.3d")
                                .font(.caption.bold())
                                .padding(.horizontal, 10)
                                .padding(.vertical, 7)
                                .background(.ultraThinMaterial, in: Capsule())
                        }
                    }
                    .padding(10)
                }

                // Header Identity
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(filament.category) · \(filament.subtype)")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(Color(hex: "#00A23B"))
                        .textCase(.uppercase)
                    Text(filament.colorName)
                        .font(.title2.bold())
                    if let meta = activeMeta {
                        HStack(spacing: 6) {
                            badge(meta.variantId)
                            badge(meta.materialId)
                            ForEach(meta.colors, id: \.self) { badge($0) }
                        }
                    }
                }

                // Variant & UID Pickers
                if let v = variant {
                    VStack(alignment: .leading, spacing: 8) {
                        if filament.variants.count > 1 {
                            Picker("Variant", selection: $variantIndex) {
                                ForEach(filament.variants.indices, id: \.self) { idx in
                                    let opt = filament.variants[idx]
                                    Text("\(opt.variantId) · \(opt.weightGrams)g · \(opt.uids.count) UID").tag(idx)
                                }
                            }
                            .pickerStyle(.menu)
                        }

                        Picker("Tag UID", selection: $uidIndex) {
                            ForEach(v.uids.indices, id: \.self) { idx in
                                let u = v.uids[idx]
                                Text("\(u.uid) — \(BambuRFID.formatDate(u.productionDate))").tag(idx)
                            }
                        }
                        .pickerStyle(.menu)
                    }
                    .padding(12)
                    .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 12))
                }

                // Specs Grid
                if let meta = activeMeta {
                    LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                        specCard("Hotend", "\(meta.minHotendC)–\(meta.maxHotendC) °C")
                        specCard("Bed", "\(meta.bedTempC) °C")
                        specCard("Drying", meta.dryingTempC > 0 ? "\(meta.dryingTempC) °C / \(meta.dryingTimeH)h" : "None")
                        specCard("Weight", "\(meta.weightGrams) g")
                    }

                    // Verification badges
                    HStack(spacing: 6) {
                        verifyBadge("BCC", ok: meta.bccValid)
                        verifyBadge("ACL", ok: meta.aclValid)
                        verifyBadge("HKDF", ok: meta.keysMatchKdf)
                        verifyBadge("RSA", ok: meta.signaturePresent)
                    }
                }

                // Write Controls
                VStack(alignment: .leading, spacing: 12) {
                    Picker("Write Target", selection: $writeMode) {
                        ForEach(iOSWriteMode.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)

                    if writeMode == .gen1aUfuid {
                        Toggle("Seal UFUID after 64/64 verify (required for AMS)", isOn: $sealAfterWrite)
                            .font(.subheadline)
                        if sealAfterWrite {
                            Toggle("I understand sealing is irreversible", isOn: $confirmSeal)
                                .font(.footnote)
                                .tint(.orange)
                        }
                    } else if writeMode == .emuSlot {
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4), spacing: 6) {
                            ForEach(0..<8, id: \.self) { slot in
                                Button("Slot \(slot + 1)") { emuSlot = slot }
                                    .font(.caption.weight(.semibold))
                                    .frame(maxWidth: .infinity)
                                    .padding(.vertical, 8)
                                    .background(emuSlot == slot ? Color(hex: "#00A23B").opacity(0.16) : Color(.tertiarySystemFill), in: RoundedRectangle(cornerRadius: 8))
                                    .foregroundStyle(emuSlot == slot ? Color(hex: "#00A23B") : .primary)
                            }
                        }
                    }

                    HStack(spacing: 10) {
                        if writeMode != .emuSlot {
                            Button(action: onOpenScan) {
                                Label("Detect", systemImage: "wave.3.right")
                                    .frame(maxWidth: .infinity)
                            }
                            .buttonStyle(.bordered)
                            .disabled(!chameleon.isConnected || chameleon.isBusy)
                        }

                        Button {
                            Task { await performWrite() }
                        } label: {
                            Label(
                                writeMode == .emuSlot ? "Load Slot \(emuSlot + 1)" : "Write & Verify",
                                systemImage: writeMode == .emuSlot ? "dot.radiowaves.left.and.right" : "bolt.fill"
                            )
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(hex: "#00A23B"))
                        .disabled(!canWrite)
                    }

                    if !chameleon.isConnected {
                        Button("Connect Chameleon Ultra (Bluetooth LE)", action: onOpenConnection)
                            .font(.footnote.weight(.semibold))
                            .frame(maxWidth: .infinity)
                    }

                    if let progress = chameleon.progress {
                        VStack(alignment: .leading, spacing: 4) {
                            ProgressView(value: progress)
                                .tint(Color(hex: "#00A23B"))
                            Text(chameleon.progressLabel)
                                .font(.caption.monospaced())
                                .foregroundStyle(.secondary)
                        }
                    }

                    if let statusMessage {
                        Text(statusMessage)
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }

                    if writeMode == .gen1aUfuid && chameleon.isConnected {
                        Button("Seal Placed UFUID Tag Only…", role: .destructive) {
                            showSealConfirmAlert = true
                        }
                        .font(.footnote.weight(.semibold))
                    }
                }
                .padding(14)
                .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 14))

                // Activity Log
                if !chameleon.logs.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text("Activity Log").font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                            Spacer()
                            Button("Clear") { chameleon.clearLogs() }.font(.caption)
                        }
                        ForEach(chameleon.logs.suffix(12)) { line in
                            Text("[\(line.time)] \(line.message)")
                                .font(.caption2.monospaced())
                                .foregroundStyle(colorForLog(line.level))
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(hex: "#14191C"), in: RoundedRectangle(cornerRadius: 12))
                }
            }
            .padding(16)
        }
        .background(Color(.systemGroupedBackground))
        .navigationTitle(filament.colorName)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let dump = activeDump, let meta = activeMeta {
                ToolbarItem(placement: .primaryAction) {
                    ShareLink(
                        item: BambuRFID.exportFlipperNFC(dump),
                        preview: SharePreview("hf-mf-\(meta.uid).nfc")
                    ) {
                        Label("Export .nfc", systemImage: "square.and.arrow.up")
                    }
                }
            }
        }
        .fullScreenCover(isPresented: $show3DFullscreen) {
            Spool3DFullscreenView(
                title: filament.colorName,
                subtitle: "\(filament.category) · \(filament.subtype)",
                colors: variant?.colors ?? ["#00AE42"],
                alpha: variant?.alpha ?? 255,
                subtype: filament.subtype,
                variantId: activeMeta?.variantId ?? "",
                weightGrams: activeMeta?.weightGrams ?? 1000
            )
        }
        .alert("Seal UFUID Tag?", isPresented: $showSealConfirmAlert) {
            Button("Cancel", role: .cancel) {}
            Button("Seal Permanently", role: .destructive) {
                Task { try? await chameleon.sealUfuidOnly() }
            }
        } message: {
            Text("Sealing permanently locks the UID and disables the Gen1a magic backdoor so Bambu AMS accepts the tag. This cannot be undone.")
        }
        .task(id: "\(filament.id)-\(variantIndex)-\(uidIndex)") {
            reloadActiveDump()
        }
        .onChange(of: filament.id) { _, _ in
            variantIndex = 0
            uidIndex = 0
        }
    }

    private var canWrite: Bool {
        chameleon.isConnected &&
        !chameleon.isBusy &&
        activeDump != nil &&
        (activeMeta?.validationIssues.isEmpty ?? false) &&
        (writeMode != .gen1aUfuid || !sealAfterWrite || confirmSeal)
    }

    private func reloadActiveDump() {
        guard let v = variant, !v.uids.isEmpty else {
            activeDump = nil
            activeMeta = nil
            return
        }
        let u = v.uids[min(uidIndex, v.uids.count - 1)]
        do {
            let data = try library.dumpBytes(for: u)
            activeDump = data
            activeMeta = BambuRFID.parseAndVerify(data)
        } catch {
            activeDump = nil
            activeMeta = nil
            statusMessage = error.localizedDescription
        }
    }

    private func performWrite() async {
        guard let dump = activeDump else { return }
        statusMessage = nil
        do {
            switch writeMode {
            case .fuidGen2:
                try await chameleon.writeFuidOrGen2(dump: dump)
                statusMessage = "Success — verified 64/64 blocks."
            case .gen1aUfuid:
                try await chameleon.writeGen1aOrUfuid(dump: dump, sealAfterWrite: sealAfterWrite)
                statusMessage = sealAfterWrite ? "Write, verify & seal finished." : "Write & verify finished."
            case .emuSlot:
                try await chameleon.emulateInSlot(slot: emuSlot, dump: dump, nickname: "\(filament.subtype) \(filament.colorName)")
                statusMessage = "Loaded into Chameleon Ultra Slot \(emuSlot + 1)."
            }
        } catch {
            chameleon.log(.error, error.localizedDescription)
            statusMessage = error.localizedDescription
        }
    }

    private func badge(_ text: String) -> some View {
        Text(text)
            .font(.caption2.monospaced().weight(.medium))
            .padding(.horizontal, 6)
            .padding(.vertical, 3)
            .background(Color(.secondarySystemFill), in: RoundedRectangle(cornerRadius: 6))
    }

    private func specCard(_ label: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(label).font(.caption2).foregroundStyle(.secondary)
            Text(value).font(.subheadline.weight(.semibold))
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(10)
        .background(Color(.secondarySystemGroupedBackground), in: RoundedRectangle(cornerRadius: 10))
    }

    private func verifyBadge(_ label: String, ok: Bool) -> some View {
        Label(label, systemImage: ok ? "checkmark.circle.fill" : "xmark.circle.fill")
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 7)
            .padding(.vertical, 4)
            .background((ok ? Color(hex: "#00A23B") : Color.red).opacity(0.14), in: RoundedRectangle(cornerRadius: 6))
            .foregroundStyle(ok ? Color(hex: "#00A23B") : Color.red)
    }

    private func colorForLog(_ level: ChameleonLogLine.Level) -> Color {
        switch level {
        case .info: Color(white: 0.85)
        case .success: .green
        case .warn: .yellow
        case .error: .red
        }
    }
}
