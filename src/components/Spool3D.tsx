import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { Loader2, Pause, Play, RotateCcw } from 'lucide-react'
import { SpoolSwatch } from './SpoolSwatch'
import { useI18n } from '../i18n'

export type SpoolGuideViewMode = 'full' | 'cutaway' | 'core'
export type SpoolGuideFocusTarget = 'hero' | 'inner-tag' | 'side' | 'core' | 'rim-warning'

export interface SpoolGuideConfig {
  /** Show realistic HF 13.56 MHz RFID tag inlays on the spool */
  showTags: boolean
  /** 1 = single side (front/+Z only), 2 = both opposite sides (+Z and -Z) */
  tagCount?: 1 | 2
  /** Physical tag diameter in mm (default 25; supports e.g. 18, 25, 30) */
  tagDiameterMm?: number
  /** Spool cutaway mode to clearly inspect the cardboard core & inner flange face */
  viewMode?: SpoolGuideViewMode
  /** Highlight optimal radial target ring (~52-60 mm) and red "don't stick" rim zone */
  showZones?: boolean
  /** Short localized badge label highlighting inner flange attachment (e.g. "INNER FACE") */
  innerLabel?: string
  /** Optional camera focus preset trigger — when nonce increments, smoothly lerp spool quaternion & zoomZ */
  focusPreset?: {
    target: SpoolGuideFocusTarget
    nonce: number
  }
}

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
  guide?: SpoolGuideConfig
}

interface DynamicRefs {
  filGroup: THREE.Group
  disposables: Array<{ dispose: () => void }>
  filBody?: THREE.Mesh
  filRingFront?: THREE.Mesh
  filRingBack?: THREE.Mesh
  tailMesh?: THREE.Mesh
  labelFront?: THREE.Mesh
  filMat?: THREE.MeshPhysicalMaterial
  sideMat?: THREE.MeshPhysicalMaterial
  tailMat?: THREE.MeshPhysicalMaterial
  labelMat?: THREE.MeshStandardMaterial
  baseOpacity: number
}

interface GuideRefs {
  guideGroup: THREE.Group
  disposables: Array<{ dispose: () => void }>
  frontFlange: THREE.Group
  frontPlasticMat: THREE.MeshPhysicalMaterial
  frontGridMat: THREE.MeshPhysicalMaterial
  frontRibMat: THREE.MeshStandardMaterial
  frontEmbossMat: THREE.MeshStandardMaterial
}

// Normalized real-world Bambu Lab Reusable Spool dimensions (200mm OD = outerR 1.0, so 1mm = 0.01 units)
const OUTER_R = 1.0
const BORE_R = 0.275 // 55mm center bore
const COLLAR_OUTER_R = 0.456
const PERF_INNER_R = 0.454
const PERF_OUTER_R = 0.896
const CORE_OUTER_R = 0.408
const CORE_INNER_R = 0.392
const FLANGE_DEPTH = 0.044
const FLANGE_CENTER_Z = 0.312
const FLANGE_OUTER_Z = FLANGE_CENTER_Z + FLANGE_DEPTH / 2 // 0.334
const FLANGE_INNER_Z = FLANGE_CENTER_Z - FLANGE_DEPTH / 2 // 0.290
const FIL_WIDTH = 0.562 // fits cleanly inside inner waffle ribs
const FIL_HALF_W = FIL_WIDTH / 2
const FIL_TURNS = 33 // ~56.2mm / 1.75mm strand diameter
const ANCHOR_HOLE_X = 0.085
const ANCHOR_HOLE_Y = 0.944
const ANCHOR_HOLE_R = 0.021

// Verified RFID tag placement coordinates (community-measured ~27.2mm from 55mm bore edge)
const TAG_RADIUS = 0.547 // ~54.7mm radius from spool center
const TAG_ANGLE = 0.0 // +X (3 o'clock), opposite the 9 o'clock side sticker
const TAG_INNER_Z = FLANGE_INNER_Z - 0.004 // 0.286, clears ribs (0.292) & filament side ring (0.279)
const ZONE_INNER_R = 0.52 // 52mm optimal radial band inner edge
const ZONE_OUTER_R = 0.60 // 60mm optimal radial band outer edge
const RIM_WARN_INNER_R = 0.945
const RIM_WARN_OUTER_R = 0.998

function classifyFinish(subtype = '', alpha = 255): {
  kind: 'silk' | 'matte' | 'cf' | 'sparkle' | 'translucent' | 'standard'
  metalness: number
  roughness: number
  clearcoat: number
  clearcoatRoughness: number
  opacity: number
} {
  const s = subtype.toLowerCase()
  if (s.includes('translucent') || s.includes('transparent') || s.includes('clear') || alpha < 235) {
    return {
      kind: 'translucent',
      metalness: 0.04,
      roughness: 0.16,
      clearcoat: 0.72,
      clearcoatRoughness: 0.12,
      opacity: alpha < 235 ? Math.max(0.45, alpha / 255) : 0.66,
    }
  }
  if (s.includes('silk')) {
    return {
      kind: 'silk',
      metalness: 0.72,
      roughness: 0.22,
      clearcoat: 0.92,
      clearcoatRoughness: 0.14,
      opacity: 1,
    }
  }
  if (s.includes('-cf') || s.includes('-gf') || s.includes('paht')) {
    return {
      kind: 'cf',
      metalness: 0.16,
      roughness: 0.84,
      clearcoat: 0.04,
      clearcoatRoughness: 0.65,
      opacity: 1,
    }
  }
  if (s.includes('sparkle') || s.includes('galaxy') || s.includes('metal')) {
    return {
      kind: 'sparkle',
      metalness: 0.48,
      roughness: 0.30,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      opacity: 1,
    }
  }
  if (s.includes('matte') || s.includes('aero') || s.includes('abs') || s.includes('asa') || s.includes('tpu')) {
    return {
      kind: 'matte',
      metalness: 0.02,
      roughness: 0.84,
      clearcoat: 0.0,
      clearcoatRoughness: 0.7,
      opacity: 1,
    }
  }
  return {
    kind: 'standard',
    metalness: 0.05,
    roughness: 0.34,
    clearcoat: 0.45,
    clearcoatRoughness: 0.26,
    opacity: 1,
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  return [
    parseInt(clean.slice(0, 2) || '80', 16),
    parseInt(clean.slice(2, 4) || '80', 16),
    parseInt(clean.slice(4, 6) || '80', 16),
  ]
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0
}

function hash1(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
  return s - Math.floor(s)
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x)
  const yi = Math.floor(y)
  const xf = x - xi
  const yf = y - yi
  const u = xf * xf * (3 - 2 * xf)
  const v = yf * yf * (3 - 2 * yf)
  const a = hash2(xi, yi)
  const b = hash2(xi + 1, yi)
  const c = hash2(xi, yi + 1)
  const d = hash2(xi + 1, yi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

/**
 * Generates an authentic light-gray molded PC/ABS micro-grain surface texture
 * and subtle roughness variation matching real injection-molded Bambu Lab spools.
 */
function createSpoolPlasticTextures(): {
  roughnessMap: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const size = 256
  const rCanvas = document.createElement('canvas')
  rCanvas.width = size
  rCanvas.height = size
  const rCtx = rCanvas.getContext('2d')!
  const rImg = rCtx.createImageData(size, size)

  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bCtx = bCanvas.getContext('2d')!
  const bImg = bCtx.createImageData(size, size)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4
      const fine = hash2(x, y)
      const cloud = valueNoise(x * 0.06, y * 0.06)
      const rv = clampByte(118 + (fine - 0.5) * 18 + (cloud - 0.5) * 16)
      const bv = clampByte(128 + (fine - 0.5) * 32 + (cloud - 0.5) * 14)
      rImg.data[idx] = rv
      rImg.data[idx + 1] = rv
      rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255

      bImg.data[idx] = bv
      bImg.data[idx + 1] = bv
      bImg.data[idx + 2] = bv
      bImg.data[idx + 3] = 255
    }
  }
  rCtx.putImageData(rImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.RepeatWrapping
  roughnessMap.repeat.set(3, 3)

  const bumpMap = new THREE.CanvasTexture(bCanvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping
  bumpMap.repeat.set(3, 3)

  return { roughnessMap, bumpMap }
}

/**
 * Generates an authentic kraft cardboard tube texture with helical spiral seam
 * and fibrous matte paper grain, matching the reference photo's inner core.
 */
function createCardboardTextures(): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const w = 512
  const h = 256
  const cCanvas = document.createElement('canvas')
  cCanvas.width = w
  cCanvas.height = h
  const cCtx = cCanvas.getContext('2d')!
  const cImg = cCtx.createImageData(w, h)

  const bCanvas = document.createElement('canvas')
  bCanvas.width = w
  bCanvas.height = h
  const bCtx = bCanvas.getContext('2d')!
  const bImg = bCtx.createImageData(w, h)

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4
      const u = x / w
      const v = y / h
      // Two helical kraft-paper seams wrapping cleanly around the core
      const spiral = (u * 2.0 + v * 1.15) % 1.0
      const seamDist = Math.min(spiral, 1.0 - spiral)
      const seam = seamDist < 0.009 ? 1.0 - seamDist / 0.009 : 0.0

      const fiber = valueNoise(x * 0.25, y * 0.04) * 0.65 + hash2(x, y) * 0.35
      const mottle = valueNoise(x * 0.03, y * 0.06)
      const speck = hash2(x * 3, y * 3) > 0.985 ? -28 : 0

      const r = clampByte(193 + (fiber - 0.5) * 24 + (mottle - 0.5) * 18 - seam * 46 + speck)
      const g = clampByte(153 + (fiber - 0.5) * 22 + (mottle - 0.5) * 16 - seam * 42 + speck * 0.8)
      const b = clampByte(107 + (fiber - 0.5) * 18 + (mottle - 0.5) * 12 - seam * 34 + speck * 0.6)

      cImg.data[idx] = r
      cImg.data[idx + 1] = g
      cImg.data[idx + 2] = b
      cImg.data[idx + 3] = 255

      const bv = clampByte(128 + (fiber - 0.5) * 58 - seam * 96 + speck * 1.2)
      bImg.data[idx] = bv
      bImg.data[idx + 1] = bv
      bImg.data[idx + 2] = bv
      bImg.data[idx + 3] = 255
    }
  }
  cCtx.putImageData(cImg, 0, 0)
  bCtx.putImageData(bImg, 0, 0)

  const map = new THREE.CanvasTexture(cCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.RepeatWrapping

  const bumpMap = new THREE.CanvasTexture(bCanvas)
  bumpMap.wrapS = THREE.RepeatWrapping
  bumpMap.wrapT = THREE.RepeatWrapping

  return { map, bumpMap }
}

/**
 * Generates mathematically aligned 1024x512 helical filament strand textures
 * (`map`, tangent-space `normalMap`, `roughnessMap`) so every single rounded
 * 1.75mm thread ridge matches the physical 3D helical cylinder displacement.
 */
