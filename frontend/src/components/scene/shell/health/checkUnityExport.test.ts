import { beforeEach, expect, it, vi } from 'vitest'
import { useGraphStore } from '../../../../store/graphStore'
import { useSceneDiagnosticsStore } from '../../../../store/sceneDiagnosticsStore'
import { validateSavedDialogue } from '../../../../store/utils/savedDialogueRender'
import { checkUnityExport } from './checkUnityExport'

vi.mock('../../../../store/utils/savedDialogueRender', () => ({ validateSavedDialogue: vi.fn() }))

const exportCheck = () => useSceneDiagnosticsStore.getState().exportCheck

beforeEach(() => {
  useGraphStore.setState({ documentId: 'scene-a' })
  useSceneDiagnosticsStore.setState({ exportCheck: { status: 'idle' } })
})

it('range le verdict du schéma, erreurs comprises', async () => {
  vi.mocked(validateSavedDialogue).mockResolvedValue({ is_valid: false, errors: ['champ manquant'] } as never)
  await checkUnityExport()
  expect(exportCheck()).toMatchObject({ status: 'invalid', errors: ['champ manquant'] })
})

it.each(['verdict', 'échec'])('scène changée pendant la vérification : son %s ne se dit pas de l’autre', async (issue) => {
  vi.mocked(validateSavedDialogue).mockImplementation(async () => {
    useGraphStore.setState({ documentId: 'scene-b' })
    useSceneDiagnosticsStore.setState({ exportCheck: { status: 'idle' } })
    if (issue === 'échec') throw new Error('Réseau indisponible')
    return { is_valid: true } as never
  })
  await checkUnityExport()
  expect(exportCheck()).toEqual({ status: 'idle' })
})
