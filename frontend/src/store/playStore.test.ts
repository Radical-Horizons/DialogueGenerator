/**
 * Story 20.24 lot A : partie de la vue Jouer, par scène, en session ; chaque changement recopie le
 * chemin joué dans `scriptPathStore`.
 */
import { beforeEach, describe, expect, it } from 'vitest'
import { EMPTY_GAME, playingAt, setPlayingAt, usePlayStore } from './playStore'
import { useScriptPathStore } from './scriptPathStore'

const game = (sceneId = 'forgeron') => usePlayStore.getState().games[sceneId] ?? EMPTY_GAME
const scriptPath = (sceneId = 'forgeron') => useScriptPathStore.getState().paths[sceneId]

describe('playStore (story 20.24)', () => {
  beforeEach(() => {
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
    window.localStorage.clear()
  })

  it('choisir ajoute un pas, marque le choix testé et écrit le chemin du Script', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } }, 'START::0')
    store.choose('forgeron', { choiceIndex: 1 }, 'n-reussite::1')
    expect(game().steps).toEqual([
      { kind: 'choice', choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } },
      { kind: 'choice', choiceIndex: 1 },
    ])
    expect(game().tested).toEqual({ 'START::0': true, 'n-reussite::1': true })
    expect(scriptPath()).toEqual([{ choiceIndex: 0, outcome: 2 }, { choiceIndex: 1 }])
  })

  it('les parties sont rangées par scène, extension et casse comprises', () => {
    usePlayStore.getState().choose('Forgeron.json', { choiceIndex: 1 }, 'START::1')
    expect(game('forgeron').steps).toHaveLength(1)
    expect(game('autre')).toBe(EMPTY_GAME)
  })

  it('« Continuer » entre dans la partie, pas dans le chemin du Script', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 1 }, 'START::1')
    store.continueLinear('forgeron')
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 1 }, { kind: 'continue' }])
    expect(scriptPath()).toEqual([{ choiceIndex: 1 }])
  })

  it('revenir retire le dernier choix et les « Continuer » qui le suivent ; sans pas, rien', () => {
    const store = usePlayStore.getState()
    store.back('forgeron')
    expect(game().steps).toEqual([])
    expect(scriptPath()).toBeUndefined()
    store.choose('forgeron', { choiceIndex: 0, outcome: 2 }, 'START::0')
    store.choose('forgeron', { choiceIndex: 1 }, 'X::1')
    store.continueLinear('forgeron')
    store.back('forgeron')
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 2 }])
    expect(scriptPath()).toEqual([{ choiceIndex: 0, outcome: 2 }])
    // Les choix testés restent dans la session.
    expect(game().tested['X::1']).toBe(true)
  })

  it('forcer remplace l’issue, la marque forcée et tronque la partie après ce pas', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } }, 'START::0')
    store.choose('forgeron', { choiceIndex: 1 }, 'A::1')
    store.choose('forgeron', { choiceIndex: 0 }, 'B::0')
    store.force('forgeron', 0, 0, 2)
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 0, scores: { a: 8, b: 6 }, forced: true }])
    expect(scriptPath()).toEqual([{ choiceIndex: 0, outcome: 0 }])
    // Revenir à l'issue calculée lève le forçage.
    store.force('forgeron', 0, 2, 2)
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } }])
  })

  it('forcer l’issue déjà suivie ne touche à rien : la suite de la partie reste', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0, outcome: 2, scores: { a: 8, b: 6 } }, 'START::0')
    store.choose('forgeron', { choiceIndex: 1 }, 'A::1')
    const before = game().steps
    store.force('forgeron', 0, 2, 2)
    expect(game().steps).toBe(before)
    expect(game().steps).toHaveLength(2)
  })

  it('un flag s’impose à la position courante et part avec les pas retirés', () => {
    const store = usePlayStore.getState()
    store.setFlag('forgeron', 'MetGrish', true)
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.setFlag('forgeron', 'Visite', false)
    expect(game().flagOverrides).toEqual({ 0: { MetGrish: true }, 1: { Visite: false } })
    store.back('forgeron')
    expect(game().flagOverrides).toEqual({ 0: { MetGrish: true } })
  })

  it('rejouer vide la partie et les flags imposés, sans confirmation', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.setFlag('forgeron', 'MetGrish', true)
    store.restart('forgeron')
    expect(game().steps).toEqual([])
    expect(game().flagOverrides).toEqual({})
    expect(scriptPath()).toEqual([])
  })

  it('remplacer les pas (partie tronquée par une édition ailleurs) réécrit le chemin', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.choose('forgeron', { choiceIndex: 3 }, 'A::3')
    store.replaceSteps('forgeron', [{ kind: 'choice', choiceIndex: 0 }])
    expect(scriptPath()).toEqual([{ choiceIndex: 0 }])
  })

  it('le rail se replie et se déplie', () => {
    expect(usePlayStore.getState().railOpen).toBe(true)
    usePlayStore.getState().toggleRail()
    expect(usePlayStore.getState().railOpen).toBe(false)
  })

  it('traits et bases de relation : réglages de la partie, gardés par R et RETOUR ARRIÈRE (lot B)', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.setTrait('forgeron', 'Empathique', 3)
    store.setRelationBase('forgeron', 'Grish', 'influence', 3)
    store.setRelationBase('forgeron', 'Grish', 'respect', -1)
    expect(game().traits).toEqual({ Empathique: 3 })
    expect(game().relationBase).toEqual({ Grish: { respect: -1, influence: 3 } })
    expect(game().steps).toHaveLength(1)
    store.back('forgeron')
    store.choose('forgeron', { choiceIndex: 1 }, 'START::1')
    store.restart('forgeron')
    expect(game().steps).toEqual([])
    expect(game().traits).toEqual({ Empathique: 3 })
    expect(game().relationBase).toEqual({ Grish: { respect: -1, influence: 3 } })
  })

  it('régler un trait ne touche ni aux pas ni au chemin du Script', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    const path = scriptPath()
    store.setTrait('forgeron', 'Loyal', 10)
    expect(scriptPath()).toBe(path)
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0 }])
  })
})

