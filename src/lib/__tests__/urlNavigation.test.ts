import { describe, expect, it } from 'vitest'
import { buildUrlNav, parseUrlNav, type UrlNavState } from '../urlNavigation'

describe('urlNavigation', () => {
  it('parses default empty URL into clean library state', () => {
    expect(parseUrlNav('', '')).toEqual<UrlNavState>({
      view: 'library',
      section: null,
      filament: null,
      variant: 0,
      uid: 0,
      category: 'ALL',
      subtype: 'ALL',
      nozzle: null,
      search: '',
      favoritesOnly: false,
      sort: 'category',
    })
  })

  it('round-trips filament deep link with variant, uid, nozzle, and filters', () => {
    const state: UrlNavState = {
      view: 'library',
      section: null,
      filament: 'pla-pla-basic-bambu-green',
      variant: 1,
      uid: 3,
      category: 'PLA',
      subtype: 'PLA Basic',
      nozzle: '0.4-tc',
      search: 'green',
      favoritesOnly: true,
      sort: 'name',
    }
    const url = buildUrlNav(state, '/')
    expect(url).toBe(
      '/?cat=PLA&sub=PLA+Basic&nozzle=0.4-tc&q=green&fav=1&sort=name&filament=pla-pla-basic-bambu-green&variant=1&uid=3',
    )
    const [pathAndSearch, hash = ''] = url.split('#')
    const [, search = ''] = pathAndSearch.split('?')
    expect(parseUrlNav(search, hash ? `#${hash}` : '')).toEqual(state)
  })

  it('round-trips guide view and section hash cleanly', () => {
    const state: UrlNavState = {
      view: 'guide',
      section: 'guide-compat',
      filament: 'pla-pla-basic-bambu-green',
      variant: 2,
      uid: 1,
      category: 'PLA',
      subtype: 'PLA Basic',
      nozzle: '0.6-hf',
      search: 'ignored-in-guide',
      favoritesOnly: false,
      sort: 'category',
    }
    const url = buildUrlNav(state, '/app/')
    expect(url).toBe('/app/?view=guide#guide-compat')
    const parsed = parseUrlNav('?view=guide', '#guide-compat')
    expect(parsed.view).toBe('guide')
    expect(parsed.section).toBe('guide-compat')
  })

  it('omits default params and sanitizes invalid numbers, nozzle, and sorts', () => {
    const parsed = parseUrlNav('?filament=abc&variant=-2&uid=nan&sort=bogus&sub=PLA+Matte&nozzle=0.2-tc', '')
    expect(parsed.variant).toBe(0)
    expect(parsed.uid).toBe(0)
    expect(parsed.sort).toBe('category')
    expect(parsed.subtype).toBe('ALL')
    expect(parsed.nozzle).toBeNull()

    expect(
      buildUrlNav(
        {
          view: 'library',
          section: null,
          filament: null,
          variant: 0,
          uid: 0,
          category: 'ALL',
          subtype: 'ALL',
          nozzle: null,
          search: '   ',
          favoritesOnly: false,
          sort: 'category',
        },
        '/',
      ),
    ).toBe('/')
  })
})
