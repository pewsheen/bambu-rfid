import SceneKit
import SwiftUI
import UIKit

/// Pure native SceneKit real-time 3D Bambu Lab reusable filament spool.
/// Supports unrestricted quaternion free-orbit (360° / 720°+ end-over-end past poles with no gimbal lock),
/// smooth inertia, pinch zoom, double-tap reset, and finish shaders (Silk, Matte, CF/GF, Sparkle, Translucent, Dual-Color).
struct SpoolSceneView: UIViewRepresentable {
    let colors: [String]
    let alpha: Int
    let subtype: String
    let variantId: String
    let weightGrams: Int
    var autoRotate: Bool = true
    var allowZoom: Bool = true

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> SCNView {
        let view = SCNView()
        view.backgroundColor = .clear
        view.antialiasingMode = .multisampling4X
        view.autoenablesDefaultLighting = false
        view.preferredFramesPerSecond = 60

        let scene = SCNScene()
        view.scene = scene

        // Camera
        let cameraNode = SCNNode()
        cameraNode.camera = SCNCamera()
        cameraNode.camera?.fieldOfView = 35
        cameraNode.position = SCNVector3(0, 0, 3.25)
        scene.rootNode.addChildNode(cameraNode)
        context.coordinator.cameraNode = cameraNode

        // Studio 3-point lighting
        let ambient = SCNNode()
        ambient.light = SCNLight()
        ambient.light?.type = .ambient
        ambient.light?.intensity = 380
        ambient.light?.color = UIColor(white: 0.95, alpha: 1.0)
        scene.rootNode.addChildNode(ambient)

        let key = SCNNode()
        key.light = SCNLight()
        key.light?.type = .directional
        key.light?.intensity = 1100
        key.position = SCNVector3(3.2, 4.0, 4.5)
        key.look(at: SCNVector3Zero)
        scene.rootNode.addChildNode(key)

        let rim = SCNNode()
        rim.light = SCNLight()
        rim.light?.type = .directional
        rim.light?.intensity = 600
        rim.light?.color = UIColor(red: 0.85, green: 0.96, blue: 0.9, alpha: 1.0)
        rim.position = SCNVector3(-3.5, 1.5, -2.5)
        rim.look(at: SCNVector3Zero)
        scene.rootNode.addChildNode(rim)

        let spoolNode = SCNNode()
        spoolNode.simdOrientation = Coordinator.initialOrientation
        scene.rootNode.addChildNode(spoolNode)
        context.coordinator.spoolNode = spoolNode
        context.coordinator.rebuildSpool(
            colors: colors,
            alpha: alpha,
            subtype: subtype,
            variantId: variantId,
            weightGrams: weightGrams
        )

        // Unrestricted quaternion drag rotation (no polar lock)
        let pan = UIPanGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePan(_:)))
        view.addGestureRecognizer(pan)

        if allowZoom {
            let pinch = UIPinchGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handlePinch(_:)))
            view.addGestureRecognizer(pinch)
        }

        let doubleTap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.handleReset))
        doubleTap.numberOfTapsRequired = 2
        view.addGestureRecognizer(doubleTap)

        context.coordinator.setAutoRotate(autoRotate)
        return view
    }

    func updateUIView(_ uiView: SCNView, context: Context) {
        let key = "\(colors.joined(separator: ","))|\(alpha)|\(subtype)|\(variantId)|\(weightGrams)"
        if context.coordinator.lastConfigKey != key {
            context.coordinator.lastConfigKey = key
            context.coordinator.rebuildSpool(
                colors: colors,
                alpha: alpha,
                subtype: subtype,
                variantId: variantId,
                weightGrams: weightGrams
            )
        }
        context.coordinator.setAutoRotate(autoRotate)
    }

    static func dismantleUIView(_ uiView: SCNView, coordinator: Coordinator) {
        coordinator.stopDisplayLink()
    }

    final class Coordinator: NSObject {
        static let initialOrientation =
            simd_quatf(angle: 0.30, axis: SIMD3<Float>(1, 0, 0)) *
            simd_quatf(angle: -0.58, axis: SIMD3<Float>(0, 1, 0))

        weak var spoolNode: SCNNode?
        weak var cameraNode: SCNNode?
        var lastConfigKey = ""

        private var displayLink: CADisplayLink?
        private var autoRotateEnabled = true
        private var isDragging = false
        private var velX: Float = 0
        private var velY: Float = 0
        private var baseZoom: Float = 3.25
        private var currentZoom: Float = 3.25

        func setAutoRotate(_ enabled: Bool) {
            autoRotateEnabled = enabled
            if displayLink == nil {
                let link = CADisplayLink(target: self, selector: #selector(step))
                link.add(to: .main, forMode: .common)
                displayLink = link
            }
        }

        func stopDisplayLink() {
            displayLink?.invalidate()
            displayLink = nil
        }

        @MainActor @objc private func step() {
            guard let node = spoolNode else { return }
            if !isDragging {
                if abs(velX) > 0.0002 || abs(velY) > 0.0002 {
                    let qY = simd_quatf(angle: velY, axis: SIMD3<Float>(0, 1, 0))
                    let qX = simd_quatf(angle: velX, axis: SIMD3<Float>(1, 0, 0))
                    node.simdOrientation = simd_normalize(qY * qX * node.simdOrientation)
                    velX *= 0.93
                    velY *= 0.93
                } else if autoRotateEnabled {
                    let qSpin = simd_quatf(angle: 0.008, axis: SIMD3<Float>(0, 1, 0))
                    node.simdOrientation = simd_normalize(qSpin * node.simdOrientation)
                }
            }
        }

        @MainActor @objc func handlePan(_ gesture: UIPanGestureRecognizer) {
            guard let node = spoolNode, let view = gesture.view else { return }
            let t = gesture.translation(in: view)
            let sens: Float = 0.011
            switch gesture.state {
            case .began:
                isDragging = true
                velX = 0
                velY = 0
            case .changed:
                let dy = Float(t.x) * sens
                let dx = Float(t.y) * sens
                velY = dy
                velX = dx
                let qY = simd_quatf(angle: dy, axis: SIMD3<Float>(0, 1, 0))
                let qX = simd_quatf(angle: dx, axis: SIMD3<Float>(1, 0, 0))
                node.simdOrientation = simd_normalize(qY * qX * node.simdOrientation)
                gesture.setTranslation(.zero, in: view)
            default:
                isDragging = false
            }
        }

        @MainActor @objc func handlePinch(_ gesture: UIPinchGestureRecognizer) {
            guard let cam = cameraNode else { return }
            if gesture.state == .began {
                baseZoom = currentZoom
            } else if gesture.state == .changed {
                currentZoom = max(1.85, min(5.2, baseZoom / Float(gesture.scale)))
                cam.position = SCNVector3(0, 0, currentZoom)
            }
        }

        @MainActor @objc func handleReset() {
            SCNTransaction.begin()
            SCNTransaction.animationDuration = 0.35
            spoolNode?.simdOrientation = Self.initialOrientation
            cameraNode?.position = SCNVector3(0, 0, 3.25)
            SCNTransaction.commit()
            currentZoom = 3.25
            velX = 0
            velY = 0
        }

        func rebuildSpool(colors: [String], alpha: Int, subtype: String, variantId: String, weightGrams: Int) {
            guard let root = spoolNode else { return }
            root.childNodes.forEach { $0.removeFromParentNode() }

            let outerR: CGFloat = 1.0
            let hubR: CGFloat = 0.34
            let halfWidth: Float = 0.31
            let flangeDepth: CGFloat = 0.044
            let filOuterR: CGFloat = weightGrams <= 250 ? 0.56 : weightGrams <= 500 ? 0.70 : 0.89

            // Molded dark ABS flange with 6 authentic viewing windows
            let flangePath = UIBezierPath(ovalIn: CGRect(x: -outerR, y: -outerR, width: outerR * 2, height: outerR * 2))
            flangePath.append(UIBezierPath(ovalIn: CGRect(x: -hubR, y: -hubR, width: hubR * 2, height: hubR * 2)).reversing())

            for i in 0..<6 {
                let mid = (Double(i) / 6.0) * .pi * 2.0 + .pi / 6.0
                let halfSpan = 0.28
                let win = UIBezierPath()
                win.addArc(withCenter: .zero, radius: outerR - 0.17, startAngle: mid - halfSpan, endAngle: mid + halfSpan, clockwise: true)
                win.addArc(withCenter: .zero, radius: hubR + 0.14, startAngle: mid + halfSpan, endAngle: mid - halfSpan, clockwise: false)
                win.close()
                flangePath.append(win.reversing())
            }

            let flangeShape = SCNShape(path: flangePath, extrusionDepth: flangeDepth)
            flangeShape.chamferRadius = 0.012
            let flangeMat = SCNMaterial()
            flangeMat.lightingModel = .physicallyBased
            flangeMat.diffuse.contents = UIColor(red: 0.14, green: 0.16, blue: 0.18, alpha: 1.0)
            flangeMat.roughness.contents = 0.42
            flangeMat.metalness.contents = 0.14
            flangeShape.materials = [flangeMat]

            let frontFlange = SCNNode(geometry: flangeShape)
            frontFlange.position = SCNVector3(0, 0, halfWidth - Float(flangeDepth) / 2)
            root.addChildNode(frontFlange)

            let backFlange = SCNNode(geometry: flangeShape)
            backFlange.position = SCNVector3(0, 0, -halfWidth - Float(flangeDepth) / 2)
            root.addChildNode(backFlange)

            // Inner cardboard core tube
            let core = SCNTube(innerRadius: hubR - 0.025, outerRadius: hubR, height: CGFloat(halfWidth * 2))
            let coreMat = SCNMaterial()
            coreMat.lightingModel = .physicallyBased
            coreMat.diffuse.contents = UIColor(red: 0.56, green: 0.44, blue: 0.33, alpha: 1.0)
            coreMat.roughness.contents = 0.92
            core.materials = [coreMat]
            let coreNode = SCNNode(geometry: core)
            coreNode.eulerAngles.x = .pi / 2
            root.addChildNode(coreNode)

            // Wound filament volume
            let filTube = SCNTube(innerRadius: hubR + 0.005, outerRadius: filOuterR, height: CGFloat(halfWidth * 2) - flangeDepth * 1.1)
            let filMat = buildFilamentMaterial(colors: colors, alpha: alpha, subtype: subtype)
            filTube.materials = [filMat]
            let filNode = SCNNode(geometry: filTube)
            filNode.eulerAngles.x = .pi / 2
            root.addChildNode(filNode)
        }

        private func buildFilamentMaterial(colors: [String], alpha: Int, subtype: String) -> SCNMaterial {
            let s = subtype.lowercased()
            let mat = SCNMaterial()
            mat.lightingModel = .physicallyBased

            let isTranslucent = s.contains("translucent") || s.contains("transparent") || s.contains("clear") || alpha < 235
            let isSilk = s.contains("silk")
            let isCF = s.contains("-cf") || s.contains("-gf") || s.contains("paht")
            let isSparkle = s.contains("sparkle") || s.contains("galaxy")
            let isMatte = s.contains("matte") || s.contains("aero") || s.contains("abs") || s.contains("asa") || s.contains("tpu")

            let (colorImg, bumpImg) = renderStrandTextures(colors: colors, isCF: isCF, isSparkle: isSparkle)
            mat.diffuse.contents = colorImg
            mat.normal.contents = bumpImg
            mat.normal.intensity = isMatte ? 0.65 : 0.45

            if isTranslucent {
                mat.metalness.contents = 0.05
                mat.roughness.contents = 0.22
                mat.transparency = alpha < 235 ? max(0.42, CGFloat(alpha) / 255.0) : 0.62
            } else if isSilk {
                mat.metalness.contents = 0.70
                mat.roughness.contents = 0.20
                mat.clearCoat.contents = 0.85
            } else if isCF {
                mat.metalness.contents = 0.14
                mat.roughness.contents = 0.88
            } else if isSparkle {
                mat.metalness.contents = 0.44
                mat.roughness.contents = 0.34
            } else if isMatte {
                mat.metalness.contents = 0.03
                mat.roughness.contents = 0.82
            } else {
                mat.metalness.contents = 0.06
                mat.roughness.contents = 0.40
            }
            return mat
        }

        private func uiColor(_ hex: String) -> UIColor {
            let clean = hex.trimmingCharacters(in: CharacterSet.alphanumerics.inverted)
            var v: UInt64 = 0
            Scanner(string: clean).scanHexInt64(&v)
            return UIColor(
                red: CGFloat((v >> 16) & 0xFF) / 255.0,
                green: CGFloat((v >> 8) & 0xFF) / 255.0,
                blue: CGFloat(v & 0xFF) / 255.0,
                alpha: 1.0
            )
        }

        private func renderStrandTextures(colors: [String], isCF: Bool, isSparkle: Bool) -> (UIImage, UIImage) {
            let size = CGSize(width: 512, height: 512)
            let c1 = uiColor(colors.first ?? "#00AE42")
            let c2 = colors.count >= 2 ? uiColor(colors[1]) : c1

            let colorImg = UIGraphicsImageRenderer(size: size).image { ctx in
                let cg = ctx.cgContext
                if colors.count >= 2,
                   let grad = CGGradient(
                       colorsSpace: CGColorSpaceCreateDeviceRGB(),
                       colors: [c1.cgColor, c1.cgColor, c2.cgColor, c2.cgColor] as CFArray,
                       locations: [0, 0.42, 0.58, 1]
                   ) {
                    cg.drawLinearGradient(grad, start: .zero, end: CGPoint(x: 512, y: 512), options: [])
                } else {
                    c1.setFill()
                    cg.fill(CGRect(origin: .zero, size: size))
                }

                let strandH = size.height / 96.0
                for i in 0..<96 {
                    let y = CGFloat(i) * strandH
                    UIColor(white: 0, alpha: 0.22).setFill()
                    cg.fill(CGRect(x: 0, y: y, width: size.width, height: 1.1))
                    UIColor(white: 1, alpha: 0.12).setFill()
                    cg.fill(CGRect(x: 0, y: y + strandH * 0.35, width: size.width, height: 1.0))
                }

                if isCF || isSparkle {
                    let count = isSparkle ? 1000 : 1800
                    srand48(4219)
                    for _ in 0..<count {
                        let x = CGFloat(drand48()) * size.width
                        let y = CGFloat(drand48()) * size.height
                        let sz: CGFloat = isSparkle ? 1.8 : 1.2
                        UIColor(white: isSparkle ? 1.0 : 0.9, alpha: isSparkle ? 0.65 : 0.12).setFill()
                        cg.fill(CGRect(x: x, y: y, width: sz, height: sz))
                    }
                }
            }

            let bumpImg = UIGraphicsImageRenderer(size: size).image { ctx in
                let cg = ctx.cgContext
                UIColor(white: 0.5, alpha: 1).setFill()
                cg.fill(CGRect(origin: .zero, size: size))
                let strandH = size.height / 96.0
                for i in 0..<96 {
                    let y = CGFloat(i) * strandH
                    UIColor(white: 0.1, alpha: 1).setFill()
                    cg.fill(CGRect(x: 0, y: y, width: size.width, height: 1.4))
                    UIColor(white: 0.9, alpha: 1).setFill()
                    cg.fill(CGRect(x: 0, y: y + strandH * 0.5, width: size.width, height: 1.4))
                }
            }
            return (colorImg, bumpImg)
        }
    }
}
