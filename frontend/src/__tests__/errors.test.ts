import { describe, it, expect } from 'vitest'
import { getErrorMessage } from '../types/errors'

describe('getErrorMessage', () => {
  it('explique clairement un timeout Axios (autosave)', () => {
    expect(
      getErrorMessage({
        code: 'ECONNABORTED',
        message: 'timeout of 30000ms exceeded',
      })
    ).toMatch(/Délai d’attente dépassé/)
    expect(getErrorMessage(new Error('timeout of 30000ms exceeded'))).toMatch(/Délai d’attente dépassé/)
  })

  it('reads FastAPI detail string when error envelope absent', () => {
    const err = {
      response: { data: { detail: 'Jeton invalide' } },
    }
    expect(getErrorMessage(err)).toBe('Jeton invalide')
  })

  it('formats documents validationReport with message', () => {
    const err = {
      response: {
        data: {
          message: 'Validation export échouée',
          validationReport: [{ message: 'bad node' }, { message: 'bad edge' }],
        },
      },
    }
    const msg = getErrorMessage(err)
    expect(msg).toContain('Validation export échouée')
    expect(msg).toContain('bad node')
    expect(msg).toContain('bad edge')
  })

  it('canonical_revision_required : le message du serveur, selon la route, passe tel quel', () => {
    const err = {
      response: {
        status: 409,
        data: {
          error: {
            code: 'canonical_revision_required',
            message: 'Une expansion persistée ne peut pas écraser un dialogue existant.',
          },
        },
      },
    }
    expect(getErrorMessage(err)).toBe('Une expansion persistée ne peut pas écraser un dialogue existant.')
  })

  it('dialogue_access_denied : phrase claire à la place du code', () => {
    const err = {
      response: {
        status: 403,
        data: {
          error: {
            code: 'dialogue_access_denied',
            message: 'La demande a été refusée par le serveur.',
            details: { document_id: 'forgeron' },
          },
        },
      },
    }
    expect(getErrorMessage(err)).toBe('Vous n’avez pas la permission de modifier ce dialogue.')
  })
})

describe('getErrorMessage : jamais le texte brut d’axios', () => {
  const http = (status: number, data: unknown) =>
    Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } })

  it.each([
    ['enveloppe du serveur', http(422, { error: { message: 'Nom déjà pris' } }), 'Nom déjà pris'],
    ['page HTML du proxy', http(502, '<html>Bad Gateway</html>'), 'Chargement impossible (erreur 502)'],
    ['réponse vide', http(500, undefined), 'Chargement impossible (erreur 500)'],
    ['erreur ordinaire', new Error('Fichier illisible'), 'Fichier illisible'],
    ['valeur qui n’est pas une erreur', undefined, 'Chargement impossible'],
  ])('%s', (_, error, expected) => {
    expect(getErrorMessage(error, 'Chargement impossible')).toBe(expected)
  })

  it('dit la coupure réseau et le délai dépassé', () => {
    const network = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', response: undefined })
    expect(getErrorMessage(network, 'Chargement impossible')).toMatch(/se connecter au serveur/)
    const timeout = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' })
    expect(getErrorMessage(timeout, 'Chargement impossible')).toMatch(/Délai d’attente dépassé/)
  })
})
