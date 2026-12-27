/**
 * Reprise de l'Accueil (story 20.26 lot A) : stockage gardé, libellé de position, « LAISSÉE … ».
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  SCENE_RESUME_STORAGE_KEY,
  formatSceneLeftAt,
  readSceneResume,
  sceneResumePosition,
  writeSceneResume,
  type SceneResume,
} from './sceneResume'

const RESUME: SceneResume = {
  sceneId: 'forgeron',
  view: 'jouer',
  at: '2026-12-11T11:24:00',
  position: 'réponse 01 · Réussite, suite à écrire',
}

afterEach(() => {
  vi.restoreAllMocks()
  window.localStorage.clear()
})

describe('stockage de la reprise', () => {
  it('écrit puis relit la reprise', () => {
    writeSceneResume(RESUME)
    expect(readSceneResume()).toEqual(RESUME)
  })

  it('valeur illisible ou incomplète : pas de reprise', () => {
    window.localStorage.setItem(SCENE_RESUME_STORAGE_KEY, '{pas du json')
    expect(readSceneResume()).toBeNull()
    window.localStorage.setItem(SCENE_RESUME_STORAGE_KEY, JSON.stringify({ ...RESUME, view: 'carte' }))
    expect(readSceneResume()).toBeNull()
    window.localStorage.setItem(SCENE_RESUME_STORAGE_KEY, JSON.stringify({ ...RESUME, at: 'hier' }))
    expect(readSceneResume()).toBeNull()
  })

  it('stockage refusé : rien ne casse, pas de reprise', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError')
    })
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError')
    })
    expect(() => writeSceneResume(RESUME)).not.toThrow()
    expect(readSceneResume()).toBeNull()
  })
})

describe('sceneResumePosition', () => {
  const TESTED = [
    {
      id: 'START',
      line: 'Bonjour.',
      choices: [{ text: 'Tenter', test: 'Force:10', testSuccessNode: 'END' }, { text: 'Partir', targetNode: 'A' }],
    },
    { id: 'A', line: 'Adieu.', choices: [{ text: 'Revenir', targetNode: 'START' }] },
    { id: 'B', line: 'Fin.' },
  ]

  it('dernière étape, issue nommée, puis suite à écrire', () => {
    expect(sceneResumePosition(TESTED, [])).toBe('réponse 01 · Réussite, suite à écrire')
    expect(sceneResumePosition(TESTED, [{ choiceIndex: 0, outcome: 0 }])).toBe(
      'réponse 01 · Échec critique, suite à écrire',
    )
  })

  it('renvoi vers une réplique déjà lue', () => {
    expect(sceneResumePosition(TESTED, [{ choiceIndex: 1 }, { choiceIndex: 0 }])).toBe(
      'réponse 01, renvoi vers Ouverture',
    )
    // Étape restée d'une suite que cette réponse n'a plus.
    expect(sceneResumePosition(TESTED, [{ choiceIndex: 1 }, { choiceIndex: 0 }, { choiceIndex: 0 }])).toBe(
      'réponse 01, renvoi vers Ouverture',
    )
  })

  it('fin voulue : « fin »', () => {
    const ended = [{ id: 'START', line: 'x', choices: [{ text: 'Partir', targetNode: 'END', intendedEnd: true }] }]
    expect(sceneResumePosition(ended, [])).toBe('réponse 01, fin')
  })

  it('sans étape : « ouverture »', () => {
    expect(sceneResumePosition([{ id: 'START', line: 'Seul.' }], [])).toBe('ouverture')
    expect(sceneResumePosition(undefined, [])).toBe('ouverture')
  })
})

describe('formatSceneLeftAt', () => {
  const now = new Date(2026, 11, 11, 15, 0)

  it.each([
    [new Date(2026, 11, 11, 11, 24), 'LAISSÉE À 11:24'],
    [new Date(2026, 11, 9, 11, 24), 'LAISSÉE LE 09/12 À 11:24'],
    [new Date(2025, 0, 3, 8, 5), 'LAISSÉE LE 03/01/2025 À 08:05'],
  ])('%s → %s', (date, expected) => {
    expect(formatSceneLeftAt(date.toISOString(), now)).toBe(expected)
  })

  it('date illisible : rien', () => {
    expect(formatSceneLeftAt('jamais', now)).toBeNull()
  })
})
