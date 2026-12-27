import { describe, it, expect } from 'vitest'
import { AuthorError, failureMessage, getErrorMessage } from '../types/errors'

const http = (status: number, data?: unknown) =>
  Object.assign(new Error(`Request failed with status code ${status}`), { response: { status, data } })
const enveloped = (status: number, error: Record<string, unknown>) => http(status, { error })
const network = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK', response: undefined })
const timeout = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' })

describe('getErrorMessage', () => {
  it.each([
    ['message du serveur', enveloped(422, { message: 'Nom déjà pris' }), 'Nom déjà pris'],
    ['page HTML du proxy', http(502, '<html>Bad Gateway</html>'), 'Chargement impossible. Réessayer dans un instant.'],
    ['réponse vide', http(500), 'Chargement impossible. Réessayer dans un instant.'],
    ['route inconnue', http(404, { detail: 'Not Found' }), 'Chargement impossible. Réessayer dans un instant.'],
    ['bug du code', new Error("Cannot read properties of undefined (reading 'x')"), 'Chargement impossible'],
    ['phrase écrite pour l’auteur', new AuthorError('Fichier illisible'), 'Fichier illisible'],
    ['valeur qui n’est pas une erreur', undefined, 'Chargement impossible'],
    ['serveur injoignable', network, 'Serveur injoignable. Vérifier la connexion, puis réessayer.'],
    ['délai dépassé', timeout, "Le serveur n'a pas répondu à temps. Réessayer dans un instant."],
  ])('%s', (_, error, expected) => {
    expect(getErrorMessage(error, 'Chargement impossible')).toBe(expected)
  })

  it('liste les phrases du rapport de validation', () => {
    const error = http(422, {
      message: 'Export refusé',
      validationReport: [{ message: 'Une réponse est vide.' }, { message: 'Un flag manque.' }],
    })
    expect(getErrorMessage(error)).toBe('Export refusé\n\nUne réponse est vide.\nUn flag manque.')
  })

  it('dialogue_access_denied : droits et geste, à la place du code', () => {
    const error = enveloped(403, {
      code: 'dialogue_access_denied',
      message: 'La demande a été refusée par le serveur.',
      details: { document_id: 'forgeron' },
    })
    expect(getErrorMessage(error)).toBe("Droits insuffisants sur cette scène. Demander l'accès à son propriétaire.")
  })

  it('ne montre ni chemin, ni clé, ni identifiant, ni type d’exception', () => {
    const error = enveloped(422, {
      code: 'VALIDATION_ERROR',
      message: 'Demande refusée : une valeur n’est pas acceptée.',
      details: {
        field: 'unity_dialogues_path',
        document_id: 'forgeron-3f2a',
        error_type: 'PermissionError',
        error: "[Errno 13] Permission denied: '/srv/app/data/app.db'",
        max_completion_tokens: 'Input should be greater than 100',
      },
    })
    for (const shown of [getErrorMessage(error), failureMessage('Aperçu indisponible', error)]) {
      expect(shown).not.toMatch(/unity_dialogues_path|forgeron|PermissionError|\/srv|max_completion_tokens|VALIDATION_ERROR/)
      expect(shown).toContain('emande refusée : une valeur n’est pas acceptée.')
    }
  })
})

describe('failureMessage', () => {
  it.each([
    [network, 'Aperçu indisponible : serveur injoignable.'],
    [timeout, "Aperçu indisponible : le serveur n'a pas répondu à temps."],
    [http(502, '<html>'), 'Aperçu indisponible : le serveur a rencontré une erreur.'],
    [enveloped(500, { code: 'INTERNAL_ERROR', message: 'KeyError: x' }), 'Aperçu indisponible : le serveur a rencontré une erreur.'],
    [enveloped(403, { message: 'Lecture seule en invité.' }), 'Aperçu indisponible : lecture seule en invité.'],
    [enveloped(502, { message: 'Notion ne répond pas.' }), 'Aperçu indisponible : Notion ne répond pas.'],
    [new TypeError('x is not a function'), "Aperçu indisponible : erreur inattendue de l'application."],
  ])('%#', (error, expected) => {
    expect(failureMessage('Aperçu indisponible', error)).toBe(expected)
  })
})
