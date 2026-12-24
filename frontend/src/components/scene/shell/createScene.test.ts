/**
 * Création d'une scène (story 20.5, lot C) : id neutre, PUT `createOnly`, une seule relance sur 409.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as documentsAPI from '../../../api/documents'
import { NEW_SCENE_TITLE, SCENE_ID_COLLISION_MESSAGE, createScene, newSceneId } from './createScene'

vi.mock('../../../api/documents', () => ({ putDocument: vi.fn() }))

const conflict = () => Object.assign(new Error('conflit'), { response: { status: 409, data: {} } })

describe('createScene', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('tire un id neutre `scene_` + 8 hex, jamais deux fois le même', () => {
    const ids = new Set(Array.from({ length: 50 }, () => newSceneId()))
    for (const id of ids) expect(id).toMatch(/^scene_[0-9a-f]{8}$/)
    expect(ids.size).toBe(50)
  })

  it('succès : PUT createOnly d’un document vide en brouillon, révision 1', async () => {
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 1 } as never)

    const created = await createScene({ nextId: () => 'scene_0a1b2c3d' })

    expect(created).toEqual({ documentId: 'scene_0a1b2c3d', title: NEW_SCENE_TITLE })
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
    expect(documentsAPI.putDocument).toHaveBeenCalledWith('scene_0a1b2c3d', {
      document: { schemaVersion: '1.2.0', title: 'Nouvelle scène', nodes: [] },
      revision: 1,
      validationMode: 'draft',
      createOnly: true,
    })
  })

  it('document et titre fournis : c’est ce document qui est enregistré, sous ce titre', async () => {
    vi.mocked(documentsAPI.putDocument).mockResolvedValue({ revision: 1 } as never)
    const nodes = [{ id: 'START', speaker: 'Grish', line: 'Ah.', choices: [] }]

    const created = await createScene({
      document: { schemaVersion: '1.1.0', title: 'A/B Alpha #1', nodes },
      title: 'Alpha #1',
      nextId: () => 'scene_0a1b2c3d',
    })

    expect(created).toEqual({ documentId: 'scene_0a1b2c3d', title: 'Alpha #1' })
    expect(documentsAPI.putDocument).toHaveBeenCalledWith(
      'scene_0a1b2c3d',
      expect.objectContaining({ document: { schemaVersion: '1.1.0', title: 'Alpha #1', nodes }, createOnly: true }),
    )
  })

  it('collision : un 409 tire un second id, une seule relance', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValueOnce(conflict()).mockResolvedValueOnce({ revision: 1 } as never)
    const ids = ['scene_aaaaaaaa', 'scene_bbbbbbbb']

    const created = await createScene({ nextId: () => ids.shift() as string })

    expect(created.documentId).toBe('scene_bbbbbbbb')
    expect(vi.mocked(documentsAPI.putDocument).mock.calls.map((c) => c[0])).toEqual([
      'scene_aaaaaaaa',
      'scene_bbbbbbbb',
    ])
  })

  it('double collision : message, pas de troisième PUT', async () => {
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(conflict())

    await expect(createScene()).rejects.toThrow(SCENE_ID_COLLISION_MESSAGE)
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(2)
  })

  it('autre erreur : relancée telle quelle, sans nouvel essai', async () => {
    const forbidden = Object.assign(new Error('interdit'), { response: { status: 403 } })
    vi.mocked(documentsAPI.putDocument).mockRejectedValue(forbidden)

    await expect(createScene()).rejects.toBe(forbidden)
    expect(documentsAPI.putDocument).toHaveBeenCalledTimes(1)
  })
})