function createHelicalFilamentTextures(
  colors: string[],
  finish: ReturnType<typeof classifyFinish>,
): {
  map: THREE.CanvasTexture
  normalMap: THREE.CanvasTexture
  roughnessMap: THREE.CanvasTexture
} {
  const w = 512 // around circumference (u)
  const h = 1024 // across spool width (v) -> ~31px per turn

  const cCanvas = document.createElement('canvas')
  cCanvas.width = w
  cCanvas.height = h
  const cCtx = cCanvas.getContext('2d')!
  const cImg = cCtx.createImageData(w, h)

  const nCanvas = document.createElement('canvas')
  nCanvas.width = w
  nCanvas.height = h
  const nCtx = nCanvas.getContext('2d')!
  const nImg = nCtx.createImageData(w, h)

  const rCanvas = document.createElement('canvas')
  rCanvas.width = w
  rCanvas.height = h
  const rCtx = rCanvas.getContext('2d')!
  const rImg = rCtx.createImageData(w, h)

  const c1 = hexToRgb(colors[0] || '#00AE42')
  const c2 = colors.length >= 2 ? hexToRgb(colors[1]) : c1
  const isDual = colors.length >= 2

  const baseRoughByte = clampByte(finish.roughness * 255)
  const isCf = finish.kind === 'cf'
  const isSparkle = finish.kind === 'sparkle'
  const isSilk = finish.kind === 'silk'

  // Precompute subtle per-turn organic color/tone shift for machine-wound authenticity
  const turnTone = new Float32Array(FIL_TURNS + 4)
  for (let i = 0; i < turnTone.length; i++) {
    turnTone[i] = (hash1(i * 1.73 + 3.1) - 0.5) * 0.065
  }

  for (let py = 0; py < h; py++) {
    // CanvasTexture has flipY=true by default: py=0 maps to v=1, py=h-1 maps to v=0
    const v = 1 - py / (h - 1)
    // Slight ambient occlusion shadow tucked close to inner flange walls
    const edgeDist = Math.min(v, 1 - v)
    const wallAo = edgeDist < 0.055 ? 0.62 + 0.38 * (edgeDist / 0.055) : 1.0

    for (let px = 0; px < w; px++) {
      const u = px / w
      const idx = (py * w + px) * 4

      // Exact single-start helix phase aligned with vertex displacement!
      const phase = v * FIL_TURNS + u
      const turnIdx = Math.floor(phase)
      const f = phase - turnIdx // 0..1 across one filament strand
      const t = f * 2 - 1 // -1..+1

      // Rounded circular filament cross-section profile
      const profileSq = Math.max(0, 1 - t * t)
      const dome = Math.sqrt(profileSq)

      // Crevice ambient occlusion between tightly stacked circular strands
      const creviceAo = (0.24 + 0.76 * Math.pow(dome, 0.56)) * wallAo

      // Co-extruded / gradient dual-color blending
      let r: number
      let g: number
      let b: number
      if (isDual) {
        // Smooth dual-color shift diagonally across the winding so both colors pop from any angle
        const rawMix = 0.5 + 0.5 * Math.sin((u + v * 0.32) * Math.PI * 2)
        const mix = rawMix * rawMix * (3 - 2 * rawMix)
        r = c1[0] + (c2[0] - c1[0]) * mix
        g = c1[1] + (c2[1] - c1[1]) * mix
        b = c1[2] + (c2[2] - c1[2]) * mix
      } else {
        r = c1[0]
        g = c1[1]
        b = c1[2]
      }

      const tone = 1.0 + turnTone[Math.abs(turnIdx) % turnTone.length] * 1.4
      // Micro longitudinal extrusion striations along each strand
      const microLine = (hash1(Math.floor(f * 26) + turnIdx * 31) - 0.5) * (isSilk ? 0.09 : 0.05)
      const grain = (hash2(px * 0.7, py * 0.7) - 0.5) * (finish.kind === 'matte' || isCf ? 0.1 : 0.03)
      const shade = creviceAo * (tone + microLine + grain)

      r *= shade
      g *= shade
      b *= shade

      // Subtle glossy ridge lift on silk strands
      if (isSilk) {
        const ridge = Math.pow(dome, 3.0) * 18
        r += ridge
        g += ridge
        b += ridge
      }

      let rough = baseRoughByte + (1 - dome) * 72 + (hash2(px, py) - 0.5) * (finish.kind === 'matte' ? 28 : 16)

      if (isCf) {
        // Tiny chopped carbon / glass fibers oriented mostly along the extruded strand
        const streak = hash2(Math.floor(px * 0.35), py)
        const speck = hash2(px, py)
        if (streak > 0.965 && speck > 0.45) {
          const lum = (c1[0] + c1[1] + c1[2]) / 3
          if (lum > 110) {
            r *= 0.68
            g *= 0.68
            b *= 0.68
          } else {
            r += 28
            g += 28
            b += 30
          }
          rough -= 45
        }
      } else if (isSparkle) {
        const glint = hash2(px * 1.3 + 7, py * 1.3 + 13)
        if (glint > 0.992) {
          r = 255
          g = 255
          b = 255
          rough = 18
        } else if (glint > 0.975) {
          r += 48
          g += 48
          b += 52
          rough = 42
        }
      }

      cImg.data[idx] = clampByte(r)
      cImg.data[idx + 1] = clampByte(g)
      cImg.data[idx + 2] = clampByte(b)
      cImg.data[idx + 3] = 255

      // Tangent-space normal for a tightly-wound rounded filament cross-section
      // Slope tilts very slightly in u because of the 1-turn/rev helix.
      const slopeBoost = 0.88
      const ny = Math.max(-0.98, Math.min(0.98, t * slopeBoost))
      const nx = ny / FIL_TURNS
      const nz = Math.sqrt(Math.max(0.04, 1 - nx * nx - ny * ny))

      nImg.data[idx] = clampByte(128 + nx * 127)
      nImg.data[idx + 1] = clampByte(128 + ny * 127)
      nImg.data[idx + 2] = clampByte(128 + nz * 127)
      nImg.data[idx + 3] = 255

      const rv = clampByte(rough)
      rImg.data[idx] = rv
      rImg.data[idx + 1] = rv
      rImg.data[idx + 2] = rv
      rImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  const map = new THREE.CanvasTexture(cCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.wrapT = THREE.ClampToEdgeWrapping
  map.anisotropy = 4

  const normalMap = new THREE.CanvasTexture(nCanvas)
  normalMap.wrapS = THREE.RepeatWrapping
  normalMap.wrapT = THREE.ClampToEdgeWrapping
  normalMap.anisotropy = 4

  const roughnessMap = new THREE.CanvasTexture(rCanvas)
  roughnessMap.wrapS = THREE.RepeatWrapping
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping
  roughnessMap.anisotropy = 4

  return { map, normalMap, roughnessMap }
}

/**
 * Generates radial coiled-filament textures visible through the hundreds of
 * flange grid holes on both sides of the spool.
 */
function createSideCoilTextures(
  colors: string[],
  finish: ReturnType<typeof classifyFinish>,
  filOuterR: number,
): {
  map: THREE.CanvasTexture
  normalMap: THREE.CanvasTexture
} {
  const size = 512
  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cCtx = cCanvas.getContext('2d')!
  const cImg = cCtx.createImageData(size, size)

  const nCanvas = document.createElement('canvas')
  nCanvas.width = size
  nCanvas.height = size
  const nCtx = nCanvas.getContext('2d')!
  const nImg = nCtx.createImageData(size, size)

  const c1 = hexToRgb(colors[0] || '#00AE42')
  const c2 = colors.length >= 2 ? hexToRgb(colors[1]) : c1
  const isDual = colors.length >= 2
  const innerR = CORE_OUTER_R + 0.002
  const span = Math.max(0.05, filOuterR - innerR)
  const layers = Math.max(6, span / 0.0175)

  for (let py = 0; py < size; py++) {
    const dy = 1 - (py / (size - 1)) * 2
    for (let px = 0; px < size; px++) {
      const dx = (px / (size - 1)) * 2 - 1
      const idx = (py * size + px) * 4
      const dist = Math.hypot(dx, dy)
      const worldR = dist * filOuterR
      const normR = (worldR - innerR) / span
      const angle = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5 // 0..1

      const phase = normR * layers + angle
      const layerIdx = Math.floor(phase)
      const f = phase - layerIdx
      const t = f * 2 - 1
      const dome = Math.sqrt(Math.max(0, 1 - t * t))

      // Subtle inner flange cavity occlusion (darker behind perforations)
      const radAo = 0.58 + 0.34 * Math.min(1, Math.max(0, normR) * 1.5)
      const crevice = (0.34 + 0.66 * Math.pow(dome, 0.55)) * radAo
      const layerTone = 1 + (hash1(layerIdx * 2.17 + 1.3) - 0.5) * 0.1

      let r: number
      let g: number
      let b: number
      if (isDual) {
        const rawMix = 0.5 + 0.5 * Math.sin((angle + normR * 0.35) * Math.PI * 2)
        const mix = rawMix * rawMix * (3 - 2 * rawMix)
        r = c1[0] + (c2[0] - c1[0]) * mix
        g = c1[1] + (c2[1] - c1[1]) * mix
        b = c1[2] + (c2[2] - c1[2]) * mix
      } else {
        r = c1[0]
        g = c1[1]
        b = c1[2]
      }

      if (finish.kind === 'sparkle' && hash2(px * 1.7, py * 1.7) > 0.992) {
        r = 255
        g = 255
        b = 255
      } else {
        r *= crevice * layerTone
        g *= crevice * layerTone
        b *= crevice * layerTone
      }

      cImg.data[idx] = clampByte(r)
      cImg.data[idx + 1] = clampByte(g)
      cImg.data[idx + 2] = clampByte(b)
      cImg.data[idx + 3] = 255

      const radialLen = Math.max(0.0001, dist)
      const nx = (dx / radialLen) * (t * 0.85)
      const ny = (dy / radialLen) * (t * 0.85)
      const nz = Math.sqrt(Math.max(0.05, 1 - nx * nx - ny * ny))

      nImg.data[idx] = clampByte(128 + nx * 127)
      nImg.data[idx + 1] = clampByte(128 + ny * 127)
      nImg.data[idx + 2] = clampByte(128 + nz * 127)
      nImg.data[idx + 3] = 255
    }
  }

  cCtx.putImageData(cImg, 0, 0)
  nCtx.putImageData(nImg, 0, 0)

  const map = new THREE.CanvasTexture(cCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  const normalMap = new THREE.CanvasTexture(nCanvas)
  return { map, normalMap }
}

/**
 * Generates an authentic Bambu Lab side label sticker (matching the left 9 o'clock
 * rounded tag with bold material title, mini QR badge, and weight gauge ticks).
 */
function createSideLabelTexture(
  materialLabel: string,
  variantId: string,
  weightGrams: number,
  primaryColor: string,
): THREE.CanvasTexture {
  const w = 512
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!

  // Clean matte white paper sticker base
  ctx.fillStyle = '#efefeb'
  ctx.fillRect(0, 0, w, h)

  // Crisp subtle paper edge border
  ctx.strokeStyle = 'rgba(0,0,0,0.16)'
  ctx.lineWidth = 5
  ctx.strokeRect(2.5, 2.5, w - 5, h - 5)

  // Bold high-contrast dark label typography
  const labelText = (materialLabel || 'PLA Basic').slice(0, 14)
  ctx.fillStyle = '#111417'
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  ctx.font = '800 50px Inter, -apple-system, BlinkMacSystemFont, sans-serif'
  ctx.fillText(labelText, 40, 46)

  // Filament swatch dot + subtitle
  ctx.fillStyle = primaryColor || '#00AE42'
  ctx.beginPath()
  ctx.arc(52, 118, 9, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = 'rgba(0,0,0,0.2)'
  ctx.lineWidth = 2
  ctx.stroke()

  ctx.fillStyle = '#2d3338'
  ctx.font = '700 22px JetBrains Mono, monospace'
  const weightTxt = weightGrams >= 1000 ? `${weightGrams / 1000}kg` : `${weightGrams}g`
  ctx.fillText([variantId || '1.75mm', weightTxt].filter(Boolean).join(' · '), 70, 107)

  // Iconic small black triangle pointer on the right pointing toward center hub
  ctx.fillStyle = '#1b1f23'
  ctx.beginPath()
  ctx.moveTo(w - 30, 88)
  ctx.lineTo(w - 14, 100)
  ctx.lineTo(w - 30, 112)
  ctx.closePath()
  ctx.fill()

  // Mini QR/data-matrix style square mark bottom-left
  const qrX = 44
  const qrY = 160
  const qrS = 44
  ctx.fillStyle = '#202428'
  ctx.fillRect(qrX, qrY, qrS, qrS)
  ctx.fillStyle = '#f6f6f3'
  const cell = qrS / 7
  for (let r = 1; r < 6; r++) {
    for (let c = 1; c < 6; c++) {
      if (hash2(r * 3 + 1, c * 5 + 2) > 0.48) {
        ctx.fillRect(qrX + c * cell, qrY + r * cell, cell, cell)
      }
    }
  }

  // Remaining-filament ruler gauge (800g  600g  400g  200g)
  const ticks = weightGrams <= 250
    ? ['200g', '150g', '100g', '50g']
    : weightGrams <= 500
      ? ['400g', '300g', '200g', '100g']
      : ['800g', '600g', '400g', '200g']

  const gaugeLeft = 112
  const gaugeRight = w - 42
  const gaugeSpan = gaugeRight - gaugeLeft
  const baseLineY = 204

  ctx.strokeStyle = '#23282c'
  ctx.fillStyle = '#23282c'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.font = '700 18px Inter, -apple-system, sans-serif'

  const minorCount = 16
  for (let i = 0; i <= minorCount; i++) {
    const x = gaugeLeft + (i / minorCount) * gaugeSpan
    const major = i % 4 === 0
    const mid = i % 2 === 0
    const th = major ? 28 : mid ? 18 : 11
    ctx.lineWidth = major ? 3.2 : 2
    ctx.beginPath()
    ctx.moveTo(x, baseLineY - th)
    ctx.lineTo(x, baseLineY)
    ctx.stroke()

    if (major && i < minorCount) {
      ctx.fillText(ticks[i / 4], x + 2, baseLineY - 34)
    }
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Generates the faint self-colored embossed twist-lock arrows and "LOCK" marking
 * molded into the light-gray reusable spool flange.
 */
function createFlangeEmbossTexture(): {
  map: THREE.CanvasTexture
  bumpMap: THREE.CanvasTexture
} {
  const size = 1024
  const cCanvas = document.createElement('canvas')
  cCanvas.width = size
  cCanvas.height = size
  const cCtx = cCanvas.getContext('2d')!
  cCtx.clearRect(0, 0, size, size)

  const bCanvas = document.createElement('canvas')
  bCanvas.width = size
  bCanvas.height = size
  const bCtx = bCanvas.getContext('2d')!
  bCtx.fillStyle = '#808080'
  bCtx.fillRect(0, 0, size, size)

  const drawText = (ctx: CanvasRenderingContext2D, fill: string) => {
    ctx.save()
    ctx.translate(size / 2, size / 2)
    ctx.fillStyle = fill
    ctx.strokeStyle = fill
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'

    // Subtle recycle/twist-lock ring arcs at inner hub collar
    ctx.lineWidth = 4
    for (const startDeg of [-145, 35]) {
      const a0 = (startDeg * Math.PI) / 180
      const a1 = ((startDeg + 46) * Math.PI) / 180
      const rr = size * 0.188
      ctx.beginPath()
      ctx.arc(0, 0, rr, a0, a1)
      ctx.stroke()

      const ex = Math.cos(a1) * rr
      const ey = Math.sin(a1) * rr
      const tx = -Math.sin(a1)
      const ty = Math.cos(a1)
      ctx.beginPath()
      ctx.moveTo(ex + tx * 10, ey + ty * 10)
      ctx.lineTo(ex - tx * 4 + Math.cos(a1) * 7, ey - ty * 4 + Math.sin(a1) * 7)
      ctx.lineTo(ex - tx * 4 - Math.cos(a1) * 7, ey - ty * 4 - Math.sin(a1) * 7)
      ctx.closePath()
      ctx.fill()
    }

    // Small embossed arrow/text marks near 6 o'clock solid border
    ctx.font = '600 22px Inter, -apple-system, sans-serif'
    ctx.fillText('↻  LOCK', 0, size * 0.415)
    ctx.restore()
  }

  drawText(cCtx, 'rgba(130, 134, 138, 0.22)')
  drawText(bCtx, '#d4d4d4')

  const map = new THREE.CanvasTexture(cCanvas)
  map.colorSpace = THREE.SRGBColorSpace
  const bumpMap = new THREE.CanvasTexture(bCanvas)
  return { map, bumpMap }
}

/**
 * Generates a realistic circular HF 13.56 MHz PET wet-inlay RFID sticker texture:
 * frosted white disc, concentric copper-amber etched spiral coil traces, silver
 * jumper bridge, central silicon IC chip, and subtle emerald accent border.
 */
function createRfidTagTexture(): THREE.CanvasTexture {
  const size = 512
  const cx = size / 2
  const cy = size / 2
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!

  // Clean frosted-white PET substrate filling the circular cylinder cap
  const bg = ctx.createRadialGradient(cx - 48, cy - 52, 24, cx, cy, size * 0.5)
  bg.addColorStop(0, '#ffffff')
  bg.addColorStop(0.68, '#f1f5f3')
  bg.addColorStop(1, '#dde5e1')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, size, size)

  // Subtle concentric adhesive/substrate grain
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.04)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.43, 0, Math.PI * 2)
  ctx.stroke()

  // Crisp emerald perimeter accent ring so tag pops against brown cardboard & light-gray plastic
  ctx.strokeStyle = '#10b981'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.478, 0, Math.PI * 2)
  ctx.stroke()

  ctx.strokeStyle = 'rgba(6, 95, 70, 0.35)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.arc(cx, cy, size * 0.456, 0, Math.PI * 2)
  ctx.stroke()

  // Silver under-pass jumper bridge connecting outer coil turn across to center IC chip
  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#94a3b8'
  ctx.lineWidth = 10
  ctx.beginPath()
  ctx.moveTo(cx + 12, cy - 4)
  ctx.lineTo(cx + 210, cy - 4)
  ctx.stroke()
  ctx.strokeStyle = '#e2e8f0'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(cx + 14, cy - 6)
  ctx.lineTo(cx + 208, cy - 6)
  ctx.stroke()
  ctx.restore()

  // Etched HF 13.56 MHz concentric copper-amber spiral antenna coil (7 tight turns)
  const turns = 7
  const outerR = size * 0.42
  const innerR = size * 0.215
  const steps = turns * 84

  const drawSpiral = (color: string, width: number, offsetX = 0, offsetY = 0) => {
    ctx.beginPath()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps
      const angle = t * turns * Math.PI * 2
      const r = innerR + (outerR - innerR) * t
      const x = cx + offsetX + Math.cos(angle) * r
      const y = cy + offsetY + Math.sin(angle) * r
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.lineCap = 'round'
    ctx.stroke()
  }

  // Slight dark etched shadow edge, rich copper trace, and subtle bright metallic highlight
  drawSpiral('rgba(101, 56, 18, 0.35)', 10.5, 0.8, 1.2)
  drawSpiral('#b86f2c', 8.5)
  drawSpiral('#e6ad6e', 2.4, -0.7, -0.7)

  // Inner copper lead-in trace to the silicon IC die
  ctx.strokeStyle = '#b86f2c'
  ctx.lineWidth = 7
  ctx.beginPath()
  ctx.moveTo(cx + innerR, cy + 4)
  ctx.lineTo(cx + 28, cy + 4)
  ctx.stroke()

  // Outer return bond pad crossing the jumper trace
  ctx.fillStyle = '#c87d36'
  ctx.beginPath()
  ctx.arc(cx + outerR - 2, cy - 4, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#cbd5e1'
  ctx.beginPath()
  ctx.arc(cx + outerR - 2, cy - 4, 4, 0, Math.PI * 2)
  ctx.fill()

  // Center silicon IC chip bridge package
  ctx.fillStyle = '#cbd5e1'
  ctx.fillRect(cx - 32, cy - 16, 64, 32)
  ctx.strokeStyle = '#64748b'
  ctx.lineWidth = 2.5
  ctx.strokeRect(cx - 32, cy - 16, 64, 32)

  // Gold/silver side bond pads
  ctx.fillStyle = '#d9934c'
  ctx.fillRect(cx - 34, cy - 9, 12, 18)
  ctx.fillRect(cx + 22, cy - 9, 12, 18)

  // Dark epoxy IC silicon die
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(cx - 17, cy - 13, 34, 26)
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)'
  ctx.fillRect(cx - 13, cy - 9, 10, 4)

  // Subtle HF micro label inside the blank core ring
  ctx.fillStyle = '#0f766e'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '800 22px JetBrains Mono, ui-monospace, monospace'
  ctx.fillText('HF 13.56', cx, cy + 56)
  ctx.fillStyle = '#475569'
  ctx.font = '700 17px Inter, -apple-system, sans-serif'
  ctx.fillText('RFID INLAY', cx, cy - 56)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Generates a dashed radial ring texture (transparent gaps, crisp solid dashes)
 * for flat warning rings on the spool flange faces.
 */
function createRadialDashTexture(colorHex: string, dashes = 40): THREE.CanvasTexture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, size, size)

  const cx = size / 2
  const cy = size / 2
  const step = (Math.PI * 2) / dashes

  ctx.strokeStyle = colorHex
  ctx.lineWidth = 42
  for (let i = 0; i < dashes; i++) {
    const a0 = i * step + step * 0.14
    const a1 = i * step + step * 0.72
    ctx.beginPath()
    ctx.arc(cx, cy, size * 0.455, a0, a1)
    ctx.stroke()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/**
 * Generates a crisp repeating dashed red stripe texture for the outer cylindrical
 * spool rim where AMS drive rollers contact the spool.
 */
function createRimWrapDashTexture(): THREE.CanvasTexture {
  const w = 512
  const h = 64
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)

  // Translucent red tint across the rim band with crisp diagonal hazard dashes
  ctx.fillStyle = 'rgba(239, 68, 68, 0.34)'
  ctx.fillRect(0, 0, w, h)

  ctx.fillStyle = 'rgba(239, 68, 68, 0.92)'
  const period = 32
  for (let x = -h; x < w + h; x += period) {
    ctx.beginPath()
    ctx.moveTo(x, h)
    ctx.lineTo(x + 14, h)
    ctx.lineTo(x + 14 + 26, 0)
    ctx.lineTo(x + 26, 0)
    ctx.closePath()
    ctx.fill()
  }

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  tex.repeat.set(8, 1)
  tex.anisotropy = 4
  return tex
}

/**
 * Generates a compact crisp pill badge for the radial bore-to-tag caliper bar.
 */
function createDimensionBadgeTexture(label: string, variant: 'emerald' | 'inner' = 'emerald'): THREE.CanvasTexture {
  const w = 280
  const h = 72
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, w, h)

  const pad = 6
  const r = 22
  ctx.fillStyle = variant === 'inner' ? 'rgba(6, 95, 70, 0.96)' : 'rgba(6, 78, 59, 0.94)'
  ctx.strokeStyle = variant === 'inner' ? '#6ee7b7' : '#34d399'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.roundRect(pad, pad, w - pad * 2, h - pad * 2, r)
  ctx.fill()
  ctx.stroke()

  ctx.fillStyle = '#ecfdf5'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font =
    variant === 'inner'
      ? '700 28px Inter, -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans CJK TC", sans-serif'
      : '800 30px JetBrains Mono, ui-monospace, monospace'
  ctx.fillText(label, w / 2, h / 2 + 1)

  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function getFocusPresetPose(
  target: SpoolGuideFocusTarget,
  baseZ: number,
): { euler: THREE.Euler; zoomZ: number } {
  switch (target) {
    case 'inner-tag':
      return { euler: new THREE.Euler(0.14, -0.44, 0.0, 'YXZ'), zoomZ: 2.75 }
    case 'side':
      return { euler: new THREE.Euler(0.05, -Math.PI / 2 + 0.16, 0.0, 'YXZ'), zoomZ: 3.7 }
    case 'core':
      return { euler: new THREE.Euler(0.1, -0.46, 0.0, 'YXZ'), zoomZ: 3.55 }
    case 'rim-warning':
      return { euler: new THREE.Euler(0.52, -0.88, 0.1, 'YXZ'), zoomZ: 3.9 }
    case 'hero':
    default:
      return { euler: new THREE.Euler(0.2, -0.52, 0.03, 'YXZ'), zoomZ: baseZ }
  }
}


/**
 * Builds the dense orthogonal rounded-square perforation grid across the flange
 * annulus with true 3D hole-wall depth AND raised orthogonal waffle ribs on the
 * inner face (facing the filament), matching the real Bambu Lab spool photo.
 */
function buildPerforatedFlangeGridGeometry(): {
  gridGeo: THREE.BufferGeometry
  ribsGeo: THREE.BufferGeometry
} {
  const pitch = 0.0415
  const halfCell = pitch / 2
  const zFront = FLANGE_DEPTH / 2 - 0.002 // +0.020 outer smooth face
  const zBackWeb = -FLANGE_DEPTH / 2 + 0.015 // -0.007 crisper thinner perforated web
  const zBackRib = -FLANGE_DEPTH / 2 + 0.002 // -0.020 raised inner waffle ribs recessed inside rim

  const positions: number[] = []
  const uvs: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  let vertCount = 0

  const ribPositions: number[] = []
  const ribIndices: number[] = []
  let ribVertCount = 0

  const addVert = (x: number, y: number, z: number, shade = 1.0): number => {
    positions.push(x, y, z)
    uvs.push((x / OUTER_R) * 0.5 + 0.5, (y / OUTER_R) * 0.5 + 0.5)
    colors.push(shade, shade, shade)
    return vertCount++
  }

  const addRibBox = (cx: number, cy: number, hw: number, hh: number, z0: number, z1: number) => {
    const x0 = cx - hw
    const x1 = cx + hw
    const y0 = cy - hh
    const y1 = cy + hh
    const base = ribVertCount
    // Back face (-Z) & 4 sides (front touches web)
    const p = [
      [x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0],
      [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1],
    ]
    for (const v of p) ribPositions.push(v[0], v[1], v[2])
    ribVertCount += 8
    // -Z face (outward toward filament)
    ribIndices.push(base + 0, base + 2, base + 1, base + 0, base + 3, base + 2)
    // -Y side
    ribIndices.push(base + 0, base + 1, base + 5, base + 0, base + 5, base + 4)
    // +X side
    ribIndices.push(base + 1, base + 2, base + 6, base + 1, base + 6, base + 5)
    // +Y side
    ribIndices.push(base + 2, base + 3, base + 7, base + 2, base + 7, base + 6)
    // -X side
    ribIndices.push(base + 3, base + 0, base + 4, base + 3, base + 4, base + 7)
  }

  const nMax = Math.ceil(PERF_OUTER_R / pitch) + 1
  const ribHalfThick = 0.0042

  for (let iy = -nMax; iy <= nMax; iy++) {
    for (let ix = -nMax; ix <= nMax; ix++) {
      const cx = ix * pitch
      const cy = iy * pitch
      const dist = Math.hypot(cx, cy)

      // Skip cells far outside the annulus (outer rim & inner hub cover the boundary overlap)
      if (dist > PERF_OUTER_R + pitch * 0.42 || dist < PERF_INNER_R - pitch * 0.42) continue

      const spaceToOut = PERF_OUTER_R - dist
      const spaceToIn = dist - PERF_INNER_R
      const margin = Math.min(spaceToOut, spaceToIn)

      // Smoothly shrink edge holes right at the circular rim/collar border (just like the photo!)
      let holeRatio = 0.64
      if (margin < halfCell * 0.65) {
        const t = (margin + halfCell * 0.45) / (halfCell * 1.1)
        if (t <= 0.25) {
          // Solid border transition cell (no hole)
          const b0 = addVert(cx - halfCell, cy - halfCell, zFront, 1.0)
          const b1 = addVert(cx + halfCell, cy - halfCell, zFront, 1.0)
          const b2 = addVert(cx + halfCell, cy + halfCell, zFront, 1.0)
          const b3 = addVert(cx - halfCell, cy + halfCell, zFront, 1.0)
          indices.push(b0, b1, b2, b0, b2, b3)

          const k0 = addVert(cx - halfCell, cy - halfCell, zBackWeb, 0.86)
          const k1 = addVert(cx + halfCell, cy - halfCell, zBackWeb, 0.86)
          const k2 = addVert(cx + halfCell, cy + halfCell, zBackWeb, 0.86)
          const k3 = addVert(cx - halfCell, cy + halfCell, zBackWeb, 0.86)
          indices.push(k0, k2, k1, k0, k3, k2)
          continue
        }
        holeRatio = 0.24 + Math.min(1, t) * 0.40
      }

      const H = halfCell * holeRatio
      const k = H * 0.83 // rounded-square corner diagonal factor

      // 8 outer cell vertices (CCW)
      const ox = [0, halfCell, halfCell, halfCell, 0, -halfCell, -halfCell, -halfCell]
      const oy = [-halfCell, -halfCell, 0, halfCell, halfCell, halfCell, 0, -halfCell]

      // 8 rounded-square hole vertices (CCW)
      const hx = [0, k, H, k, 0, -k, -H, -k]
      const hy = [-H, -k, 0, k, H, k, 0, -k]

      const ofIdx: number[] = []
      const obIdx: number[] = []
      const hfIdx: number[] = []
      const hbIdx: number[] = []
      const wfIdx: number[] = []
      const wbIdx: number[] = []

      for (let i = 0; i < 8; i++) {
        ofIdx.push(addVert(cx + ox[i], cy + oy[i], zFront, 1.0))
        obIdx.push(addVert(cx + ox[i], cy + oy[i], zBackWeb, 0.86))
        hfIdx.push(addVert(cx + hx[i], cy + hy[i], zFront, 0.94))
        hbIdx.push(addVert(cx + hx[i], cy + hy[i], zBackWeb, 0.72))
        // Darker AO verts for the hole tunnel walls so perforations read razor-sharp
        wfIdx.push(addVert(cx + hx[i], cy + hy[i], zFront, 0.74))
        wbIdx.push(addVert(cx + hx[i], cy + hy[i], zBackWeb, 0.50))
      }

      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8
        // Front face (+Z)
        indices.push(ofIdx[i], ofIdx[j], hfIdx[j], ofIdx[i], hfIdx[j], hfIdx[i])
        // Back web face (-Z)
        indices.push(obIdx[i], hbIdx[j], obIdx[j], obIdx[i], hbIdx[i], hbIdx[j])
        // Hole tunnel wall (inward facing, shaded with AO)
        indices.push(wfIdx[i], wfIdx[j], wbIdx[j], wfIdx[i], wbIdx[j], wbIdx[i])
      }

      // Add subtle raised waffle ribs around cell perimeter on inner face (-Z)
      if (dist < PERF_OUTER_R - halfCell * 0.95 && dist > PERF_INNER_R + halfCell * 0.75) {
        addRibBox(cx, cy + halfCell, halfCell, ribHalfThick, zBackRib, zBackWeb + 0.001)
        addRibBox(cx + halfCell, cy, ribHalfThick, halfCell, zBackRib, zBackWeb + 0.001)
      }
    }
  }

  const gridGeo = new THREE.BufferGeometry()
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  gridGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  gridGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  gridGeo.setIndex(indices)
  gridGeo.computeVertexNormals()

  const ribsGeo = new THREE.BufferGeometry()
  ribsGeo.setAttribute('position', new THREE.Float32BufferAttribute(ribPositions, 3))
  ribsGeo.setIndex(ribIndices)
  ribsGeo.computeVertexNormals()

  return { gridGeo, ribsGeo }
}

/**
 * Builds the solid outer flange rim with real cut-through filament anchor holes
 * (2 at 12 o'clock, 2 at 6 o'clock) plus sculpted chamfered rim lip.
 */
function buildOuterRimGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  shape.absarc(0, 0, OUTER_R - 0.004, 0, Math.PI * 2, false)

  const innerHole = new THREE.Path()
  innerHole.absarc(0, 0, PERF_OUTER_R - 0.006, 0, Math.PI * 2, true)
  shape.holes.push(innerHole)

  // 4 real filament retainer holes matching the reference photo (2 top + 2 bottom)
  const holeCenters: Array<[number, number]> = [
    [-ANCHOR_HOLE_X, ANCHOR_HOLE_Y],
    [ANCHOR_HOLE_X, ANCHOR_HOLE_Y],
    [-ANCHOR_HOLE_X, -ANCHOR_HOLE_Y],
    [ANCHOR_HOLE_X, -ANCHOR_HOLE_Y],
  ]
  for (const [hx, hy] of holeCenters) {
    const h = new THREE.Path()
    h.absarc(hx, hy, ANCHOR_HOLE_R, 0, Math.PI * 2, true)
    shape.holes.push(h)
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: FLANGE_DEPTH - 0.008,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.004,
    bevelSegments: 3,
    curveSegments: 96,
  })
  geo.center()
  return geo
}

