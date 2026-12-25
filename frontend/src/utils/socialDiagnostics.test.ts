import { describe, expect, it } from 'vitest'

import { diagnoseReputationAxisConfusion } from './socialDiagnostics'

describe('socialDiagnostics', () => {
  it.each(['Influence', 'Respect'])(
    'diagnostique %s comme Influence & Respect, pas Réputation',
    (axisId) => {
      expect(diagnoseReputationAxisConfusion(axisId)).toEqual({
        code: 'social_system_confusion',
        message: `${axisId} appartient au système Influence & Respect (PJ possédés), pas à la Réputation.`,
      })
    },
  )
})
