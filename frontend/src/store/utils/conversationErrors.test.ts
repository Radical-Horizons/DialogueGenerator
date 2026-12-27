import { describe, expect, it } from 'vitest'
import { modelRequestError } from './conversationErrors'

const refused = (status: number, code: string, message: string) => ({
  response: { status, data: { error: { code, message } } },
})

describe('modelRequestError', () => {
  it('délai du navigateur : la demande est partie, elle a pu être facturée', () => {
    expect(modelRequestError({ code: 'ECONNABORTED' }, 'la relecture')).toBe(
      'Le modèle n’a pas répondu à temps. La demande a pu être facturée.',
    )
  })

  it('connexion perdue : jamais « n’est pas partie »', () => {
    expect(modelRequestError({ code: 'ERR_NETWORK' }, 'la réécriture')).toBe(
      'Connexion perdue : la réécriture n’est pas arrivée. La demande a pu être facturée.',
    )
  })

  it('le budget n’est atteint que pour `QUOTA_EXCEEDED` : un fournisseur saturé rend aussi un 429', () => {
    expect(modelRequestError(refused(429, 'QUOTA_EXCEEDED', 'Quota'), 'la réécriture')).toBe(
      'Budget atteint : la réécriture n’est pas partie.',
    )
    expect(modelRequestError(refused(429, 'LLM_PROVIDER_ERROR', 'Le service du modèle est saturé.'), 'la réécriture')).toBe(
      'Le service du modèle est saturé.',
    )
  })

  it('réponse sans message (proxy) : ce qui a échoué', () => {
    expect(modelRequestError({ response: { status: 502, data: '<html>' } }, 'la relecture')).toBe('La relecture a échoué.')
  })
})
