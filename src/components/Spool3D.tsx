import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { SpoolSwatch } from './SpoolSwatch'

export interface Spool3DProps {
  colors: string[]
  alpha?: number
  subtype?: string
  materialLabel?: string
  variantId?: string
  weightGrams?: number
  height?: number
  fullscreen?: boolean
  autoRotateDefault?: boolean
  onRequestFullscreen?: () => void
}

interface DynamicRefs {
  filGroup: THREE.Group
  disposables: Array<{ dispose: () => void }>
}

function classifyFinish(subtype = '', alpha = 255): {
  kind: 'silk' | 'matte' | 'cf' | 'sparkle' | 'translucent' | 'standard'
  metalness: number
  roughness: number
  clearcoat: number
  opacity: number
} {
  const s = subtype.toLowerCase()
  if (s.includes('translucent') || s.includes('transparent') || s.includes('clear') || alpha < 235) {
    return {
      kind: 'translucent',
      metalness: 0.05,
      roughness: 0.22,
      clearcoat: 0.55,
      opacity: alpha < 235 ? Math.max(0.42, alpha / 255) : 0.62,
    }
  }
  if (s.includes('silk')) {
    return { kind: 'silk', metalness: 0.68, roughness: 0.22, clearcoat: 0.85, opacity: 1 }
  }
  if (s.includes('-cf') || s.includes('-gf') || s.includes('paht')) {
    return { kind: 'cf', metalness: 0.14, roughness: 0.86, clearcoat: 0.0, opacity: 1 }
  }
  if (s.includes('sparkle') || s.includes('galaxy') || s.includes('metal')) {
    return { kind: 'sparkle', metalness: 0.42, roughness: 0.36, clearcoat: 0.35, opacity: 1 }
  }
  if (s.includes('matte') || s.includes('aero') || s.includes('abs') || s.includes('asa') || s.includes('tpu')) {
    return { kind: 'matte', metalness: 0.03, roughness: 0.82, clearcoat: 0.0, opacity: 1 }
  }
  return { kind: 'standard', metalness: 0.06, roughness: 0.42, clearcoat: 0.3, opacity: 1 }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2) || '80', 16),
    parseInt(clean.slice(2, 4) || '80', 16),
    parseInt(clean.slice(4, 6) || '80', 16),
  ]
}

