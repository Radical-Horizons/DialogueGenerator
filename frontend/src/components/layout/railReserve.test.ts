import { describe, it, expect } from 'vitest'
import { RAIL_GUTTER_PX, centerColumnRailPadding } from './railReserve'

describe('centerColumnRailPadding', () => {
  it('ne réserve rien quand le panneau est ouvert', () => {
    expect(centerColumnRailPadding({ collapsed: false, narrowOrGraph: true })).toBeUndefined()
  })

  it('la pilule ne demande une réserve qu’en étroit ou sur le graphe', () => {
    expect(centerColumnRailPadding({ collapsed: true, narrowOrGraph: false })).toBeUndefined()
    expect(centerColumnRailPadding({ collapsed: true, narrowOrGraph: true })).toBe(RAIL_GUTTER_PX)
  })
})