describe('playStore — réglages du lot C', () => {
  beforeEach(() => {
    usePlayStore.getState().reset()
    useScriptPathStore.getState().reset()
  })

  it('réputation, effort et issue imposée : réglages de la partie, jamais des pas', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 1 }, 'START::1')
    store.setReputation('forgeron', 'estime::forge', 4)
    store.setEffortBase('forgeron', 6)
    store.setForcedIssue('forgeron', 1)
    expect(game().steps).toHaveLength(1)
    expect(game().reputationOverrides).toEqual({ 1: { 'estime::forge': 4 } })
    expect(game().effortBase).toBe(6)
    expect(game().forcedIssue).toBe(1)
    store.back('forgeron')
    expect(game().reputationOverrides).toEqual({})
  })

  it('effacer l’historique, puis revenir avant : l’effacement tombe', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.choose('forgeron', { choiceIndex: 0 }, 'n-b::0')
    store.clearHistory('forgeron')
    expect(game().historyClearedAt).toBe(2)
    store.back('forgeron')
    expect(game().historyClearedAt).toBeNull()
  })

  it('répliques vues : ajoutées une fois, rien d’écrit si rien de neuf', () => {
    const store = usePlayStore.getState()
    store.markVisited('forgeron', ['START', 'n-b'])
    const before = usePlayStore.getState().games
    store.markVisited('forgeron', ['START'])
    expect(usePlayStore.getState().games).toBe(before)
    expect(game().visited).toEqual({ START: true, 'n-b': true })
  })

  it('aller à : pas remplacés, réglages positionnels oubliés ; début imposé sans chemin de Script ; R revient', () => {
    const store = usePlayStore.getState()
    store.choose('forgeron', { choiceIndex: 1 }, 'START::1')
    store.setFlag('forgeron', 'MetGrish', true)
    store.jumpTo('forgeron', [{ kind: 'choice', choiceIndex: 0 }], null)
    expect(game().steps).toEqual([{ kind: 'choice', choiceIndex: 0 }])
    expect(game().flagOverrides).toEqual({})
    expect(scriptPath()).toEqual([{ choiceIndex: 0 }])
    store.jumpTo('forgeron', [], 'n-isole')
    expect(game().startNodeId).toBe('n-isole')
    expect(scriptPath()).toEqual([])
    store.restart('forgeron')
    expect(game().startNodeId).toBeNull()
  })


  it('aller à : les réglages de l’ouverture restent', () => {
    const store = usePlayStore.getState()
    store.setFlag('forgeron', 'Aide', true)
    store.choose('forgeron', { choiceIndex: 0 }, 'START::0')
    store.setFlag('forgeron', 'Tard', true)
    store.jumpTo('forgeron', [{ kind: 'choice', choiceIndex: 1 }], null)
    expect(game().flagOverrides).toEqual({ 0: { Aide: true } })
  })

  it('réplique où la partie attend : posée par la vue, lue par scène, vidée au reset', () => {
    setPlayingAt('Forgeron.json', 'n-b')
    expect(playingAt('forgeron')).toBe('n-b')
    setPlayingAt('forgeron', null)
    expect(playingAt('forgeron')).toBeNull()
    setPlayingAt('forgeron', 'n-c')
    usePlayStore.getState().reset()
    expect(playingAt('forgeron')).toBeNull()
  })
})
