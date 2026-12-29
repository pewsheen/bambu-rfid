export type NozzleSize = '0.2' | '0.4' | '0.6' | '0.8'

export type NozzleType = 'ss' | 'hs' | 'hf' | 'tc' | 'tc-hf'

export type NozzleId =
  | '0.2-ss'
  | '0.4-ss'
  | '0.4-hs'
  | '0.6-hs'
  | '0.8-hs'
  | '0.4-hf'
  | '0.6-hf'
  | '0.8-hf'
  | '0.4-tc'
  | '0.6-tc'
  | '0.8-tc'
  | '0.4-tc-hf'
  | '0.6-tc-hf'
  | '0.8-tc-hf'

export type NozzleSupportLevel = 'recommended' | 'compatible' | 'not-recommended' | 'incompatible'

export type WearResistanceRequirement = 'required' | 'recommended' | 'optional'

export type NozzleNoteKey =
  | 'abrasiveRequired'
  | 'abrasiveCfHf04'
  | 'abrasiveRecommended'
  | 'clog02'
  | 'notRec02'
  | 'silkNozzle'
  | 'aeroFoaming'
  | 'tpu285Dedicated'

export interface NozzleSpec {
  id: NozzleId
  size: NozzleSize
  type: NozzleType
  wearResistant: boolean
  highFlow: boolean
  maxTempC: number
}

export interface FilamentNozzleProfile {
  support: Record<NozzleId, NozzleSupportLevel>
  wearResistant: WearResistanceRequirement
  requires285mm?: boolean
  noteKey?: NozzleNoteKey
  explicit: boolean
}

export const NOZZLE_SIZES: readonly NozzleSize[] = ['0.2', '0.4', '0.6', '0.8'] as const

export const NOZZLE_TYPES: readonly NozzleType[] = ['ss', 'hs', 'hf', 'tc', 'tc-hf'] as const

export const NOZZLE_SPECS: readonly NozzleSpec[] = [
  { id: '0.2-ss', size: '0.2', type: 'ss', wearResistant: false, highFlow: false, maxTempC: 300 },
  { id: '0.4-ss', size: '0.4', type: 'ss', wearResistant: false, highFlow: false, maxTempC: 300 },
  { id: '0.4-hs', size: '0.4', type: 'hs', wearResistant: true, highFlow: false, maxTempC: 300 },
  { id: '0.6-hs', size: '0.6', type: 'hs', wearResistant: true, highFlow: false, maxTempC: 300 },
  { id: '0.8-hs', size: '0.8', type: 'hs', wearResistant: true, highFlow: false, maxTempC: 300 },
  { id: '0.4-hf', size: '0.4', type: 'hf', wearResistant: true, highFlow: true, maxTempC: 300 },
  { id: '0.6-hf', size: '0.6', type: 'hf', wearResistant: true, highFlow: true, maxTempC: 300 },
  { id: '0.8-hf', size: '0.8', type: 'hf', wearResistant: true, highFlow: true, maxTempC: 300 },
  { id: '0.4-tc', size: '0.4', type: 'tc', wearResistant: true, highFlow: false, maxTempC: 350 },
  { id: '0.6-tc', size: '0.6', type: 'tc', wearResistant: true, highFlow: false, maxTempC: 350 },
  { id: '0.8-tc', size: '0.8', type: 'tc', wearResistant: true, highFlow: false, maxTempC: 350 },
  { id: '0.4-tc-hf', size: '0.4', type: 'tc-hf', wearResistant: true, highFlow: true, maxTempC: 350 },
  { id: '0.6-tc-hf', size: '0.6', type: 'tc-hf', wearResistant: true, highFlow: true, maxTempC: 350 },
  { id: '0.8-tc-hf', size: '0.8', type: 'tc-hf', wearResistant: true, highFlow: true, maxTempC: 350 },
] as const

export const VALID_NOZZLE_IDS = new Set<NozzleId>(NOZZLE_SPECS.map((n) => n.id))

export function isNozzleId(value: string | null | undefined): value is NozzleId {
  return Boolean(value && VALID_NOZZLE_IDS.has(value as NozzleId))
}

export function getNozzleIdForCell(type: NozzleType, size: NozzleSize): NozzleId | null {
  const candidate = `${size}-${type}` as NozzleId
  return VALID_NOZZLE_IDS.has(candidate) ? candidate : null
}

interface RuleInput {
  d02: NozzleSupportLevel
  d04: NozzleSupportLevel
  d06: NozzleSupportLevel
  d08: NozzleSupportLevel
  hf04?: NozzleSupportLevel
  hf06?: NozzleSupportLevel
  hf08?: NozzleSupportLevel
  d04SsOverride?: NozzleSupportLevel
  wearResistant?: WearResistanceRequirement
  requires285mm?: boolean
  noteKey?: NozzleNoteKey
}