function createFilamentTextures(colors: string[], kind: string): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const w = 512
  const h = 512
  const colorCanvas = document.createElement('canvas')
  colorCanvas.width = w
  colorCanvas.height = h
  const ctx = colorCanvas.getContext('2d')!

  const bumpCanvas = document.createElement('canvas')
  bumpCanvas.width = w
  bumpCanvas.height = h
  const bctx = bumpCanvas.getContext('2d')!

  const c1 = colors[0] || '#00AE42'
  const c2 = colors[1] || c1

  if (colors.length >= 2) {
    const grad = ctx.createLinearGradient(0, 0, w, h)
    grad.addColorStop(0.0, c1)
    grad.addColorStop(0.42, c1)
    grad.addColorStop(0.58, c2)
    grad.addColorStop(1.0, c2)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  } else {
    ctx.fillStyle = c1
    ctx.fillRect(0, 0, w, h)
  }

  const strands = 96
  const strandH = h / strands
  bctx.fillStyle = '#808080'
  bctx.fillRect(0, 0, w, h)

  for (let i = 0; i < strands; i++) {
    const y = i * strandH
    const g = ctx.createLinearGradient(0, y, 0, y + strandH)
    g.addColorStop(0, 'rgba(0,0,0,0.22)')
    g.addColorStop(0.32, 'rgba(255,255,255,0.12)')
    g.addColorStop(0.55, 'rgba(255,255,255,0.03)')
    g.addColorStop(1, 'rgba(0,0,0,0.26)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, w, strandH)

    const bg = bctx.createLinearGradient(0, y, 0, y + strandH)
    bg.addColorStop(0, '#101010')
    bg.addColorStop(0.5, '#ffffff')
    bg.addColorStop(1, '#101010')
    bctx.fillStyle = bg
    bctx.fillRect(0, y, w, strandH)
  }

  if (kind === 'cf' || kind === 'sparkle') {
    const [r, g, b] = hexToRgb(c1)
    const bright = (r + g + b) / 3 > 140
    let seed = 4219
    const rand = () => {
      seed = (seed * 16807) % 2147483647
      return (seed - 1) / 2147483646
    }
    const count = kind === 'sparkle' ? 1400 : 2200
    for (let i = 0; i < count; i++) {
      const x = rand() * w
      const y = rand() * h
      const sz = kind === 'sparkle' ? 1 + rand() * 1.8 : 1 + rand() * 1.2
      ctx.fillStyle =
        kind === 'sparkle'
          ? `rgba(255,255,255,${(0.35 + rand() * 0.55).toFixed(2)})`
          : bright
            ? `rgba(0,0,0,${(0.08 + rand() * 0.14).toFixed(2)})`
            : `rgba(255,255,255,${(0.06 + rand() * 0.12).toFixed(2)})`
      ctx.fillRect(x, y, sz, sz)
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping

  const bumpMap = new THREE.CanvasTexture(bumpCanvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping

  return { map, bumpMap }
}

function createLabelTexture(materialLabel: string, variantId: string, weightGrams: number): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  ctx.fillStyle = 'rgba(255,255,255,0.88)'
  ctx.font = '700 22px Inter, -apple-system, sans-serif'
  ctx.fillText(materialLabel.slice(0, 18), 0, -214)

  ctx.fillStyle = 'rgba(255,255,255,0.68)'
  ctx.font = '600 17px JetBrains Mono, monospace'
  const weightTxt = weightGrams >= 1000 ? `${weightGrams / 1000}kg` : `${weightGrams}g`
  ctx.fillText([variantId, weightTxt].filter(Boolean).join(' · '), 0, 214)
  ctx.restore()

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function buildFlangeGeometry(outerR: number, hubR: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, outerR, 0, Math.PI * 2, false)

  const centerHole = new THREE.Path()
  centerHole.absarc(0, 0, hubR, 0, Math.PI * 2, true)
  shape.holes.push(centerHole)

  const windowCount = 6
  const innerArc = hubR + 0.14
  const outerArc = outerR - 0.17
  const halfSpan = 0.28
  for (let i = 0; i < windowCount; i++) {
    const mid = (i / windowCount) * Math.PI * 2 + Math.PI / 6
    const a0 = mid - halfSpan
    const a1 = mid + halfSpan
    const hole = new THREE.Path()
    hole.absarc(0, 0, outerArc, a0, a1, false)
    hole.absarc(0, 0, innerArc, a1, a0, true)
    hole.closePath()
    shape.holes.push(hole)
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
    curveSegments: 48,
  })
  geo.center()
  return geo
}

export const Spool3D: React.FC<Spool3DProps> = ({
  colors,
  alpha = 255,
  subtype = 'PLA Basic',
  materialLabel = 'PLA Basic',
  variantId = '',
  weightGrams = 1000,
  height = 200,
  fullscreen = false,
  autoRotateDefault = true,
  onRequestFullscreen,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const dynamicRef = useRef<DynamicRefs | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [autoRotate, setAutoRotate] = useState(autoRotateDefault)
  const autoRotateRef = useRef(autoRotateDefault)
  const resetFnRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    autoRotateRef.current = autoRotate
  }, [autoRotate])

  const colorKey = colors.join(',')

  // 1. Mount ONE persistent WebGLRenderer + static spool flanges/core + trackball controls
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'default',
      })
    } catch {
      setWebglFailed(true)
      return
    }
    setWebglFailed(false)

    const dom = renderer.domElement
    const onContextLost = (e: Event) => {
      e.preventDefault()
      setWebglFailed(true)
    }
    dom.addEventListener('webglcontextlost', onContextLost, false)

    const width = Math.max(120, container.clientWidth)
    const initialHeight = fullscreen ? Math.max(240, container.clientHeight) : height
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, initialHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    dom.style.display = 'block'
    dom.style.width = '100%'
    dom.style.height = '100%'
    dom.style.touchAction = 'none'
    dom.style.cursor = 'grab'

    container.innerHTML = ''
    container.appendChild(dom)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(34, width / initialHeight, 0.1, 100)
    const baseZ = fullscreen ? 3.1 : 3.25
    camera.position.set(0, 0, baseZ)

    const ambient = new THREE.HemisphereLight(0xf6f9fc, 0x2a3136, 0.95)
    scene.add(ambient)

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0)
    keyLight.position.set(3.2, 4.0, 4.5)
    scene.add(keyLight)

    const rimLight = new THREE.DirectionalLight(0xd9f2e4, 0.9)
    rimLight.position.set(-3.5, 1.5, -2.8)
    scene.add(rimLight)

    const fillLight = new THREE.DirectionalLight(0xeef3f8, 0.7)
    fillLight.position.set(-2.5, -2.5, 2.5)
    scene.add(fillLight)

    const spool = new THREE.Group()
    const initialQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, -0.58, 0.08, 'YXZ'))
    spool.quaternion.copy(initialQuat)
    scene.add(spool)

    const outerR = 1.0
    const hubR = 0.34
    const flangeThickness = 0.042
    const halfWidth = 0.31

    const flangeMat = new THREE.MeshStandardMaterial({
      color: 0x22272c,
      roughness: 0.42,
      metalness: 0.14,
    })
    const flangeGeo = buildFlangeGeometry(outerR, hubR, flangeThickness)

    const frontFlange = new THREE.Mesh(flangeGeo, flangeMat)
    frontFlange.position.z = halfWidth
    spool.add(frontFlange)

    const backFlange = new THREE.Mesh(flangeGeo, flangeMat)
    backFlange.position.z = -halfWidth
    spool.add(backFlange)

    const rimGeo = new THREE.TorusGeometry(outerR, 0.022, 16, 72)
    const rimFront = new THREE.Mesh(rimGeo, flangeMat)
    rimFront.position.z = halfWidth + 0.008
    spool.add(rimFront)
    const rimBack = new THREE.Mesh(rimGeo, flangeMat)
    rimBack.position.z = -halfWidth - 0.008
    spool.add(rimBack)

    const sleeveGeo = new THREE.CylinderGeometry(hubR + 0.015, hubR + 0.015, halfWidth * 2, 48, 1, true)
    sleeveGeo.rotateX(Math.PI / 2)
    const sleeveMat = new THREE.MeshStandardMaterial({
      color: 0x1b1f23,
      roughness: 0.65,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
    spool.add(new THREE.Mesh(sleeveGeo, sleeveMat))

    const coreGeo = new THREE.CylinderGeometry(hubR - 0.012, hubR - 0.012, halfWidth * 2 - 0.02, 48, 1, true)
    coreGeo.rotateX(Math.PI / 2)
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x8f7154,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
    spool.add(new THREE.Mesh(coreGeo, coreMat))

    // Dynamic child group swapped cheaply when switching filaments
    const filGroup = new THREE.Group()
    spool.add(filGroup)
    dynamicRef.current = { filGroup, disposables: [] }

    // Unrestricted quaternion free-orbit controls (360° / 720°+ with zero gimbal lock)
    const pointers = new Map<number, { x: number; y: number }>()
    let lastPinchDist = 0
    let dragging = false
    let velX = 0
    let velY = 0
    let zoomZ = baseZ
    const qX = new THREE.Quaternion()
    const qY = new THREE.Quaternion()
    const axisX = new THREE.Vector3(1, 0, 0)
    const axisY = new THREE.Vector3(0, 1, 0)

    const onPointerDown = (e: PointerEvent) => {
      dom.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (pointers.size === 1) {
        dragging = true
        velX = 0
        velY = 0
        dom.style.cursor = 'grabbing'
      } else if (pointers.size === 2) {
        const pts = [...pointers.values()]
        lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
      }
    }

    const onPointerMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId)
      if (!prev) return
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

      if (pointers.size === 2) {
        const pts = [...pointers.values()]
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        if (lastPinchDist > 0) {
          zoomZ = Math.max(1.85, Math.min(5.2, zoomZ - (dist - lastPinchDist) * 0.008))
          camera.position.z = zoomZ
        }
        lastPinchDist = dist
        return
      }

      if (!dragging) return
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      const sens = 0.0095
      velY = dx * sens
      velX = dy * sens
      qY.setFromAxisAngle(axisY, velY)
      qX.setFromAxisAngle(axisX, velX)
      spool.quaternion.premultiply(qY).premultiply(qX)
    }

    const onPointerUp = (e: PointerEvent) => {
      pointers.delete(e.pointerId)
      if (pointers.size < 2) lastPinchDist = 0
      if (pointers.size === 0) {
        dragging = false
        dom.style.cursor = 'grab'
      }
    }

    const onWheel = (e: WheelEvent) => {
      if (!fullscreen) return
      e.preventDefault()
      zoomZ = Math.max(1.85, Math.min(5.2, zoomZ + e.deltaY * 0.0025))
      camera.position.z = zoomZ
    }

    const onDoubleClick = () => {
      spool.quaternion.copy(initialQuat)
      zoomZ = baseZ
      camera.position.z = zoomZ
      velX = 0
      velY = 0
    }

    resetFnRef.current = onDoubleClick

    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointercancel', onPointerUp)
    dom.addEventListener('wheel', onWheel, { passive: false })
    dom.addEventListener('dblclick', onDoubleClick)

    const ro = new ResizeObserver(() => {
      const nw = Math.max(120, container.clientWidth)
      const nh = fullscreen ? Math.max(240, container.clientHeight) : height
      renderer.setSize(nw, nh)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
    })
    ro.observe(container)

    let rafId = 0
    const tick = () => {
      rafId = requestAnimationFrame(tick)
      if (!dragging) {
        if (Math.abs(velX) > 0.00015 || Math.abs(velY) > 0.00015) {
          qY.setFromAxisAngle(axisY, velY)
          qX.setFromAxisAngle(axisX, velX)
          spool.quaternion.premultiply(qY).premultiply(qX)
          velX *= 0.93
          velY *= 0.93
        } else if (autoRotateRef.current) {
          qY.setFromAxisAngle(axisY, 0.007)
          spool.quaternion.premultiply(qY)
        }
      }
      renderer.render(scene, camera)
    }
    tick()

    return () => {
      cancelAnimationFrame(rafId)
      ro.disconnect()
      dom.removeEventListener('webglcontextlost', onContextLost)
      dom.removeEventListener('pointerdown', onPointerDown)
      dom.removeEventListener('pointermove', onPointerMove)
      dom.removeEventListener('pointerup', onPointerUp)
      dom.removeEventListener('pointercancel', onPointerUp)
      dom.removeEventListener('wheel', onWheel)
      dom.removeEventListener('dblclick', onDoubleClick)

      if (dynamicRef.current) {
        dynamicRef.current.disposables.forEach((d) => d.dispose())
        dynamicRef.current = null
      }
      flangeGeo.dispose()
      rimGeo.dispose()
      sleeveGeo.dispose()
      coreGeo.dispose()
      flangeMat.dispose()
      sleeveMat.dispose()
      coreMat.dispose()
      renderer.dispose()
    }
  }, [fullscreen, height])

  // 2. Swap only wound filament geometry/textures/labels in place when filament changes (zero new WebGL contexts!)
  useEffect(() => {
    const dyn = dynamicRef.current
    if (!dyn) return

    while (dyn.filGroup.children.length > 0) {
      dyn.filGroup.remove(dyn.filGroup.children[0])
    }
    dyn.disposables.forEach((d) => d.dispose())
    dyn.disposables = []

    const outerR = 1.0
    const hubR = 0.34
    const flangeThickness = 0.042
    const halfWidth = 0.31
    const filOuterR = weightGrams <= 250 ? 0.56 : weightGrams <= 500 ? 0.7 : 0.89
    const finish = classifyFinish(subtype, alpha)

    const { map: filMap, bumpMap: filBump } = createFilamentTextures(colors, finish.kind)
    const filMat = new THREE.MeshPhysicalMaterial({
      map: filMap,
      bumpMap: filBump,
      bumpScale: finish.kind === 'matte' ? 0.024 : 0.018,
      metalness: finish.metalness,
      roughness: finish.roughness,
      clearcoat: finish.clearcoat,
      clearcoatRoughness: finish.kind === 'silk' ? 0.16 : 0.35,
      transparent: finish.opacity < 1,
      opacity: finish.opacity,
    })

    const filWidth = halfWidth * 2 - flangeThickness * 1.15
    const filOuterGeo = new THREE.CylinderGeometry(filOuterR, filOuterR, filWidth, 64, 1, true)
    filOuterGeo.rotateX(Math.PI / 2)
    dyn.filGroup.add(new THREE.Mesh(filOuterGeo, filMat))

    const filRingGeo = new THREE.RingGeometry(hubR + 0.015, filOuterR, 64, 1)
    const filRingFront = new THREE.Mesh(filRingGeo, filMat)
    filRingFront.position.z = filWidth / 2
    dyn.filGroup.add(filRingFront)
    const filRingBack = new THREE.Mesh(filRingGeo, filMat)
    filRingBack.rotation.y = Math.PI
    filRingBack.position.z = -filWidth / 2
    dyn.filGroup.add(filRingBack)

    const labelTex = createLabelTexture(materialLabel, variantId, weightGrams)
    const labelMat = new THREE.MeshBasicMaterial({
      map: labelTex,
      transparent: true,
      depthWrite: false,
    })
    const labelGeo = new THREE.PlaneGeometry(outerR * 1.98, outerR * 1.98)
    const labelFront = new THREE.Mesh(labelGeo, labelMat)
    labelFront.position.z = halfWidth + flangeThickness / 2 + 0.015
    dyn.filGroup.add(labelFront)
    const labelBack = new THREE.Mesh(labelGeo, labelMat)
    labelBack.rotation.y = Math.PI
    labelBack.position.z = -(halfWidth + flangeThickness / 2 + 0.015)
    dyn.filGroup.add(labelBack)

    dyn.disposables.push(filMap, filBump, filMat, filOuterGeo, filRingGeo, labelTex, labelMat, labelGeo)
  }, [colorKey, alpha, subtype, materialLabel, variantId, weightGrams])

  if (webglFailed) {
    return (
      <div className="spool3d-fallback" style={{ height }}>
        <SpoolSwatch colors={colors} alpha={alpha} size={Math.min(height - 30, 120)} label={materialLabel} />
        <span style={{ fontSize: 11.5, color: 'var(--text-faint)' }}>WebGL unavailable — showing 2D swatch</span>
      </div>
    )
  }

  return (
    <div
      className={`spool3d-stage ${fullscreen ? 'fullscreen' : ''}`}
      style={fullscreen ? undefined : { height }}
    >
      <div ref={mountRef} className="spool3d-canvas-host" aria-label={`Interactive 3D spool preview for ${materialLabel}`} />

      <div className="spool3d-controls">
        <button
          type="button"
          className="spool3d-ctrl-btn"
          title={autoRotate ? 'Pause spin' : 'Auto-spin'}
          onClick={() => setAutoRotate((v) => !v)}
        >
          {autoRotate ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <button
          type="button"
          className="spool3d-ctrl-btn"
          title="Reset 3D angle"
          onClick={() => resetFnRef.current?.()}
        >
          <RotateCcw size={13} />
        </button>
        {onRequestFullscreen && !fullscreen && (
          <button
            id="btn-open-3d-modal"
            type="button"
            className="spool3d-ctrl-btn text"
            onClick={onRequestFullscreen}
          >
            3D View
          </button>
        )}
      </div>

      <div className="spool3d-hint">
        Drag to spin freely (360°+)
      </div>
    </div>
  )
}
