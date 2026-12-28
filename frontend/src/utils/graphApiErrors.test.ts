import { describe, expect, it } from 'vitest'
import { apiRefusal, networkFailure } from '../testFixtures/apiErrors'
import { SCENES_FOLDER_UNAVAILABLE } from './errorCodes'
import { exportFailureMessage, exportRefusedMessage, isScenesFolderUnavailable, refusedExportIssues } from './graphApiErrors'

describe('isScenesFolderUnavailable', () => {
  it('se décide sur le code, quel que soit le texte', () => {
    expect(isScenesFolderUnavailable(apiRefusal('Phrase quelconque.', { code: SCENES_FOLDER_UNAVAILABLE }))).toBe(true)
    expect(isScenesFolderUnavailable(apiRefusal('Le chemin Unity (unity_dialogues_path) est absent.'))).toBe(false)
    expect(isScenesFolderUnavailable(new Error('unity_dialogues_path'))).toBe(false)
  })
})

describe('exportFailureMessage', () => {
  it('dossier des scènes inaccessible : la cause et qui prévenir, sans chemin', () => {
    const error = apiRefusal('Le serveur…', { status: 503, code: SCENES_FOLDER_UNAVAILABLE })
    expect(exportFailureMessage('Export impossible', error)).toBe(
      "Export impossible : le serveur n'accède plus au dossier des scènes. Si l'erreur revient, prévenir l'administrateur.",
    )
  })

  it('autre panne : sa cause', () => {
    expect(exportFailureMessage('Export impossible', networkFailure())).toBe('Export impossible : serveur injoignable.')
  })
})

it('exportRefusedMessage : accord au nombre', () => {
  expect(exportRefusedMessage(1)).toBe('Export refusé : 1 erreur à corriger, listée dans le panneau.')
  expect(exportRefusedMessage(3)).toBe('Export refusé : 3 erreurs à corriger, listées dans le panneau.')
})

describe('refusedExportIssues', () => {
  it('rend les erreurs du serveur avec leur réplique, `null` pour une panne ou un autre refus', () => {
    const issue = { code: 'x', message: 'Une réponse est vide.', node_id: 'n1', document_id: 'scene_a' }
    const refused = apiRefusal('Export refusé.', {
      details: { validation_errors: [issue.message], structured_errors: [issue] },
    })
    expect(refusedExportIssues(refused)).toEqual([issue])
    const flat = apiRefusal('Export refusé.', { details: { validation_errors: ['Une réponse est vide.', '', 3] } })
    expect(refusedExportIssues(flat)).toEqual([{ code: 'validation_error', message: 'Une réponse est vide.' }])
    expect(refusedExportIssues(apiRefusal('Export refusé.'))).toBeNull()
    expect(refusedExportIssues(networkFailure())).toBeNull()
  })
})