function buildProfile(rule: RuleInput, explicit = true): FilamentNozzleProfile {
  const wear = rule.wearResistant ?? 'optional'
  const d04Ss: NozzleSupportLevel =
    rule.d04SsOverride ?? (wear === 'required' ? 'incompatible' : rule.d04)
  const hf04 = rule.hf04 ?? rule.d04
  const hf06 = rule.hf06 ?? rule.d06
  const hf08 = rule.hf08 ?? rule.d08

  // Tungsten Carbide (HRA 90) matches Hardened Steel diameter/flow geometry
  // and delivers maximum wear resistance for abrasive filaments.
  return {
    wearResistant: wear,
    requires285mm: rule.requires285mm,
    noteKey: rule.noteKey,
    explicit,
    support: {
      '0.2-ss': wear === 'required' ? 'incompatible' : rule.d02,
      '0.4-ss': d04Ss,
      '0.4-hs': rule.d04,
      '0.6-hs': rule.d06,
      '0.8-hs': rule.d08,
      '0.4-hf': hf04,
      '0.6-hf': hf06,
      '0.8-hf': hf08,
      '0.4-tc': rule.d04,
      '0.6-tc': rule.d06,
      '0.8-tc': rule.d08,
      '0.4-tc-hf': hf04,
      '0.6-tc-hf': hf06,
      '0.8-tc-hf': hf08,
    },
  }
}

// Presets sourced from official Bambu Lab documentation:
// - Filament Guide & Material Table: https://wiki.bambulab.com/en/general/filament-guide-material-table
// - Filament Compatibility Guide: https://wiki.bambulab.com/en/p3c/manual/filament-compatibility-guide
// - Silk / PLA / PETG / Support / CF Printing Guides & Tungsten Carbide Nozzle Compatibility Chart
const ALL_COMPATIBLE = buildProfile({
  d02: 'compatible',
  d04: 'compatible',
  d06: 'compatible',
  d08: 'compatible',
})

const NOT_REC_02 = buildProfile({
  d02: 'not-recommended',
  d04: 'compatible',
  d06: 'compatible',
  d08: 'compatible',
  noteKey: 'notRec02',
})

const CLOG_02 = buildProfile({
  d02: 'incompatible',
  d04: 'compatible',
  d06: 'compatible',
  d08: 'compatible',
  noteKey: 'clog02',
})

const PARTICLE_REC_HARDENED = buildProfile({
  d02: 'incompatible',
  d04: 'recommended',
  d04SsOverride: 'compatible',
  d06: 'compatible',
  d08: 'compatible',
  hf04: 'compatible',
  wearResistant: 'recommended',
  noteKey: 'abrasiveRecommended',
})

const SILK_PROFILE = buildProfile({
  d02: 'compatible',
  d04: 'recommended',
  d06: 'not-recommended',
  d08: 'not-recommended',
  hf04: 'compatible',
  hf06: 'not-recommended',
  hf08: 'not-recommended',
  noteKey: 'silkNozzle',
})

const AERO_PROFILE = buildProfile({
  d02: 'incompatible',
  d04: 'recommended',
  d06: 'not-recommended',
  d08: 'not-recommended',
  hf04: 'compatible',
  hf06: 'not-recommended',
  hf08: 'not-recommended',
  noteKey: 'aeroFoaming',
})

const ABRASIVE_04_HF_OK = buildProfile({
  d02: 'incompatible',
  d04: 'recommended',
  d06: 'compatible',
  d08: 'compatible',
  hf04: 'compatible',
  hf06: 'compatible',
  hf08: 'compatible',
  wearResistant: 'required',
  noteKey: 'abrasiveRequired',
})

const CF_04_NO_HF04 = buildProfile({
  d02: 'incompatible',
  d04: 'recommended',
  d06: 'compatible',
  d08: 'compatible',
  hf04: 'not-recommended',
  hf06: 'compatible',
  hf08: 'compatible',
  wearResistant: 'required',
  noteKey: 'abrasiveCfHf04',
})

const ENG_CF_06_NO_HF04 = buildProfile({
  d02: 'incompatible',
  d04: 'compatible',
  d06: 'recommended',
  d08: 'compatible',
  hf04: 'not-recommended',
  hf06: 'compatible',
  hf08: 'compatible',
  wearResistant: 'required',
  noteKey: 'abrasiveCfHf04',
})

const SUPPORT_PA_PET = buildProfile({
  d02: 'incompatible',
  d04: 'compatible',
  d06: 'recommended',
  d08: 'compatible',
  hf04: 'compatible',
  hf06: 'compatible',
  hf08: 'compatible',
  wearResistant: 'required',
  noteKey: 'abrasiveRequired',
})

const DEDICATED_285 = buildProfile({
  d02: 'incompatible',
  d04: 'incompatible',
  d06: 'incompatible',
  d08: 'incompatible',
  hf04: 'incompatible',
  hf06: 'incompatible',
  hf08: 'incompatible',
  requires285mm: true,
  noteKey: 'tpu285Dedicated',
})