/**
 * Sculpted rounded outer lip bead encircling the flange perimeter.
 */
function buildOuterBeadGeometry(): THREE.LatheGeometry {
  const r0 = OUTER_R - 0.014
  const r1 = OUTER_R + 0.004
  const hz = FLANGE_DEPTH / 2 + 0.004
  const pts = [
    new THREE.Vector2(r0, -hz + 0.004),
    new THREE.Vector2(r0 + 0.006, -hz),
    new THREE.Vector2(r1 - 0.003, -hz + 0.003),
    new THREE.Vector2(r1, -hz * 0.45),
    new THREE.Vector2(r1, hz * 0.45),
    new THREE.Vector2(r1 - 0.003, hz - 0.003),
    new THREE.Vector2(r0 + 0.006, hz),
    new THREE.Vector2(r0, hz - 0.004),
  ]
  const geo = new THREE.LatheGeometry(pts, 112)
  geo.rotateX(Math.PI / 2)
  return geo
}

/**
 * Sculpted stepped inner hub collar matching the real Bambu twist-lock bore.
 * Oriented so +Z faces outward away from the filament.
 */
function buildInnerCollarGeometry(): THREE.LatheGeometry {
  const hz = FLANGE_DEPTH / 2
  const pts = [
    // Inner face (facing filament cavity)
    new THREE.Vector2(COLLAR_OUTER_R + 0.004, -hz - 0.002),
    new THREE.Vector2(CORE_OUTER_R - 0.005, -hz - 0.004),
    new THREE.Vector2(CORE_INNER_R - 0.018, -hz - 0.014),
    // Inner bore sleeve lip extending halfway toward center seam
    new THREE.Vector2(BORE_R + 0.022, -hz - 0.018),
    new THREE.Vector2(BORE_R + 0.012, -FLANGE_CENTER_Z + 0.012),
    new THREE.Vector2(BORE_R, -FLANGE_CENTER_Z + 0.012),
    // Bore wall back up to outer face
    new THREE.Vector2(BORE_R, hz - 0.008),
    new THREE.Vector2(BORE_R + 0.014, hz + 0.004),
    new THREE.Vector2(BORE_R + 0.044, hz + 0.004),
    // Authentic recessed ring dish around the center hole
    new THREE.Vector2(BORE_R + 0.056, hz - 0.006),
    new THREE.Vector2(COLLAR_OUTER_R - 0.058, hz - 0.006),
    new THREE.Vector2(COLLAR_OUTER_R - 0.042, hz + 0.002),
    new THREE.Vector2(COLLAR_OUTER_R + 0.006, hz + 0.001),
    new THREE.Vector2(COLLAR_OUTER_R + 0.004, -hz - 0.002),
  ]
  pts.reverse()
  const geo = new THREE.LatheGeometry(pts, 84)
  geo.rotateX(Math.PI / 2)
  return geo
}

