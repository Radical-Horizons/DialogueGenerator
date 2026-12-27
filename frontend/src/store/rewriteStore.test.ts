/**
 * Story 20.13 : réécriture d'une sélection — écrivains existants, une étape d'undo, fermeture
 * quand le texte bouge ailleurs.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Node } from 'reactflow'
import { useGraphStore } from './graphStore'
import { openScene } from '../testFixtures/openScene'
import { useRewriteStore } from './rewriteStore'
import { beginLineEdit } from './editJournal/lineFields'
import { endLineEdit } from './editJournal/lineVersions'
import { useEditJournalStore } from './editJournalStore'
import { useSceneProfileStore } from './sceneProfileStore'
import { commitNodeText } from './utils/nodeTextField'

const rewriteSpan = vi.fn()
const estimateRewriteSpan = vi.fn()
vi.mock('../api/graphRewrite', () => ({
  rewriteSpan: (...args: unknown[]) => rewriteSpan(...args),
  estimateRewriteSpan: (...args: unknown[]) => estimateRewriteSpan(...args),
}))

const getEditJournal = vi.fn()
vi.mock('../api/editJournal', () => ({
  getEditJournal: (...args: unknown[]) => getEditJournal(...args),
  putEditJournal: vi.fn().mockResolvedValue({ revision: 2 }),
  putEditJournalKeepalive: vi.fn().mockResolvedValue({ revision: 2 }),
}))

const LINE = 'Vous ne cédez pas la toile, Maîtresse, vous la confiez à quelqu’un.'
const SPAN = 'pas la toile, Maîtresse, vous la confiez'
const START = LINE.indexOf(SPAN)

const node = (): Node => ({
  id: 'n1',
  type: 'dialogueNode',
  position: { x: 0, y: 0 },
  data: {
    id: 'n1',
    title: '',
    speaker: 'PNJ',
    line: LINE,
    choices: [{ choiceId: 'c1', text: 'Je la garde.', targetNode: 'END' }],
  },
})

const lineOf = () => useGraphStore.getState().nodes.find((n) => n.id === 'n1')?.data.line as string

function open(): void {
  const opened = useRewriteStore.getState().open({
    ownerId: 'owner',
    nodeId: 'n1',
    field: 'line',
    start: START,
    end: START + SPAN.length,
  })
  expect(opened).toBe(true)
}

async function openWithProposals(proposals = ['rien, Maîtresse, vous le confiez', 'rien du tout', 'aucune toile']) {
  rewriteSpan.mockResolvedValueOnce({ variants: proposals, call_id: 'c', cost_usd: 0.002, cost_eur: 0.0018, model_id: 'm' })
  open()
  await useRewriteStore.getState().launch()
  expect(useRewriteStore.getState().active?.status).toBe('proposal')
}

describe('rewriteStore (story 20.13)', () => {
  beforeEach(() => {
    rewriteSpan.mockReset()
    estimateRewriteSpan.mockReset()
    estimateRewriteSpan.mockResolvedValue({
      prompt_tokens: 2000,
      completion_tokens: 300,
      estimated_cost_usd: 0.005,
      estimated_cost_eur: 0.0046,
      model_id: 'm',
    })
    useGraphStore.getState().resetGraph()
    openScene({
      nodes: [node()],
      edges: [],
      undoStack: [],
      redoStack: [],
      dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'scene-a' },
    })
  })

  afterEach(() => {
    useRewriteStore.getState().close()
  })

  it('ouvre sur la plage et estime en euros sans rien écrire', async () => {
    open()
    await vi.waitFor(() => expect(useRewriteStore.getState().active?.estimateState).toBe('ready'))
    const active = useRewriteStore.getState().active!
    expect(active.status).toBe('compose')
    expect(active.estimate).toEqual({ tokens: 2300, costEur: 0.0046 })
    expect(estimateRewriteSpan.mock.calls[0][0]).toMatchObject({
      dialogue_id: 'scene-a',
      node_id: 'n1',
      field: 'line',
      text: LINE,
      start: START,
      end: START + SPAN.length,
    })
    expect(lineOf()).toBe(LINE)
  })

  it('refuse une plage vide ou faite d’espaces', () => {
    const store = useRewriteStore.getState()
    expect(store.open({ ownerId: 'o', nodeId: 'n1', field: 'line', start: 3, end: 3 })).toBe(false)
    expect(store.open({ ownerId: 'o', nodeId: 'n1', field: 'line', start: 4, end: 5 })).toBe(false)
  })

  it('accepte tout en une étape d’undo, et CTRL+Z rend l’original et la proposition', async () => {
    await openWithProposals()
    const before = useGraphStore.getState().undoStack.length
    useRewriteStore.getState().acceptAll()
    expect(lineOf()).toBe(LINE.replace(SPAN, 'rien, Maîtresse, vous le confiez'))
    expect(useGraphStore.getState().undoStack.length).toBe(before + 1)
    expect(useRewriteStore.getState().active?.status).toBe('accepted')

    expect(useRewriteStore.getState().undoAfterDone()).toBe(true)
    expect(lineOf()).toBe(LINE)
    expect(useRewriteStore.getState().active?.status).toBe('proposal')
    expect(useGraphStore.getState().undoStack.length).toBe(before)
  })

  it('CTRL+→ accepte un changement par pression, toute la session tient en une étape', async () => {
    await openWithProposals()
    const changes = useRewriteStore.getState().active!.changes
    expect(changes.length).toBeGreaterThan(1)
    const before = useGraphStore.getState().undoStack.length
    useRewriteStore.getState().acceptNext()
    expect(lineOf()).not.toBe(LINE)
    expect(useRewriteStore.getState().active?.accepted).toBe(1)
    for (let i = 1; i < changes.length; i++) useRewriteStore.getState().acceptNext()
    expect(useRewriteStore.getState().active?.status).toBe('accepted')
    expect(lineOf()).toBe(LINE.replace(SPAN, 'rien, Maîtresse, vous le confiez'))
    expect(useGraphStore.getState().undoStack.length).toBe(before + 1)
    useGraphStore.getState().undo()
    expect(lineOf()).toBe(LINE)
  })

  it('réplique réécrite en entier : une version « Retouchée » au journal, après le texte d’origine (20.17)', async () => {
    getEditJournal.mockResolvedValueOnce({ journal: { entries: {} }, revision: 1 })
    useEditJournalStore.getState().reset()
    await useEditJournalStore.getState().load('scene-a', { canWrite: true })
    await openWithProposals()
    useRewriteStore.getState().acceptAll()
    const versions = useEditJournalStore.getState().entries.n1?.versions ?? []
    expect(versions.map((v) => [v.kind, v.text])).toEqual([
      ['originale', LINE],
      ['retouchee', lineOf()],
    ])
    expect(versions[1].rewrite).toBe(true)
    useEditJournalStore.getState().reset()
  })

  it('réécriture acceptée pendant la saisie : la version d’avant est le texte à l’ouverture du champ (20.17)', async () => {
    getEditJournal.mockResolvedValueOnce({ journal: { entries: {} }, revision: 1 })
    useEditJournalStore.getState().reset()
    await useEditJournalStore.getState().load('scene-a', { canWrite: true })
    beginLineEdit('n1')
    commitNodeText('n1', 'line', `${LINE} Encore`)
    await openWithProposals()
    useRewriteStore.getState().acceptAll()
    endLineEdit('n1')
    const versions = useEditJournalStore.getState().entries.n1?.versions ?? []
    expect(versions.map((v) => [v.kind, v.text])).toEqual([
      ['originale', LINE],
      ['retouchee', lineOf()],
    ])
    expect(versions[1].rewrite).toBe(true)
    useEditJournalStore.getState().reset()
  })

  it('CTRL+→ jusqu’au dernier changement : une seule version, à la fin (20.17)', async () => {
    getEditJournal.mockResolvedValueOnce({ journal: { entries: {} }, revision: 1 })
    useEditJournalStore.getState().reset()
    await useEditJournalStore.getState().load('scene-a', { canWrite: true })
    await openWithProposals()
    const total = useRewriteStore.getState().active?.changes.length ?? 0
    expect(total).toBeGreaterThan(1)
    useRewriteStore.getState().acceptNext()
    expect(useEditJournalStore.getState().entries.n1?.versions ?? []).toHaveLength(0)
    for (let i = 1; i < total; i++) useRewriteStore.getState().acceptNext()
    expect((useEditJournalStore.getState().entries.n1?.versions ?? []).map((v) => v.kind)).toEqual(['originale', 'retouchee'])
    useEditJournalStore.getState().reset()
  })

  it('une frappe juste après l’acceptation ouvre sa propre étape', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptAll()
    const accepted = lineOf()
    const n = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode('n1', { data: { ...n.data, line: `${accepted}!` } })
    expect(useRewriteStore.getState().active).toBeNull()
    useGraphStore.getState().undo()
    expect(lineOf()).toBe(accepted)
  })

  it('ÉCHAP refuse sans écrire ; CTRL+Z réaffiche la proposition', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    useRewriteStore.getState().refuse()
    expect(lineOf()).toBe(LINE)
    expect(useRewriteStore.getState().active?.status).toBe('refused')
    expect(useRewriteStore.getState().undoAfterDone()).toBe(true)
    expect(useRewriteStore.getState().active?.status).toBe('proposal')
    expect(useRewriteStore.getState().active?.accepted).toBe(0)
  })

  it('changer de proposition recalcule le diff', async () => {
    await openWithProposals()
    useRewriteStore.getState().select(1)
    const active = useRewriteStore.getState().active!
    expect(active.index).toBe(1)
    expect(active.changes.map((c) => c.ins).join('')).toContain('rien du tout')
    useRewriteStore.getState().select(-1)
    useRewriteStore.getState().select(-1)
    expect(useRewriteStore.getState().active?.index).toBe(2)
  })

  it('le texte change ailleurs pendant la proposition : elle se ferme sans écrire', async () => {
    await openWithProposals()
    const n = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode('n1', { data: { ...n.data, line: 'Autre texte.' } })
    expect(useRewriteStore.getState().active).toBeNull()
    expect(lineOf()).toBe('Autre texte.')
  })

  it('la réponse arrive après une retouche : rien n’est posé', async () => {
    let resolve: (value: unknown) => void = () => {}
    rewriteSpan.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    open()
    const launched = useRewriteStore.getState().launch()
    const n = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode('n1', { data: { ...n.data, line: 'Retouché.' } })
    resolve({ variants: ['x'], call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    await launched
    expect(useRewriteStore.getState().active).toBeNull()
    expect(lineOf()).toBe('Retouché.')
  })

  it('une estimation relancée pendant l’appel ne fait pas jeter la réponse', async () => {
    let resolve: (value: unknown) => void = () => {}
    rewriteSpan.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    open()
    const launched = useRewriteStore.getState().launch()
    useRewriteStore.getState().setInstruction('plus sec')
    const estimated = useRewriteStore.getState().refreshEstimate()
    resolve({ variants: ['rien'], call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    await launched
    await estimated
    const active = useRewriteStore.getState().active!
    expect(active.status).toBe('proposal')
    expect(active.proposals).toEqual(['rien'])
    expect(active.estimateState).toBe('ready')
  })

  it('fermer pendant une acceptation partielle la défait si son étape est au sommet', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    expect(lineOf()).not.toBe(LINE)
    useRewriteStore.getState().close()
    expect(lineOf()).toBe(LINE)
    expect(useRewriteStore.getState().active).toBeNull()
  })

  it('ouvrir une autre réécriture défait aussi l’acceptation partielle', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    useRewriteStore.getState().open({ ownerId: 'o2', nodeId: 'n1', field: 'choice', choiceKey: 'c1', start: 0, end: 2 })
    expect(lineOf()).toBe(LINE)
  })

  it('fermer après une autre étape d’undo ne réécrit jamais le texte', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    const partial = lineOf()
    // Une autre étape au sommet (titre changé) : l'acceptation n'est plus défaisable sans elle.
    const n = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode('n1', { data: { ...n.data, title: 'Autre' } })
    useRewriteStore.getState().close()
    expect(lineOf()).toBe(partial)
    expect(useGraphStore.getState().nodes[0].data.title).toBe('Autre')
  })

  it('échec : sa cause dans la carte, texte intact', async () => {
    rewriteSpan.mockRejectedValueOnce({
      response: { status: 502, data: { error: { code: 'api_error', message: 'Le service du modèle est saturé.' } } },
    })
    open()
    await useRewriteStore.getState().launch()
    const active = useRewriteStore.getState().active!
    expect(active.status).toBe('compose')
    expect(active.error).toBe('Le service du modèle est saturé.')
    expect(lineOf()).toBe(LINE)
  })

  /** Autre geste de l'auteur sur la même réplique, qui ne touche pas au texte réécrit. */
  const retitle = (title: string) => {
    const n = useGraphStore.getState().nodes[0]
    useGraphStore.getState().updateNode('n1', { data: { ...n.data, title } })
  }
  const titleOf = () => useGraphStore.getState().nodes[0].data.title as string

  it('CTRL+→ après un autre geste : le changement suivant a sa propre étape, CTRL+Z ne défait que lui', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    const partial = lineOf()
    retitle('Autre')
    useRewriteStore.getState().acceptNext()
    expect(lineOf()).not.toBe(partial)

    useGraphStore.getState().undo()
    expect([lineOf(), titleOf()]).toEqual([partial, 'Autre'])
  })

  it.each([
    ['changer de proposition', () => useRewriteStore.getState().select(1)],
    ['refuser', () => useRewriteStore.getState().refuse()],
    ['relancer', () => void useRewriteStore.getState().launch()],
  ])('%s après une acceptation partielle suivie d’un autre geste : le texte revient, le geste reste', async (_name, leave) => {
    await openWithProposals()
    useRewriteStore.getState().acceptNext()
    retitle('Autre')
    leave()
    expect([lineOf(), titleOf()]).toEqual([LINE, 'Autre'])
    expect(useRewriteStore.getState().active).not.toBeNull()
  })

  it.each([
    ['acceptée', () => useRewriteStore.getState().acceptAll()],
    ['refusée', () => useRewriteStore.getState().refuse()],
  ])('proposition %s puis autre geste : CTRL+Z revient au graphe, la réécriture se ferme', async (_name, answer) => {
    await openWithProposals()
    answer()
    const line = lineOf()
    retitle('Autre')
    expect(useRewriteStore.getState().undoAfterDone()).toBe(false)
    expect(useRewriteStore.getState().active).toBeNull()
    expect([lineOf(), titleOf()]).toEqual([line, 'Autre'])
  })

  it('↶ de la barre après une acceptation : la proposition se réaffiche, prête à être reprise', async () => {
    await openWithProposals()
    useRewriteStore.getState().acceptAll()
    const accepted = lineOf()
    useGraphStore.getState().undo()
    expect(useRewriteStore.getState().active).toMatchObject({ status: 'proposal', accepted: 0 })
    useRewriteStore.getState().acceptAll()
    expect(lineOf()).toBe(accepted)
  })

  it('un autre dialogue s’ouvre, même réplique, même texte : la réécriture se ferme', async () => {
    await openWithProposals()
    openScene({
      nodes: [node()],
      dialogueMetadata: { ...useGraphStore.getState().dialogueMetadata, filename: 'scene-b' },
    })
    expect(useRewriteStore.getState().active).toBeNull()
  })

  it('l’envoi porte la fiche de la scène, enregistrée au passage, et le profil d’auteur', async () => {
    const voice = { id: 'sobre', name: 'Sobre', description: '', content: 'Sois sobre.', prebuilt: false }
    useSceneProfileStore.setState({ load: async () => {}, voices: [voice], status: 'ready' })
    openScene({
      nodes: [{ ...node(), data: { ...node().data, speaker: 'Grish' } }],
      scene: { npcs: [], pc: null, place: null, brief: '', linkedEntries: [], authorProfileId: 'sobre', castDeduced: true },
    })
    rewriteSpan.mockResolvedValueOnce({ variants: ['rien'], call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    open()
    await useRewriteStore.getState().launch()

    expect(useGraphStore.getState().scene).toMatchObject({ npcs: [{ name: 'Grish' }] })
    expect(rewriteSpan.mock.calls[0][0]).toMatchObject({ author_profile: 'Sois sobre.' })
  })

  describe('réponses dépassées', () => {
    const deferred = () => {
      let resolve!: (value: unknown) => void
      let reject!: (error: unknown) => void
      const promise = new Promise((done, fail) => ([resolve, reject] = [done, fail]))
      return { promise, resolve, reject }
    }
    const estimateOf = (tokens: number) => ({ prompt_tokens: tokens, completion_tokens: 0, estimated_cost_eur: 0 })
    const answer = (variant: string) => ({ variants: [variant], call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    const relaunch = () => {
      const [first, second] = [deferred(), deferred()]
      rewriteSpan.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      open()
      const firstLaunch = useRewriteStore.getState().launch()
      useRewriteStore.getState().close()
      open()
      const secondLaunch = useRewriteStore.getState().launch()
      return { first, second, firstLaunch, secondLaunch }
    }

    it('l’estimation d’avant n’écrase pas la dernière, et son échec non plus', async () => {
      const [first, second] = [deferred(), deferred()]
      estimateRewriteSpan
        .mockReturnValueOnce(first.promise)
        .mockReturnValueOnce(second.promise)
        .mockResolvedValueOnce(estimateOf(300))
      open()
      const waiting = [useRewriteStore.getState().refreshEstimate(), useRewriteStore.getState().refreshEstimate()]
      await vi.waitFor(() => expect(estimateRewriteSpan).toHaveBeenCalledTimes(3))
      first.resolve(estimateOf(100))
      second.reject(new Error('panne'))
      await Promise.all(waiting)
      expect(useRewriteStore.getState().active).toMatchObject({ estimate: { tokens: 300 }, estimateState: 'ready' })
    })

    it('estimation en échec : la carte le sait, la réécriture reste ouverte', async () => {
      estimateRewriteSpan.mockReset().mockRejectedValue(new Error('panne'))
      open()
      await vi.waitFor(() => expect(useRewriteStore.getState().active?.estimateState).toBe('error'))
      expect(useRewriteStore.getState().active?.status).toBe('compose')
    })

    it('lancer pendant un envoi ne paie pas deux fois', async () => {
      const sent = deferred()
      rewriteSpan.mockReturnValueOnce(sent.promise)
      open()
      const launched = useRewriteStore.getState().launch()
      await useRewriteStore.getState().launch()
      sent.resolve(answer('rien'))
      await launched
      expect(rewriteSpan).toHaveBeenCalledTimes(1)
    })

    it('réécriture fermée puis rouverte : la réponse de la première n’y arrive pas', async () => {
      const { first, second, firstLaunch, secondLaunch } = relaunch()
      first.resolve(answer('avant'))
      await firstLaunch
      expect(useRewriteStore.getState().active?.status).toBe('loading')
      second.resolve(answer('après'))
      await secondLaunch
      expect(useRewriteStore.getState().active?.proposals).toEqual(['après'])
    })

    it('réécriture fermée puis rouverte sans relancer : elle attend toujours sa consigne', async () => {
      const sent = deferred()
      rewriteSpan.mockReturnValueOnce(sent.promise)
      open()
      const launched = useRewriteStore.getState().launch()
      useRewriteStore.getState().close()
      open()
      sent.resolve(answer('avant'))
      await launched
      expect(useRewriteStore.getState().active).toMatchObject({ status: 'compose', proposals: [] })
    })

    it('réécriture fermée puis rouverte : l’échec de la première ne s’y affiche pas', async () => {
      const { first, second, firstLaunch, secondLaunch } = relaunch()
      first.reject(new Error('panne'))
      await firstLaunch
      expect(useRewriteStore.getState().active).toMatchObject({ status: 'loading', error: null })
      second.resolve(answer('après'))
      await secondLaunch
    })

    it('relance en échec : les propositions d’avant restent à choisir, avec la cause', async () => {
      await openWithProposals()
      rewriteSpan.mockRejectedValueOnce({ response: { status: 502, data: { error: { message: 'Saturé.' } } } })
      await useRewriteStore.getState().launch()
      const active = useRewriteStore.getState().active!
      expect(active.status).toBe('proposal')
      expect(active.proposals).toHaveLength(3)
      expect(active.error).toBeTruthy()
    })
  })

  it('réécrit une réponse par updateChoiceText', async () => {
    rewriteSpan.mockResolvedValueOnce({ variants: ['Je la rends'], call_id: null, cost_usd: 0, cost_eur: 0, model_id: 'm' })
    expect(
      useRewriteStore.getState().open({ ownerId: 'o', nodeId: 'n1', field: 'choice', choiceKey: 'c1', start: 0, end: 11 }),
    ).toBe(true)
    await useRewriteStore.getState().launch()
    expect(rewriteSpan.mock.calls[0][0]).toMatchObject({ field: 'choice', choice_id: 'c1', text: 'Je la garde.' })
    useRewriteStore.getState().acceptAll()
    const choices = useGraphStore.getState().nodes[0].data.choices as Array<{ text: string; targetNode: string }>
    expect(choices[0]).toMatchObject({ text: 'Je la rends.', targetNode: 'END' })
  })
})