const SUBTYPE_PROFILES: Record<string, FilamentNozzleProfile> = {
  // ABS
  ABS: ALL_COMPATIBLE,
  'ABS-GF': ABRASIVE_04_HF_OK,

  // ASA
  ASA: ALL_COMPATIBLE,
  'ASA Aero': AERO_PROFILE,
  'ASA-CF': ENG_CF_06_NO_HF04,

  // PA
  'PA6-GF': ENG_CF_06_NO_HF04,
  'PAHT-CF': ENG_CF_06_NO_HF04,

  // PC
  PC: NOT_REC_02,
  'PC FR': NOT_REC_02,

  // PETG
  'PETG Basic': ALL_COMPATIBLE,
  'PETG CF': CF_04_NO_HF04,
  'PETG HF': ALL_COMPATIBLE,
  'PETG Matte': ALL_COMPATIBLE,
  'PETG Translucent': NOT_REC_02,

  // PLA
  'PLA Aero': AERO_PROFILE,
  'PLA Basic': ALL_COMPATIBLE,
  'PLA Basic Gradient': ALL_COMPATIBLE,
  'PLA Galaxy': NOT_REC_02,
  'PLA Glow': ABRASIVE_04_HF_OK,
  'PLA Lite': ALL_COMPATIBLE,
  'PLA Marble': PARTICLE_REC_HARDENED,
  'PLA Matte': ALL_COMPATIBLE,
  'PLA Metal': ALL_COMPATIBLE,
  'PLA Palette': ALL_COMPATIBLE,
  'PLA Pure': ALL_COMPATIBLE,
  'PLA Silk': SILK_PROFILE,
  'PLA Silk Multi-Color': SILK_PROFILE,
  'PLA Silk+': SILK_PROFILE,
  'PLA Sparkle': PARTICLE_REC_HARDENED,
  'PLA Tough': ALL_COMPATIBLE,
  'PLA Tough+': ALL_COMPATIBLE,
  'PLA Translucent': NOT_REC_02,
  'PLA Wood': CLOG_02,
  'PLA-CF': CF_04_NO_HF04,

  // Support Material
  PVA: CLOG_02,
  'Support for ABS': CLOG_02,
  'Support for PA-PET': SUPPORT_PA_PET,
  'Support for PLA (New Version)': ALL_COMPATIBLE,
  'Support for PLA-PETG': ALL_COMPATIBLE,

  // TPU
  'TPU 75A (2.85mm)': DEDICATED_285,
  'TPU for AMS': NOT_REC_02,
}

function normalizeKey(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ')
}

const NORMALIZED_LOOKUP = new Map<string, FilamentNozzleProfile>(
  Object.entries(SUBTYPE_PROFILES).map(([k, v]) => [normalizeKey(k), v]),
)

export function getFilamentNozzleProfile(subtype: string, category?: string): FilamentNozzleProfile {
  const exact = SUBTYPE_PROFILES[subtype] ?? NORMALIZED_LOOKUP.get(normalizeKey(subtype))
  if (exact) return exact

  // Reasonable pattern fallbacks for custom imported dumps not in the bundled catalog
  const norm = normalizeKey(`${subtype} ${category ?? ''}`)
  if (norm.includes('2.85')) return { ...DEDICATED_285, explicit: false }
  if (norm.includes('-cf') || norm.includes(' cf')) {
    if (norm.includes('pa') || norm.includes('asa') || norm.includes('pet-cf') || norm.includes('ppa')) {
      return { ...ENG_CF_06_NO_HF04, explicit: false }
    }
    return { ...CF_04_NO_HF04, explicit: false }
  }
  if (norm.includes('-gf') || norm.includes(' gf')) {
    if (norm.includes('pa')) return { ...ENG_CF_06_NO_HF04, explicit: false }
    return { ...ABRASIVE_04_HF_OK, explicit: false }
  }
  if (norm.includes('glow')) return { ...ABRASIVE_04_HF_OK, explicit: false }
  if (norm.includes('silk')) return { ...SILK_PROFILE, explicit: false }
  if (norm.includes('aero')) return { ...AERO_PROFILE, explicit: false }
  if (norm.includes('wood') || norm.includes('pva')) return { ...CLOG_02, explicit: false }
  if (norm.includes('marble') || norm.includes('sparkle')) return { ...PARTICLE_REC_HARDENED, explicit: false }
  if (norm.includes('tpu') || norm.includes('translucent') || norm.includes('galaxy') || norm.includes('pc')) {
    return { ...NOT_REC_02, explicit: false }
  }
  return { ...ALL_COMPATIBLE, explicit: false }
}

export function getNozzleSupport(profile: FilamentNozzleProfile, nozzleId: NozzleId): NozzleSupportLevel {
  return profile.support[nozzleId]
}

export type NozzleFilterMode = 'supported' | 'recommended' | 'all-usable'

export function matchesNozzleFilter(
  level: NozzleSupportLevel,
  mode: NozzleFilterMode = 'supported',
): boolean {
  if (mode === 'recommended') return level === 'recommended'
  if (mode === 'all-usable') return level !== 'incompatible'
  return level === 'recommended' || level === 'compatible'
}

export const BAMBU_FILAMENT_GUIDE_URL = 'https://wiki.bambulab.com/en/general/filament-guide-material-table'