/**
 * Die-cut rounded-pill paper sticker shape matching the real Bambu spool label.
 */
function buildLabelStickerGeometry(): THREE.ExtrudeGeometry {
  const w = 0.42
  const h = 0.205
  const r = 0.036
  const shape = new THREE.Shape()
  const x0 = -w / 2
  const y0 = -h / 2
  shape.moveTo(x0 + r, y0)
  shape.lineTo(x0 + w - r, y0)
  shape.quadraticCurveTo(x0 + w, y0, x0 + w, y0 + r)
  shape.lineTo(x0 + w, y0 + h - r)
  shape.quadraticCurveTo(x0 + w, y0 + h, x0 + w - r, y0 + h)
  shape.lineTo(x0 + r, y0 + h)
  shape.quadraticCurveTo(x0, y0 + h, x0, y0 + h - r)
  shape.lineTo(x0, y0 + r)
  shape.quadraticCurveTo(x0, y0, x0 + r, y0)

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0038,
    bevelEnabled: false,
    curveSegments: 16,
  })
  geo.center()

  // Normalize UVs strictly to [0..1] across sticker bounds
  const pos = geo.attributes.position
  const uv = geo.attributes.uv
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h)
  }
  uv.needsUpdate = true
  return geo
}

/**
 * Builds the physical 3D wound filament cylinder with real single-start helical
 * 1.75mm rounded strand ridges and subtle organic machine-wind variation.
 */
