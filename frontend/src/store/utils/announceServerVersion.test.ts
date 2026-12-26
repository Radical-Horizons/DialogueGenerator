/** Annonce d'une scène modifiée ailleurs ou récupérée : où elle s'affiche, ce qu'elle dit, à quel rythme. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MergeReport } from '../../utils/sceneMerge'
import { toastManager } from '../toastStore'
import { announceServerVersion, QUIET_MERGE_NOTICE_MS } from './announceServerVersion'

const QUIET: MergeReport = { collided: [], collidedHeader: [], restored: [] }
const COLLISION: MergeReport = { ...QUIET, collided: ['n1'] }
const OPEN = { documentId: 'dial.json', title: 'Atelier', isOpen: true }
const IN_SCENE = ['info', undefined, undefined, { placement: 'scene', mono: true }]

let show: ReturnType<typeof vi.spyOn>
let leaveScene: () => void
/** Chaque test part plus d'une minute après la dernière annonce du précédent. */
let now = Date.UTC(2026, 11, 26)

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime((now += 2 * QUIET_MERGE_NOTICE_MS))
  show = vi.spyOn(toastManager, 'show').mockImplementation(() => undefined as never)
  leaveScene = toastManager.registerSceneRegion()
})
afterEach(() => {
  leaveScene()
  show.mockRestore()
  vi.useRealTimers()
})

describe('announceServerVersion', () => {
  it('versions réunies dans la scène : annonce mono dans sa région, qui dit s’il y a un texte à relire', () => {
    announceServerVersion({ origin: 'merge', merge: QUIET }, OPEN)
    announceServerVersion({ origin: 'conflict', merge: COLLISION }, OPEN)

    expect(show.mock.calls).toEqual([
      ['SCÈNE MODIFIÉE AILLEURS\nLES DEUX VERSIONS SONT RÉUNIES', ...IN_SCENE],
      [
        'SCÈNE MODIFIÉE AILLEURS\nÉCRIT DES DEUX CÔTÉS : 1 RÉPLIQUE\nVOTRE TEXTE RESTE · L’AUTRE EST DANS VERSIONS',
        ...IN_SCENE,
      ],
    ])
  })

  it('écrire à deux ne répète pas l’annonce d’une fusion sans rien à relire', () => {
    for (let sent = 0; sent < 3; sent += 1) {
      announceServerVersion({ origin: 'merge', merge: QUIET }, OPEN)
      vi.advanceTimersByTime(1000)
    }
    expect(show).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(QUIET_MERGE_NOTICE_MS)
    announceServerVersion({ origin: 'merge', merge: QUIET }, OPEN)
    expect(show).toHaveBeenCalledTimes(2)
  })

  it('aucune scène à l’écran : toast ordinaire, qui la nomme', () => {
    leaveScene()
    announceServerVersion({ origin: 'conflict', merge: COLLISION }, OPEN)
    expect(show.mock.calls).toEqual([
      [
        '« Atelier » avait été modifiée ailleurs : les deux versions sont réunies. Écrit des deux côtés : 1 réplique. Votre texte reste, l’autre est dans Versions.',
        'info',
      ],
    ])
  })

  it('autre scène ouverte avant la réponse : l’annonce ne va pas dans la sienne', () => {
    announceServerVersion({ origin: 'merge', merge: QUIET }, { ...OPEN, isOpen: false })
    expect(show.mock.calls).toEqual([
      ['« Atelier » avait été modifiée ailleurs : les deux versions sont réunies.', 'info'],
    ])
  })

  it('scène sans titre : nommée par son fichier', () => {
    announceServerVersion({ origin: 'merge', merge: QUIET }, { documentId: 'dial.json', title: '', isOpen: false })
    expect(show.mock.calls[0][0]).toBe('« dial » avait été modifiée ailleurs : les deux versions sont réunies.')
  })

  it('scène récupérée d’une sauvegarde : l’annonce dit où est l’état récupéré', () => {
    const mark = { origin: 'recovery', recovery: { from: 6, isWorkedOn: false } } as const
    announceServerVersion(mark, OPEN)
    announceServerVersion(mark, { ...OPEN, isOpen: false })
    expect(show.mock.calls).toEqual([
      ['SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE\nCELLE D’ICI RESTE · L’ÉTAT RÉCUPÉRÉ EST DANS VERSIONS', ...IN_SCENE],
      ['« Atelier » avait été récupérée d’une sauvegarde : la scène d’ici reste, l’état récupéré est dans Versions.', 'info'],
    ])
  })

  it('scène récupérée puis modifiée : l’annonce dit que cette suite aussi est dans Versions', () => {
    const mark = { origin: 'recovery', recovery: { from: 6, isWorkedOn: true } } as const
    announceServerVersion(mark, OPEN)
    announceServerVersion(mark, { ...OPEN, isOpen: false })
    expect(show.mock.calls).toEqual([
      [
        'SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE, PUIS MODIFIÉE\nCELLE D’ICI RESTE · CE QUI A ÉTÉ ÉCRIT DEPUIS EST DANS VERSIONS',
        ...IN_SCENE,
      ],
      [
        '« Atelier » avait été récupérée d’une sauvegarde, puis modifiée : la scène d’ici reste, ce qui a été écrit depuis est dans Versions.',
        'info',
      ],
    ])
  })

  it('lot, renommage ou restauration sans autre version : rien à annoncer', () => {
    announceServerVersion({ origin: 'lot' }, OPEN)
    expect(show).not.toHaveBeenCalled()
  })
})
