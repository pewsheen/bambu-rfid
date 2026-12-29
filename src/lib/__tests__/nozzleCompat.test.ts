import { describe, expect, it } from 'vitest'
import catalog from '../../../public/library/catalog.json'
import {
  getFilamentNozzleProfile,
  getNozzleIdForCell,
  getNozzleSupport,
  isNozzleId,
  matchesNozzleFilter,
  NOZZLE_SPECS,
} from '../nozzleCompat'

describe('nozzleCompat', () => {
  it('has explicit official profiles for every single filament subtype in catalog.json', () => {
    const subtypes = [...new Set(catalog.filaments.map((f) => f.subtype))]
    expect(subtypes.length).toBeGreaterThanOrEqual(41)
    for (const subtype of subtypes) {
      const profile = getFilamentNozzleProfile(subtype)
      expect(profile.explicit, `Missing explicit nozzle profile for subtype: ${subtype}`).toBe(true)
      for (const spec of NOZZLE_SPECS) {
        expect(profile.support[spec.id]).toBeDefined()
      }
    }
  })

  it('enforces official abrasive wear rules (CF / GF / Glow / Support for PA-PET)', () => {
    for (const subtype of ['PLA-CF', 'PETG CF', 'ABS-GF', 'ASA-CF', 'PA6-GF', 'PAHT-CF', 'PLA Glow', 'Support for PA-PET']) {
      const profile = getFilamentNozzleProfile(subtype)
      expect(profile.wearResistant).toBe('required')
      expect(getNozzleSupport(profile, '0.2-ss')).toBe('incompatible')
      expect(getNozzleSupport(profile, '0.4-ss')).toBe('incompatible')
      expect(['recommended', 'compatible']).toContain(getNozzleSupport(profile, '0.4-hs'))
      expect(['recommended', 'compatible']).toContain(getNozzleSupport(profile, '0.4-tc'))
    }
  })

  it('distinguishes 0.4 mm High Flow rules between CF/PA-GF and ABS-GF / PLA Glow', () => {
    for (const subtype of ['PLA-CF', 'PETG CF', 'ASA-CF', 'PA6-GF', 'PAHT-CF']) {
      const profile = getFilamentNozzleProfile(subtype)
      expect(getNozzleSupport(profile, '0.4-hf')).toBe('not-recommended')
      expect(getNozzleSupport(profile, '0.4-tc-hf')).toBe('not-recommended')
      expect(getNozzleSupport(profile, '0.6-hf')).toBe('compatible')
      expect(getNozzleSupport(profile, '0.6-tc-hf')).toBe('compatible')
    }

    expect(getNozzleSupport(getFilamentNozzleProfile('ABS-GF'), '0.4-hf')).toBe('compatible')
    expect(getNozzleSupport(getFilamentNozzleProfile('PLA Glow'), '0.4-hf')).toBe('compatible')
  })

  it('handles Silk, Aero, Particle, and 2.85 mm TPU accurately', () => {
    const silk = getFilamentNozzleProfile('PLA Silk+')
    expect(getNozzleSupport(silk, '0.4-ss')).toBe('recommended')
    expect(getNozzleSupport(silk, '0.6-hs')).toBe('not-recommended')
    expect(getNozzleSupport(silk, '0.8-hf')).toBe('not-recommended')

    const aero = getFilamentNozzleProfile('PLA Aero')
    expect(getNozzleSupport(aero, '0.2-ss')).toBe('incompatible')
    expect(getNozzleSupport(aero, '0.4-hs')).toBe('recommended')
    expect(getNozzleSupport(aero, '0.6-hs')).toBe('not-recommended')

    const tpu285 = getFilamentNozzleProfile('TPU 75A (2.85mm)')
    expect(tpu285.requires285mm).toBe(true)
    for (const spec of NOZZLE_SPECS) {
      expect(getNozzleSupport(tpu285, spec.id)).toBe('incompatible')
    }
  })

  it('validates nozzle IDs, matrix cell mapping, and filter matching', () => {
    expect(isNozzleId('0.4-tc')).toBe(true)
    expect(isNozzleId('0.2-tc')).toBe(false)
    expect(getNozzleIdForCell('ss', '0.2')).toBe('0.2-ss')
    expect(getNozzleIdForCell('hf', '0.2')).toBeNull()
    expect(getNozzleIdForCell('ss', '0.6')).toBeNull()
    expect(getNozzleIdForCell('tc-hf', '0.6')).toBe('0.6-tc-hf')

    expect(matchesNozzleFilter('recommended', 'supported')).toBe(true)
    expect(matchesNozzleFilter('compatible', 'supported')).toBe(true)
    expect(matchesNozzleFilter('not-recommended', 'supported')).toBe(false)
    expect(matchesNozzleFilter('not-recommended', 'all-usable')).toBe(true)
    expect(matchesNozzleFilter('incompatible', 'all-usable')).toBe(false)
    expect(matchesNozzleFilter('compatible', 'recommended')).toBe(false)
  })
})