function buildHelicalFilamentGeometry(baseR: number): THREE.BufferGeometry {
  const radialSegs = 128
  const axialSegs = FIL_TURNS * 7 // 7 rings per turn = smooth rounded thread crests & valleys
  const strandAmp = 0.0102 // crisp physical 1.75mm thread relief at 200mm scale

  const cols = radialSegs + 1
  const rows = axialSegs + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const indices: number[] = []

  // Seeded organic wobble per winding turn so it looks machine-wound, not sterile CG
  const turnJitter = new Float32Array(FIL_TURNS + 4)
  for (let i = 0; i < turnJitter.length; i++) {
    turnJitter[i] = (hash1(i * 3.19 + 0.7) - 0.5) * 0.0024
  }

  for (let iy = 0; iy < rows; iy++) {
    const v = iy / axialSegs
    const z = (v - 0.5) * FIL_WIDTH
    // Slight crown tuck right next to the flange inner walls
    const edgeDist = Math.min(v, 1 - v)
    const wallTuck = edgeDist < 0.04 ? (1 - edgeDist / 0.04) * 0.0045 : 0

    for (let ix = 0; ix < cols; ix++) {
      const u = ix / radialSegs
      const theta = u * Math.PI * 2
      const phase = v * FIL_TURNS + u
      const turnIdx = Math.floor(phase)
      const f = phase - turnIdx
      const t = f * 2 - 1 // -1..+1
      const dome = Math.sqrt(Math.max(0, 1 - t * t))

      // Subtle periodic cross-winding layer bulge (wraps seamlessly at u=0/u=1!)
      const layerWave = Math.sin(theta * 2 + v * 10.5) * 0.0014 + Math.sin(theta * 3 - v * 6.0) * 0.0009
      const jitter = turnJitter[Math.abs(turnIdx) % turnJitter.length]

      const r = baseR - wallTuck + (dome - 0.65) * strandAmp + layerWave + jitter
      const pIdx = (iy * cols + ix) * 3
      positions[pIdx] = Math.cos(theta) * r
      positions[pIdx + 1] = Math.sin(theta) * r
      positions[pIdx + 2] = z

      const uvIdx = (iy * cols + ix) * 2
      uvs[uvIdx] = u
      uvs[uvIdx + 1] = v
    }
  }

  for (let iy = 0; iy < axialSegs; iy++) {
    for (let ix = 0; ix < radialSegs; ix++) {
      const a = iy * cols + ix
      const b = a + 1
      const c = a + cols
      const d = c + 1
      indices.push(a, b, c, b, d, c)
    }
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()

  // Stitch seam normals between u=0 and u=1 so there is zero visible wrap seam
  const norm = geo.attributes.normal as THREE.BufferAttribute
  for (let iy = 0; iy < rows; iy++) {
    const i0 = iy * cols
    const i1 = iy * cols + radialSegs
    const nx = norm.getX(i0) + norm.getX(i1)
    const ny = norm.getY(i0) + norm.getY(i1)
    const nz = norm.getZ(i0) + norm.getZ(i1)
    const len = Math.hypot(nx, ny, nz) || 1
    norm.setXYZ(i0, nx / len, ny / len, nz / len)
    norm.setXYZ(i1, nx / len, ny / len, nz / len)
  }
  norm.needsUpdate = true
  return geo
}

/**
 * Builds the 3D filament end/tail emerging tangentially from the top coil,
 * threaded cleanly through the real top-right flange anchor hole.
 */
function buildFilamentTailGeometry(filOuterR: number): THREE.TubeGeometry {
  const startAngle = Math.PI * 0.5 + 0.42
  const midAngle = Math.PI * 0.5 + 0.14
  const rCoil = filOuterR + 0.004

  const pts = [
    new THREE.Vector3(Math.cos(startAngle) * rCoil, Math.sin(startAngle) * rCoil, 0.08),
    new THREE.Vector3(Math.cos(startAngle - 0.18) * (rCoil + 0.006), Math.sin(startAngle - 0.18) * (rCoil + 0.006), 0.16),
    new THREE.Vector3(Math.cos(midAngle) * (rCoil + 0.012), Math.sin(midAngle) * (rCoil + 0.012), 0.235),
    new THREE.Vector3(ANCHOR_HOLE_X * 0.85, (rCoil + ANCHOR_HOLE_Y) * 0.5, FLANGE_INNER_Z - 0.01),
    new THREE.Vector3(ANCHOR_HOLE_X, ANCHOR_HOLE_Y, FLANGE_CENTER_Z),
    new THREE.Vector3(ANCHOR_HOLE_X + 0.004, ANCHOR_HOLE_Y + 0.002, FLANGE_OUTER_Z + 0.025),
    new THREE.Vector3(ANCHOR_HOLE_X + 0.024, ANCHOR_HOLE_Y - 0.018, FLANGE_OUTER_Z + 0.056),
  ]

  const curve = new THREE.CatmullRomCurve3(pts)
  return new THREE.TubeGeometry(curve, 36, 0.0088, 12, false)
}

/**
 * Builds a complete molded Bambu Lab reusable spool flange half (outer rim with
 * anchor holes, outer chamfer bead, dense perforated grid, inner waffle ribs,
 * sculpted hub collar, and embossed markings). Outer face points along +Z.
 */
function buildFlangeHalf(
  shared: {
    rimGeo: THREE.ExtrudeGeometry
    beadGeo: THREE.LatheGeometry
    gridGeo: THREE.BufferGeometry
    ribsGeo: THREE.BufferGeometry
    collarGeo: THREE.LatheGeometry
    embossGeo: THREE.PlaneGeometry
    plasticMat: THREE.MeshPhysicalMaterial
    gridMat: THREE.MeshPhysicalMaterial
    ribMat: THREE.MeshStandardMaterial
    embossMat: THREE.MeshStandardMaterial
  },
): THREE.Group {
  const half = new THREE.Group()

  half.add(new THREE.Mesh(shared.rimGeo, shared.plasticMat))
  half.add(new THREE.Mesh(shared.beadGeo, shared.plasticMat))
  half.add(new THREE.Mesh(shared.gridGeo, shared.gridMat))
  half.add(new THREE.Mesh(shared.ribsGeo, shared.ribMat))
  half.add(new THREE.Mesh(shared.collarGeo, shared.plasticMat))

  const emboss = new THREE.Mesh(shared.embossGeo, shared.embossMat)
  emboss.position.z = FLANGE_DEPTH / 2 + 0.0022
  half.add(emboss)

  return half
}

function setMatOpacityState(
  mat: THREE.Material & { opacity: number; transparent: boolean; depthWrite: boolean },
  opacity: number,
  transparent: boolean,
  depthWrite: boolean,
) {
  const needsRecompile = mat.transparent !== transparent
  mat.opacity = opacity
  mat.transparent = transparent
  mat.depthWrite = depthWrite
  if (needsRecompile) mat.needsUpdate = true
}

function applySpoolViewMode(
  dyn: DynamicRefs | null,
  gr: GuideRefs | null,
  mode: SpoolGuideViewMode,
) {
  if (gr) {
    gr.frontFlange.position.z = FLANGE_CENTER_Z
    gr.frontFlange.visible = mode !== 'core'

    if (mode === 'full') {
      setMatOpacityState(gr.frontPlasticMat, 1, false, true)
      setMatOpacityState(gr.frontGridMat, 1, false, true)
      setMatOpacityState(gr.frontRibMat, 1, false, true)
      setMatOpacityState(gr.frontEmbossMat, 1, true, false)
      gr.frontFlange.children.forEach((child) => {
        child.renderOrder = 0
      })
    } else if (mode === 'cutaway') {
      const flangeOpacity = 0.32
      setMatOpacityState(gr.frontPlasticMat, flangeOpacity, true, false)
      setMatOpacityState(gr.frontGridMat, flangeOpacity, true, false)
      setMatOpacityState(gr.frontRibMat, flangeOpacity, true, false)
      setMatOpacityState(gr.frontEmbossMat, flangeOpacity, true, false)
      gr.frontFlange.children.forEach((child) => {
        child.renderOrder = 5
      })
    }
  }

  if (dyn) {
    const showFil = mode !== 'core'
    if (dyn.filBody) {
      dyn.filBody.visible = showFil
      dyn.filBody.renderOrder = mode === 'cutaway' ? 1 : 0
    }
    if (dyn.filRingFront) {
      dyn.filRingFront.visible = showFil
      dyn.filRingFront.renderOrder = mode === 'cutaway' ? 1 : 0
    }
    if (dyn.filRingBack) {
      dyn.filRingBack.visible = showFil
      dyn.filRingBack.renderOrder = mode === 'cutaway' ? 1 : 0
    }
    if (dyn.tailMesh) {
      dyn.tailMesh.visible = showFil
      dyn.tailMesh.renderOrder = mode === 'cutaway' ? 1 : 0
    }

    if (mode === 'full') {
      const filTrans = dyn.baseOpacity < 1
      if (dyn.filMat) setMatOpacityState(dyn.filMat, dyn.baseOpacity, filTrans, true)
      if (dyn.sideMat) setMatOpacityState(dyn.sideMat, dyn.baseOpacity, filTrans, true)
      if (dyn.tailMat) setMatOpacityState(dyn.tailMat, dyn.baseOpacity, filTrans, true)
      if (dyn.labelFront) {
        dyn.labelFront.visible = true
        dyn.labelFront.renderOrder = 0
      }
      if (dyn.labelMat) setMatOpacityState(dyn.labelMat, 1, false, true)
    } else if (mode === 'cutaway') {
      if (dyn.filMat) setMatOpacityState(dyn.filMat, 0.2, true, false)
      if (dyn.sideMat) setMatOpacityState(dyn.sideMat, 0.2, true, false)
      if (dyn.tailMat) setMatOpacityState(dyn.tailMat, 0.2, true, false)
      if (dyn.labelFront) {
        dyn.labelFront.visible = true
        dyn.labelFront.renderOrder = 6
      }
      if (dyn.labelMat) setMatOpacityState(dyn.labelMat, 0.35, true, false)
    } else {
      if (dyn.labelFront) dyn.labelFront.visible = false
    }
  }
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
  guide,
}) => {
  const { t } = useI18n()
  const mountRef = useRef<HTMLDivElement | null>(null)
  const dynamicRef = useRef<DynamicRefs | null>(null)
  const guideRef = useRef<GuideRefs | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)
  const [sceneVersion, setSceneVersion] = useState(0)
  const [sceneReady, setSceneReady] = useState(false)
  const sceneReadyRef = useRef(false)
  const [autoRotate, setAutoRotate] = useState(autoRotateDefault)
  const autoRotateRef = useRef(autoRotateDefault)
  const resetFnRef = useRef<(() => void) | null>(null)
  const focusFnRef = useRef<((target: SpoolGuideFocusTarget) => void) | null>(null)
  const resizeFnRef = useRef<(() => void) | null>(null)
  const heightRef = useRef(height)
  const lastFocusNonceRef = useRef<number | undefined>(undefined)

  // Extract primitive guide fields so inline object literals don't thrash textures/effects
  const hasGuide = Boolean(guide)
  const showTags = guide?.showTags ?? false
  const tagCount: 1 | 2 = guide?.tagCount === 1 ? 1 : 2
  const rawTagDia = guide?.tagDiameterMm ?? 25
  const tagDiameterMm = Number.isFinite(rawTagDia) ? Math.max(14, Math.min(36, rawTagDia)) : 25
  const viewMode: SpoolGuideViewMode = guide?.viewMode ?? 'full'
  const showZones = guide?.showZones ?? false
  const innerLabel = guide?.innerLabel ?? 'INNER FACE'
  const focusTarget = guide?.focusPreset?.target
  const focusNonce = guide?.focusPreset?.nonce

  const effectiveViewMode: SpoolGuideViewMode = hasGuide ? viewMode : 'full'
  const guideEnabledRef = useRef(hasGuide)
  const viewModeRef = useRef<SpoolGuideViewMode>(effectiveViewMode)

  useEffect(() => {
    autoRotateRef.current = autoRotate
  }, [autoRotate])

  useEffect(() => {
    guideEnabledRef.current = hasGuide
  }, [hasGuide])

  useEffect(() => {
    viewModeRef.current = effectiveViewMode
  }, [effectiveViewMode])

  useEffect(() => {
    heightRef.current = height
    resizeFnRef.current?.()
  }, [height])

  const colorKey = colors.join(',')

  // 1. Mount ONE persistent WebGLRenderer + PMREM studio environment + detailed Bambu spool + trackball controls
  // Deferred past first paint so opening Inspector or Guide never stalls the UI transition.
  useEffect(() => {
    const container = mountRef.current
    if (!container) return

    let cancelled = false
    let cleanupScene: (() => void) | null = null
    let rafA = 0
    let rafB = 0
    let timerId = 0

    sceneReadyRef.current = false
    setSceneReady(false)

    const initScene = () => {
      if (cancelled || !mountRef.current) return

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
    const initialHeight = fullscreen ? Math.max(240, container.clientHeight) : heightRef.current
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    renderer.setPixelRatio(dpr)
    renderer.setSize(width, initialHeight)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.86
    dom.style.display = 'block'
    dom.style.width = '100%'
    dom.style.height = '100%'
    dom.style.touchAction = 'none'
    dom.style.cursor = 'grab'

    container.innerHTML = ''
    container.appendChild(dom)

    const scene = new THREE.Scene()
    const pmrem = new THREE.PMREMGenerator(renderer)
    const roomEnv = new RoomEnvironment()
    const envTarget = pmrem.fromScene(roomEnv, 0.04)
    scene.environment = envTarget.texture
    roomEnv.dispose()

    const camera = new THREE.PerspectiveCamera(34, width / initialHeight, 0.1, 100)
    // At fov=34, z=3.85 gives half-height 1.18 (> outerR 1.0) for clean unclipped framing;
    // on near-square mobile canvases (aspect < 1.18) pull slightly further back for hint clearance.
    const baseZ = fullscreen ? 3.85 : 3.95
    const getBaseZForAspect = (aspect: number) => (aspect < 1.18 ? Math.max(baseZ, 4.45) : baseZ)
    camera.position.set(0, 0, getBaseZForAspect(camera.aspect))

    // Balanced studio lighting paired with RoomEnvironment (avoids blown-out white spool highlights)
    const hemi = new THREE.HemisphereLight(0xf6f8fb, 0x3b434b, 0.28)
    scene.add(hemi)

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.18)
    keyLight.position.set(3.4, 4.0, 4.4)
    scene.add(keyLight)

    const fillLight = new THREE.DirectionalLight(0xeef4fc, 0.28)
    fillLight.position.set(-3.2, -1.8, 3.0)
    scene.add(fillLight)

    const rimLight = new THREE.DirectionalLight(0xe8eef6, 0.56)
    rimLight.position.set(-2.8, 2.2, -3.6)
    scene.add(rimLight)

    const spool = new THREE.Group()
    // Hero 3/4 view; clean oblique angle in Guide mode showing open back flange inner wall & core
    const initialQuat = new THREE.Quaternion().setFromEuler(
      guideEnabledRef.current
        ? new THREE.Euler(0.2, -0.52, 0.03, 'YXZ')
        : new THREE.Euler(0.24, -0.58, 0.04, 'YXZ'),
    )
    spool.quaternion.copy(initialQuat)
    scene.add(spool)

    // Authentic Bambu Lab light-gray / off-white PC/ABS reusable spool textures & materials
    const plasticTex = createSpoolPlasticTextures()
    const plasticMat = new THREE.MeshPhysicalMaterial({
      color: 0xc9c9c4,
      roughness: 0.52,
      roughnessMap: plasticTex.roughnessMap,
      bumpMap: plasticTex.bumpMap,
      bumpScale: 0.0028,
      metalness: 0.03,
      clearcoat: 0.12,
      clearcoatRoughness: 0.48,
      envMapIntensity: 0.38,
    })

    const gridMat = plasticMat.clone()
    gridMat.vertexColors = true

    // Slightly darker shade on inner waffle ribs for realistic molded cavity depth
    const ribMat = new THREE.MeshStandardMaterial({
      color: 0xb6b6b0,
      roughness: 0.62,
      metalness: 0.03,
      envMapIntensity: 0.30,
    })

    const embossTex = createFlangeEmbossTexture()
    const embossMat = new THREE.MeshStandardMaterial({
      map: embossTex.map,
      bumpMap: embossTex.bumpMap,
      bumpScale: 0.005,
      roughness: 0.48,
      metalness: 0.03,
      envMapIntensity: 0.25,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })

    // Cloned front-flange materials so cutaway/core modes fade ONLY +Z while keeping backFlange solid
    const frontPlasticMat = plasticMat.clone()
    const frontGridMat = gridMat.clone()
    const frontRibMat = ribMat.clone()
    const frontEmbossMat = embossMat.clone()

    const { gridGeo, ribsGeo } = buildPerforatedFlangeGridGeometry()
    const rimGeo = buildOuterRimGeometry()
    const beadGeo = buildOuterBeadGeometry()
    const collarGeo = buildInnerCollarGeometry()
    const embossGeo = new THREE.PlaneGeometry(OUTER_R * 1.98, OUTER_R * 1.98)

    const frontFlange = buildFlangeHalf({
      rimGeo,
      beadGeo,
      gridGeo,
      ribsGeo,
      collarGeo,
      embossGeo,
      plasticMat: frontPlasticMat,
      gridMat: frontGridMat,
      ribMat: frontRibMat,
      embossMat: frontEmbossMat,
    })
    frontFlange.position.z = FLANGE_CENTER_Z
    spool.add(frontFlange)

    const backFlange = buildFlangeHalf({
      rimGeo,
      beadGeo,
      gridGeo,
      ribsGeo,
      collarGeo,
      embossGeo,
      plasticMat,
      gridMat,
      ribMat,
      embossMat,
    })
    backFlange.rotation.y = Math.PI
    backFlange.position.z = -FLANGE_CENTER_Z
    spool.add(backFlange)

    // Subtle twist-lock seam ring & alignment ribs inside the center bore
    const seamGeo = new THREE.TorusGeometry(BORE_R + 0.004, 0.004, 10, 64)
    const seamMat = new THREE.MeshStandardMaterial({ color: 0x8e9296, roughness: 0.65, envMapIntensity: 0.3 })
    const seamMesh = new THREE.Mesh(seamGeo, seamMat)
    spool.add(seamMesh)

    const lockTabGeo = new THREE.BoxGeometry(0.016, 0.048, 0.09)
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.35
      const tab = new THREE.Mesh(lockTabGeo, seamMat)
      tab.position.set(Math.cos(a) * (BORE_R + 0.006), Math.sin(a) * (BORE_R + 0.006), 0)
      tab.rotation.z = a
      spool.add(tab)
    }

    // Authentic kraft cardboard inner core tube visible through the hub/gaps
    const coreTex = createCardboardTextures()
    const coreMat = new THREE.MeshStandardMaterial({
      map: coreTex.map,
      bumpMap: coreTex.bumpMap,
      bumpScale: 0.01,
      roughness: 0.96,
      metalness: 0.0,
      side: THREE.DoubleSide,
      envMapIntensity: 0.22,
    })
    const coreOuterGeo = new THREE.CylinderGeometry(CORE_OUTER_R, CORE_OUTER_R, FIL_WIDTH + 0.024, 64, 1, true)
    coreOuterGeo.rotateX(Math.PI / 2)
    spool.add(new THREE.Mesh(coreOuterGeo, coreMat))

    const coreInnerGeo = new THREE.CylinderGeometry(CORE_INNER_R, CORE_INNER_R, FIL_WIDTH + 0.024, 64, 1, true)
    coreInnerGeo.rotateX(Math.PI / 2)
    spool.add(new THREE.Mesh(coreInnerGeo, coreMat))

    // Dynamic child group swapped cheaply when switching filaments
    const filGroup = new THREE.Group()
    spool.add(filGroup)
    dynamicRef.current = { filGroup, disposables: [], baseOpacity: 1 }

    // Dynamic guide overlay group (RFID tags, radial target band, rim warning ring)
    const guideGroup = new THREE.Group()
    spool.add(guideGroup)
    guideRef.current = {
      guideGroup,
      disposables: [],
      frontFlange,
      frontPlasticMat,
      frontGridMat,
      frontRibMat,
      frontEmbossMat,
    }

    // Unrestricted quaternion free-orbit controls (360° / 720°+ with zero gimbal lock)
    const pointers = new Map<number, { x: number; y: number }>()
    let lastPinchDist = 0
    let dragging = false
    let velX = 0
    let velY = 0
    let zoomZ = getBaseZForAspect(camera.aspect)
    let focusActive = false
    const targetQuat = new THREE.Quaternion()
    let targetZoomZ = baseZ
    const qX = new THREE.Quaternion()
    const qY = new THREE.Quaternion()
    const axisX = new THREE.Vector3(1, 0, 0)
    const axisY = new THREE.Vector3(0, 1, 0)

    const onPointerDown = (e: PointerEvent) => {
      dom.setPointerCapture(e.pointerId)
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      focusActive = false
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
        focusActive = false
        const pts = [...pointers.values()]
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
        if (lastPinchDist > 0) {
          zoomZ = Math.max(1.65, Math.min(5.2, zoomZ - (dist - lastPinchDist) * 0.008))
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
      if (!fullscreen && !guideEnabledRef.current) return
      e.preventDefault()
      focusActive = false
      zoomZ = Math.max(1.65, Math.min(5.2, zoomZ + e.deltaY * 0.0025))
      camera.position.z = zoomZ
    }

    const onDoubleClick = () => {
      focusActive = false
      spool.quaternion.copy(initialQuat)
      zoomZ = getBaseZForAspect(camera.aspect)
      camera.position.z = zoomZ
      velX = 0
      velY = 0
    }

    resetFnRef.current = onDoubleClick
    focusFnRef.current = (target: SpoolGuideFocusTarget) => {
      const effBaseZ = getBaseZForAspect(camera.aspect)
      const pose = getFocusPresetPose(target, effBaseZ)
      targetQuat.setFromEuler(pose.euler)
      targetZoomZ = Math.max(1.65, Math.min(5.2, pose.zoomZ))
      velX = 0
      velY = 0
      focusActive = true
    }

    dom.addEventListener('pointerdown', onPointerDown)
    dom.addEventListener('pointermove', onPointerMove)
    dom.addEventListener('pointerup', onPointerUp)
    dom.addEventListener('pointercancel', onPointerUp)
    dom.addEventListener('wheel', onWheel, { passive: false })
    dom.addEventListener('dblclick', onDoubleClick)

    const syncSize = () => {
      const nw = Math.max(120, container.clientWidth)
      const nh = fullscreen ? Math.max(240, container.clientHeight) : heightRef.current
      const prevEff = getBaseZForAspect(camera.aspect)
      renderer.setSize(nw, nh)
      camera.aspect = nw / nh
      camera.updateProjectionMatrix()
      const nextEff = getBaseZForAspect(camera.aspect)
      // If user was at default framing, gently adapt distance across desktop/mobile resize
      if (!focusActive && Math.abs(zoomZ - prevEff) < 0.05) {
        zoomZ = nextEff
        camera.position.z = zoomZ
      }
    }
    resizeFnRef.current = syncSize

    const ro = new ResizeObserver(syncSize)
    ro.observe(container)

    let rafId = 0
    const tick = () => {
      rafId = requestAnimationFrame(tick)
      if (!dragging) {
        if (focusActive) {
          spool.quaternion.slerp(targetQuat, 0.12)
          zoomZ += (targetZoomZ - zoomZ) * 0.12
          camera.position.z = zoomZ
          if (spool.quaternion.angleTo(targetQuat) < 0.003 && Math.abs(targetZoomZ - zoomZ) < 0.005) {
            spool.quaternion.copy(targetQuat)
            zoomZ = targetZoomZ
            camera.position.z = zoomZ
            focusActive = false
          }
        } else if (Math.abs(velX) > 0.00015 || Math.abs(velY) > 0.00015) {
          qY.setFromAxisAngle(axisY, velY)
          qX.setFromAxisAngle(axisX, velX)
          spool.quaternion.premultiply(qY).premultiply(qX)
          velX *= 0.93
          velY *= 0.93
        } else if (autoRotateRef.current) {
          qY.setFromAxisAngle(axisY, 0.0055)
          spool.quaternion.premultiply(qY)
        }
      }
      renderer.render(scene, camera)
    }
    tick()

      cleanupScene = () => {
        cancelAnimationFrame(rafId)
        ro.disconnect()
        resetFnRef.current = null
        focusFnRef.current = null
        resizeFnRef.current = null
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
        if (guideRef.current) {
          guideRef.current.disposables.forEach((d) => d.dispose())
          guideRef.current = null
        }
        gridGeo.dispose()
        ribsGeo.dispose()
        rimGeo.dispose()
        beadGeo.dispose()
        collarGeo.dispose()
        embossGeo.dispose()
        seamGeo.dispose()
        lockTabGeo.dispose()
        coreOuterGeo.dispose()
        coreInnerGeo.dispose()
        plasticTex.roughnessMap.dispose()
        plasticTex.bumpMap.dispose()
        embossTex.map.dispose()
        embossTex.bumpMap.dispose()
        coreTex.map.dispose()
        coreTex.bumpMap.dispose()
        plasticMat.dispose()
        gridMat.dispose()
        ribMat.dispose()
        embossMat.dispose()
        frontPlasticMat.dispose()
        frontGridMat.dispose()
        frontRibMat.dispose()
        frontEmbossMat.dispose()
        seamMat.dispose()
        coreMat.dispose()
        envTarget.dispose()
        pmrem.dispose()
        renderer.dispose()
        try {
          renderer.forceContextLoss()
        } catch {
          // Ignore if context was already lost
        }
        dom.width = 0
        dom.height = 0
        dom.remove()
      }

      setSceneVersion((v) => v + 1)
    }

    // Wait two animation frames + brief settle delay so Inspector / Guide opens at full framerate
    // with the loading placeholder visible before WebGL context creation & shader compilation run.
    rafA = requestAnimationFrame(() => {
      rafB = requestAnimationFrame(() => {
        timerId = window.setTimeout(initScene, 32)
      })
    })

    return () => {
      cancelled = true
      cancelAnimationFrame(rafA)
      cancelAnimationFrame(rafB)
      window.clearTimeout(timerId)
      cleanupScene?.()
    }
  }, [fullscreen])

  // 2. Swap wound filament helical geometry, side coils, tucked tail & side label when filament changes
  useEffect(() => {
    const dyn = dynamicRef.current
    if (sceneVersion === 0 || !dyn) return

    let cancelled = false
    let swapRaf = 0
    let readyRaf = 0

    const applyFilament = () => {
      if (cancelled || dynamicRef.current !== dyn) return

      while (dyn.filGroup.children.length > 0) {
        dyn.filGroup.remove(dyn.filGroup.children[0])
      }
      dyn.disposables.forEach((d) => d.dispose())
      dyn.disposables = []

      const filOuterR = weightGrams <= 250 ? 0.57 : weightGrams <= 500 ? 0.72 : 0.885
      const finish = classifyFinish(subtype, alpha)

      const { map: filMap, normalMap: filNormal, roughnessMap: filRough } = createHelicalFilamentTextures(colors, finish)
      const filMat = new THREE.MeshPhysicalMaterial({
        map: filMap,
        normalMap: filNormal,
        normalScale: new THREE.Vector2(finish.kind === 'matte' ? 1.45 : 1.25, finish.kind === 'matte' ? 1.45 : 1.25),
        roughnessMap: filRough,
        roughness: 1.0, // modulated by roughnessMap
        metalness: finish.metalness,
        clearcoat: finish.clearcoat,
        clearcoatRoughness: finish.clearcoatRoughness,
        transparent: finish.opacity < 1,
        opacity: finish.opacity,
        envMapIntensity: finish.kind === 'silk' ? 0.92 : finish.kind === 'matte' ? 0.30 : 0.52,
      })

      // True 3D helical wound filament body
      const filOuterGeo = buildHelicalFilamentGeometry(filOuterR)
      const filBody = new THREE.Mesh(filOuterGeo, filMat)
      dyn.filGroup.add(filBody)

      // Spiral side-face coils visible through every flange grid hole
      const { map: sideMap, normalMap: sideNormal } = createSideCoilTextures(colors, finish, filOuterR)
      const sideMat = new THREE.MeshPhysicalMaterial({
        map: sideMap,
        normalMap: sideNormal,
        normalScale: new THREE.Vector2(1.1, 1.1),
        metalness: finish.metalness,
        roughness: finish.roughness,
        clearcoat: finish.clearcoat * 0.65,
        clearcoatRoughness: finish.clearcoatRoughness,
        transparent: finish.opacity < 1,
        opacity: finish.opacity,
        envMapIntensity: 0.38,
      })

      const filRingGeo = new THREE.RingGeometry(CORE_OUTER_R + 0.001, filOuterR + 0.002, 72, 1)
      // Remap RingGeometry UVs to full disc [0..1] for radial coil texture alignment
      const rPos = filRingGeo.attributes.position
      const rUv = filRingGeo.attributes.uv
      for (let i = 0; i < rPos.count; i++) {
        rUv.setXY(
          i,
          (rPos.getX(i) / (filOuterR + 0.002)) * 0.5 + 0.5,
          (rPos.getY(i) / (filOuterR + 0.002)) * 0.5 + 0.5,
        )
      }
      rUv.needsUpdate = true

      const filRingFront = new THREE.Mesh(filRingGeo, sideMat)
      filRingFront.position.z = FIL_HALF_W - 0.002
      dyn.filGroup.add(filRingFront)

      const filRingBack = new THREE.Mesh(filRingGeo, sideMat)
      filRingBack.rotation.y = Math.PI
      filRingBack.position.z = -(FIL_HALF_W - 0.002)
      dyn.filGroup.add(filRingBack)

      // Real 3D filament end/tail tucked through the top-right flange anchor hole
      const tailGeo = buildFilamentTailGeometry(filOuterR)
      const tailMat = new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(colors[0] || '#00AE42'),
        metalness: finish.metalness,
        roughness: finish.roughness,
        clearcoat: finish.clearcoat,
        clearcoatRoughness: finish.clearcoatRoughness,
        transparent: finish.opacity < 1,
        opacity: finish.opacity,
        envMapIntensity: finish.kind === 'silk' ? 0.92 : 0.48,
      })
      const tailMesh = new THREE.Mesh(tailGeo, tailMat)
      dyn.filGroup.add(tailMesh)

      // Die-cut authentic Bambu Lab side label sticker at 9 o'clock on the front flange
      const labelGeo = buildLabelStickerGeometry()
      const labelTex = createSideLabelTexture(materialLabel, variantId, weightGrams, colors[0] || '#00AE42')
      const labelMat = new THREE.MeshStandardMaterial({
        map: labelTex,
        roughness: 0.94,
        metalness: 0.0,
        envMapIntensity: 0.14,
      })
      const labelFront = new THREE.Mesh(labelGeo, labelMat)
      labelFront.position.set(-0.675, 0, FLANGE_OUTER_Z + 0.0018)
      dyn.filGroup.add(labelFront)

      dyn.filBody = filBody
      dyn.filRingFront = filRingFront
      dyn.filRingBack = filRingBack
      dyn.tailMesh = tailMesh
      dyn.labelFront = labelFront
      dyn.filMat = filMat
      dyn.sideMat = sideMat
      dyn.tailMat = tailMat
      dyn.labelMat = labelMat
      dyn.baseOpacity = finish.opacity

      dyn.disposables.push(
        filMap,
        filNormal,
        filRough,
        filMat,
        filOuterGeo,
        sideMap,
        sideNormal,
        sideMat,
        filRingGeo,
        tailGeo,
        tailMat,
        labelGeo,
        labelTex,
        labelMat,
      )

      // Preserve active cutaway/core visualization if filament changes mid-guide
      applySpoolViewMode(dyn, guideRef.current, viewModeRef.current)

      if (!sceneReadyRef.current) {
        readyRaf = requestAnimationFrame(() => {
          if (!cancelled) {
            sceneReadyRef.current = true
            setSceneReady(true)
          }
        })
      }
    }

    // On initial mount (still showing loading overlay), build immediately; on subsequent filament switches,
    // yield 1 frame so the Inspector header & specs update immediately without jank.
    if (sceneReadyRef.current) {
      swapRaf = requestAnimationFrame(applyFilament)
    } else {
      applyFilament()
    }

    return () => {
      cancelled = true
      cancelAnimationFrame(swapRaf)
      cancelAnimationFrame(readyRaf)
    }
  }, [sceneVersion, colorKey, alpha, subtype, materialLabel, variantId, weightGrams])

  // 3. Dynamically build/update RFID tag placement guide overlays & cutaway state without recreating renderer
  useEffect(() => {
    const gr = guideRef.current
    if (sceneVersion === 0 || !gr) return

    while (gr.guideGroup.children.length > 0) {
      gr.guideGroup.remove(gr.guideGroup.children[0])
    }
    gr.disposables.forEach((d) => d.dispose())
    gr.disposables = []

    applySpoolViewMode(dynamicRef.current, gr, hasGuide ? viewMode : 'full')

    if (!hasGuide) return

    const tagR = (tagDiameterMm / 2) * 0.01
    const tagX = Math.cos(TAG_ANGLE) * TAG_RADIUS
    const tagY = Math.sin(TAG_ANGLE) * TAG_RADIUS
    const isCoreOpen = viewMode === 'core'

    // Realistic circular HF 13.56 MHz RFID wet-inlay stickers on inner flange face(s)
    // Primary tag sits on the SOLID back flange inner wall (-TAG_INNER_Z) so in Core Exposed mode
    // (where the front flange half is removed) it visibly sits flat on the inside floor beside the core.
    if (showTags) {
      const tagTex = createRfidTagTexture()
      const tagFaceMat = new THREE.MeshStandardMaterial({
        map: tagTex,
        roughness: 0.34,
        metalness: 0.22,
        emissive: new THREE.Color(0xffffff),
        emissiveMap: tagTex,
        emissiveIntensity: 0.22,
        envMapIntensity: 0.55,
      })
      const tagEdgeMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.52,
        metalness: 0.08,
      })
      const tagGeo = new THREE.CylinderGeometry(tagR, tagR, 0.0032, 48)
      tagGeo.rotateX(Math.PI / 2)

      // Primary tag on solid back flange inner wall (-TAG_INNER_Z, facing +Z into the cavity)
      const backTag = new THREE.Mesh(tagGeo, [tagEdgeMat, tagFaceMat, tagFaceMat])
      backTag.position.set(tagX, tagY, -TAG_INNER_Z)
      backTag.renderOrder = 3
      gr.guideGroup.add(backTag)

      // Opposite inner-wall tag (+TAG_INNER_Z) shown when both flanges are present (cutaway / full)
      if (tagCount === 2 && !isCoreOpen) {
        const frontTag = new THREE.Mesh(tagGeo, [tagEdgeMat, tagFaceMat, tagFaceMat])
        frontTag.rotation.y = Math.PI
        frontTag.position.set(tagX, tagY, TAG_INNER_Z)
        frontTag.renderOrder = 3
        gr.guideGroup.add(frontTag)
      }

      gr.disposables.push(tagTex, tagFaceMat, tagEdgeMat, tagGeo)

      // Crisp floating "INNER FACE" / "貼於內側" badge pointing directly to the tag on the solid inner wall
      if (viewMode !== 'full') {
        const badgeZ = -TAG_INNER_Z + 0.012
        const innerTex = createDimensionBadgeTexture(innerLabel, 'inner')
        const innerBadgeGeo = new THREE.PlaneGeometry(0.28, 0.072)
        const innerBadgeMat = new THREE.MeshBasicMaterial({
          map: innerTex,
          transparent: true,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
        })
        const innerBadgeY = tagY + tagR + 0.095
        const innerBadge = new THREE.Mesh(innerBadgeGeo, innerBadgeMat)
        innerBadge.position.set(tagX, innerBadgeY, badgeZ)
        innerBadge.renderOrder = 12
        gr.guideGroup.add(innerBadge)

        const stemH = 0.052
        const stemGeo = new THREE.PlaneGeometry(0.008, stemH)
        const stemMat = new THREE.MeshBasicMaterial({
          color: 0x6ee7b7,
          transparent: true,
          opacity: 0.95,
          side: THREE.DoubleSide,
          depthWrite: false,
          depthTest: false,
        })
        const stemMesh = new THREE.Mesh(stemGeo, stemMat)
        stemMesh.position.set(tagX, tagY + tagR + stemH / 2 + 0.008, badgeZ - 0.001)
        stemMesh.renderOrder = 11
        gr.guideGroup.add(stemMesh)

        gr.disposables.push(innerTex, innerBadgeGeo, innerBadgeMat, stemGeo, stemMat)
      }

      // In closed 'full' mode, render only a subtle dashed outline on the outer face showing where the hidden inner tag sits behind the wall
      if (viewMode === 'full' && showZones) {
        const haloDashTex = createRadialDashTexture('#10b981', 24)
        const haloRingGeo = new THREE.RingGeometry(tagR * 0.92, tagR * 1.16, 48)
        const hPos = haloRingGeo.attributes.position
        const hUv = haloRingGeo.attributes.uv
        for (let i = 0; i < hPos.count; i++) {
          hUv.setXY(
            i,
            (hPos.getX(i) / (tagR * 1.16)) * 0.5 + 0.5,
            (hPos.getY(i) / (tagR * 1.16)) * 0.5 + 0.5,
          )
        }
        hUv.needsUpdate = true
        const haloRingMat = new THREE.MeshBasicMaterial({
          map: haloDashTex,
          transparent: true,
          opacity: 0.68,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })

        const backHalo = new THREE.Mesh(haloRingGeo, haloRingMat)
        backHalo.rotation.y = Math.PI
        backHalo.position.set(tagX, tagY, -(FLANGE_OUTER_Z + 0.0045))
        backHalo.renderOrder = 4
        gr.guideGroup.add(backHalo)

        if (tagCount === 2) {
          const frontHalo = new THREE.Mesh(haloRingGeo, haloRingMat)
          frontHalo.position.set(tagX, tagY, FLANGE_OUTER_Z + 0.0045)
          frontHalo.renderOrder = 4
          gr.guideGroup.add(frontHalo)
        }

        gr.disposables.push(haloDashTex, haloRingGeo, haloRingMat)
      }
    }

    // Optimal ~52-60mm radial target zone, 27.2mm bore-to-center caliper bar, and red outer-rim warning bands
    if (showZones) {
      const zoneBandGeo = new THREE.RingGeometry(ZONE_INNER_R, ZONE_OUTER_R, 72)
      const zoneBandMat = new THREE.MeshBasicMaterial({
        color: 0x10b981,
        transparent: true,
        opacity: viewMode === 'full' ? 0.24 : 0.34,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
      const zoneInEdgeGeo = new THREE.RingGeometry(ZONE_INNER_R - 0.003, ZONE_INNER_R + 0.003, 72)
      const zoneOutEdgeGeo = new THREE.RingGeometry(ZONE_OUTER_R - 0.003, ZONE_OUTER_R + 0.003, 72)
      const zoneEdgeMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })

      // Target band directly on the solid back flange's inner wall
      const innerZoneZ = -(TAG_INNER_Z - 0.0022)
      for (const [geo, mat] of [
        [zoneBandGeo, zoneBandMat],
        [zoneInEdgeGeo, zoneEdgeMat],
        [zoneOutEdgeGeo, zoneEdgeMat],
      ] as const) {
        const bMesh = new THREE.Mesh(geo, mat)
        bMesh.position.z = innerZoneZ
        bMesh.renderOrder = 2
        gr.guideGroup.add(bMesh)

        if (tagCount === 2 && !isCoreOpen) {
          const fMesh = new THREE.Mesh(geo, mat)
          fMesh.rotation.y = Math.PI
          fMesh.position.z = -innerZoneZ
          fMesh.renderOrder = 2
          gr.guideGroup.add(fMesh)
        }
      }

      // CAD-style radial dimension caliper from 55 mm bore edge (x = 0.275) to RFID tag center (x = 0.547)
      // Uses depthTest: false in core/cutaway modes so the projecting cardboard core never occludes the measurement
      const overlayNoOcclude = viewMode !== 'full'
      const barZ = viewMode === 'full' ? FLANGE_OUTER_Z + 0.0075 : -TAG_INNER_Z + 0.012
      const barY = -(tagR + 0.068)
      const barLen = TAG_RADIUS - BORE_R
      const barCenterX = (BORE_R + TAG_RADIUS) / 2

      // Dashed reference ring right on the 55 mm center bore edge so the caliper's starting point is unmistakable
      const boreDashTex = createRadialDashTexture('#34d399', 28)
      const boreRingGeo = new THREE.RingGeometry(BORE_R - 0.009, BORE_R + 0.009, 64)
      const brPos = boreRingGeo.attributes.position
      const brUv = boreRingGeo.attributes.uv
      for (let i = 0; i < brPos.count; i++) {
        brUv.setXY(
          i,
          (brPos.getX(i) / (BORE_R + 0.009)) * 0.5 + 0.5,
          (brPos.getY(i) / (BORE_R + 0.009)) * 0.5 + 0.5,
        )
      }
      brUv.needsUpdate = true
      const boreRingMat = new THREE.MeshBasicMaterial({
        map: boreDashTex,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: !overlayNoOcclude,
      })
      const boreRing = new THREE.Mesh(boreRingGeo, boreRingMat)
      boreRing.position.z = barZ
      boreRing.renderOrder = 10
      gr.guideGroup.add(boreRing)

      const dimMat = new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.98,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: !overlayNoOcclude,
      })
      const dimDotOutlineMat = new THREE.MeshBasicMaterial({
        color: 0x064e3b,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: !overlayNoOcclude,
      })

      // Anchor dots marking exact start (55 mm bore rim) and exact end (RFID tag center)
      const dotOuterGeo = new THREE.CircleGeometry(0.02, 20)
      const dotInnerGeo = new THREE.CircleGeometry(0.012, 20)
      for (const px of [BORE_R, TAG_RADIUS]) {
        const dOut = new THREE.Mesh(dotOuterGeo, dimDotOutlineMat)
        dOut.position.set(px, 0, barZ + 0.001)
        dOut.renderOrder = 11
        gr.guideGroup.add(dOut)

        const dIn = new THREE.Mesh(dotInnerGeo, dimMat)
        dIn.position.set(px, 0, barZ + 0.002)
        dIn.renderOrder = 12
        gr.guideGroup.add(dIn)
      }

      // Full vertical extension lines dropping straight from both anchor points to the caliper arrow bar
      const extLen = Math.abs(barY) + 0.018
      const extGeo = new THREE.PlaneGeometry(0.007, extLen)
      const leftTick = new THREE.Mesh(extGeo, dimMat)
      leftTick.position.set(BORE_R, -extLen / 2, barZ)
      leftTick.renderOrder = 10
      gr.guideGroup.add(leftTick)

      const rightTick = new THREE.Mesh(extGeo, dimMat)
      rightTick.position.set(TAG_RADIUS, -extLen / 2, barZ)
      rightTick.renderOrder = 10
      gr.guideGroup.add(rightTick)

      // Horizontal caliper shaft + left/right arrowheads (◀─────▶)
      const arrowLen = 0.032
      const arrowHalfH = 0.017
      const shaftLen = Math.max(0.02, barLen - arrowLen * 2)
      const barGeo = new THREE.PlaneGeometry(shaftLen, 0.009)
      const barMesh = new THREE.Mesh(barGeo, dimMat)
      barMesh.position.set(barCenterX, barY, barZ)
      barMesh.renderOrder = 10
      gr.guideGroup.add(barMesh)

      const leftArrowShape = new THREE.Shape()
      leftArrowShape.moveTo(0, 0)
      leftArrowShape.lineTo(arrowLen, arrowHalfH)
      leftArrowShape.lineTo(arrowLen, -arrowHalfH)
      leftArrowShape.closePath()
      const leftArrowGeo = new THREE.ShapeGeometry(leftArrowShape)
      const leftArrow = new THREE.Mesh(leftArrowGeo, dimMat)
      leftArrow.position.set(BORE_R + 0.002, barY, barZ + 0.001)
      leftArrow.renderOrder = 11
      gr.guideGroup.add(leftArrow)

      const rightArrowShape = new THREE.Shape()
      rightArrowShape.moveTo(0, 0)
      rightArrowShape.lineTo(-arrowLen, arrowHalfH)
      rightArrowShape.lineTo(-arrowLen, -arrowHalfH)
      rightArrowShape.closePath()
      const rightArrowGeo = new THREE.ShapeGeometry(rightArrowShape)
      const rightArrow = new THREE.Mesh(rightArrowGeo, dimMat)
      rightArrow.position.set(TAG_RADIUS - 0.002, barY, barZ + 0.001)
      rightArrow.renderOrder = 11
      gr.guideGroup.add(rightArrow)

      const badgeTex = createDimensionBadgeTexture('27.2 mm')
      const badgeGeo = new THREE.PlaneGeometry(0.26, 0.068)
      const badgeMat = new THREE.MeshBasicMaterial({
        map: badgeTex,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: !overlayNoOcclude,
      })
      const badgeMesh = new THREE.Mesh(badgeGeo, badgeMat)
      badgeMesh.position.set(barCenterX, barY - 0.056, barZ + 0.003)
      badgeMesh.renderOrder = 12
      gr.guideGroup.add(badgeMesh)

      // Red "DO NOT attach on outer rim" hazard wrap bands around AMS-driven outer flange rim(s)
      const rimWrapTex = createRimWrapDashTexture()
      const rimWrapGeo = new THREE.CylinderGeometry(OUTER_R + 0.009, OUTER_R + 0.009, FLANGE_DEPTH * 0.92, 96, 1, true)
      rimWrapGeo.rotateX(Math.PI / 2)
      const rimWrapMat = new THREE.MeshBasicMaterial({
        map: rimWrapTex,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
        depthWrite: false,
      })

      const backRimWrap = new THREE.Mesh(rimWrapGeo, rimWrapMat)
      backRimWrap.position.z = -FLANGE_CENTER_Z
      backRimWrap.renderOrder = 6
      gr.guideGroup.add(backRimWrap)

      if (!isCoreOpen) {
        const frontRimWrap = new THREE.Mesh(rimWrapGeo, rimWrapMat)
        frontRimWrap.position.z = FLANGE_CENTER_Z
        frontRimWrap.renderOrder = 6
        gr.guideGroup.add(frontRimWrap)
      }

      // Dashed red outer-rim warning rings on flange outer face(s)
      const rimDashTex = createRadialDashTexture('#ef4444', 36)
      const rimRingGeo = new THREE.RingGeometry(RIM_WARN_INNER_R, RIM_WARN_OUTER_R, 96)
      const rrPos = rimRingGeo.attributes.position
      const rrUv = rimRingGeo.attributes.uv
      for (let i = 0; i < rrPos.count; i++) {
        rrUv.setXY(
          i,
          (rrPos.getX(i) / RIM_WARN_OUTER_R) * 0.5 + 0.5,
          (rrPos.getY(i) / RIM_WARN_OUTER_R) * 0.5 + 0.5,
        )
      }
      rrUv.needsUpdate = true

      const rimRingMat = new THREE.MeshBasicMaterial({
        map: rimDashTex,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      })

      const backRimRing = new THREE.Mesh(rimRingGeo, rimRingMat)
      backRimRing.rotation.y = Math.PI
      backRimRing.position.z = -(FLANGE_OUTER_Z + 0.0055)
      backRimRing.renderOrder = 6
      gr.guideGroup.add(backRimRing)

      // Also show inner-rim red ring on solid back flange in core mode so outer rim no-go reads from the inside view
      if (isCoreOpen) {
        const backInnerRimRing = new THREE.Mesh(rimRingGeo, rimRingMat)
        backInnerRimRing.position.z = -FLANGE_INNER_Z + 0.004
        backInnerRimRing.renderOrder = 6
        gr.guideGroup.add(backInnerRimRing)
      } else {
        const frontRimRing = new THREE.Mesh(rimRingGeo, rimRingMat)
        frontRimRing.position.z = FLANGE_OUTER_Z + 0.0055
        frontRimRing.renderOrder = 6
        gr.guideGroup.add(frontRimRing)
      }

      const rimTorusGeo = new THREE.TorusGeometry(OUTER_R + 0.008, 0.006, 8, 96)
      const rimTorusMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })

      const backTorus = new THREE.Mesh(rimTorusGeo, rimTorusMat)
      backTorus.position.z = -FLANGE_OUTER_Z
      backTorus.renderOrder = 6
      gr.guideGroup.add(backTorus)

      if (!isCoreOpen) {
        const frontTorus = new THREE.Mesh(rimTorusGeo, rimTorusMat)
        frontTorus.position.z = FLANGE_OUTER_Z
        frontTorus.renderOrder = 6
        gr.guideGroup.add(frontTorus)
      }

      gr.disposables.push(
        zoneBandGeo,
        zoneBandMat,
        zoneInEdgeGeo,
        zoneOutEdgeGeo,
        zoneEdgeMat,
        boreDashTex,
        boreRingGeo,
        boreRingMat,
        dimMat,
        dimDotOutlineMat,
        dotOuterGeo,
        dotInnerGeo,
        extGeo,
        barGeo,
        leftArrowGeo,
        rightArrowGeo,
        badgeTex,
        badgeGeo,
        badgeMat,
        rimWrapTex,
        rimWrapGeo,
        rimWrapMat,
        rimDashTex,
        rimRingGeo,
        rimRingMat,
        rimTorusGeo,
        rimTorusMat,
      )
    }
  }, [sceneVersion, hasGuide, showTags, tagCount, tagDiameterMm, viewMode, showZones, innerLabel])

  // 4. Smoothly animate spool orientation & zoom when focusPreset.nonce increments
  useEffect(() => {
    if (!hasGuide || !focusTarget || focusNonce === undefined || !focusFnRef.current) return
    if (lastFocusNonceRef.current === focusNonce) return
    lastFocusNonceRef.current = focusNonce
    focusFnRef.current(focusTarget)
  }, [sceneVersion, hasGuide, focusTarget, focusNonce])

  if (webglFailed) {
    return (
      <div className="spool3d-fallback" style={{ height }}>
        <SpoolSwatch colors={colors} alpha={alpha} size={Math.min(height - 30, 120)} label={materialLabel} />
        <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{t.spool3d.webglUnavailable}</span>
      </div>
    )
  }

  return (
    <div
      className={`spool3d-stage ${fullscreen ? 'fullscreen' : ''}`}
      style={fullscreen ? undefined : { height }}
    >
      <div
        ref={mountRef}
        className={`spool3d-canvas-host ${sceneReady ? 'ready' : ''}`}
        aria-label={t.spool3d.canvasAria(materialLabel)}
      />

      {!sceneReady && (
        <div className="spool3d-loading-overlay" aria-live="polite">
          <SpoolSwatch
            colors={colors}
            alpha={alpha}
            size={fullscreen ? 84 : Math.max(46, Math.min(height - 76, 72))}
            label={materialLabel}
          />
          <span className="spool3d-loading-pill">
            <Loader2 size={13} className="spinner" />
            <span>{t.spool3d.loading}</span>
          </span>
        </div>
      )}

      {sceneReady && (
        <>
          <div className="spool3d-controls">
            <button
              type="button"
              className="spool3d-ctrl-btn"
              title={autoRotate ? t.spool3d.pauseSpin : t.spool3d.autoSpin}
              onClick={() => setAutoRotate((v) => !v)}
            >
              {autoRotate ? <Pause size={13} /> : <Play size={13} />}
            </button>
            <button
              type="button"
              className="spool3d-ctrl-btn"
              title={t.spool3d.resetAngle}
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
                {t.spool3d.view3d}
              </button>
            )}
          </div>

          <div className="spool3d-hint">
            {hasGuide ? t.spool3d.hintGuide : t.spool3d.hintDefault}
          </div>
        </>
      )}
    </div>
  )
}

