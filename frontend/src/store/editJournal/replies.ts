/**
 * Options et provenance des répliques générées : `writeSlotStore` les tient, le journal d'édition en
 * garde la copie et les lui rend à l'ouverture. `writeSlotStore.ts` se donne ici à son chargement
 * (`installEditJournalReplies`) : il importe déjà le journal.
 */
import type { StoreApi } from 'zustand'
import type { JournalVariants } from '../../types/editJournal'
import { uniteVariants } from '../../utils/editJournalModel'
import { useGraphStore } from '../graphStore'
import { useGraphViewStore } from '../graphViewStore'
import { keepDisplacedOptions } from '../receivedTexts'
import { openDialogueId } from '../utils/dialogueOrigin'
import { generatedKey, type ReplyOptions } from '../writeSlot/model'
import type { WriteSlotState } from '../writeSlot/state'
import { currentLine, keepLineEditText } from './lineFields'
import type { JournalStore } from './state'

/** Options relues face au texte de leur réplique (`writeSlot/optionHistory.ts`). */
interface ReplyHistory {
  followReopened: () => void
  followReceived: (nodeIds: readonly string[]) => void
}

let replyStore: StoreApi<WriteSlotState> | null = null
let replyHistory: ReplyHistory | null = null
/** Les options viennent du journal : ne pas les y recopier. */
let hydrating = false

export const variantsOf = (reply: ReplyOptions | null): JournalVariants | undefined =>
  reply && reply.options.length > 0 ? { source: reply.source, options: reply.options, shown: reply.shown } : undefined

/** Copie au journal les répliques de `keys` (`dialogue|nœud`) qui sont de ce dialogue. */
function copyReplies(
  journal: JournalStore,
  dialogueId: string,
  { replies, generated }: Pick<WriteSlotState, 'replies' | 'generated'>,
  keys: Iterable<string>,
): void {
  const prefix = generatedKey(dialogueId, '')
  for (const key of keys) {
    if (!key.startsWith(prefix)) continue
    journal
      .getState()
      .setReplyState(dialogueId, key.slice(prefix.length), replies[key] ?? null, generated[key] ?? null)
  }
}

/** Options et provenance du journal réunies à celles de la séance ; rend les répliques dont l'option affichée en vient. */
function readReplies({ getState }: JournalStore, dialogueId: string): string[] {
  const graph = useGraphStore.getState()
  if (!replyStore || openDialogueId(graph) !== dialogueId) return []
  const present = new Set(graph.nodes.map((node) => node.id))
  const current = replyStore.getState()
  const replies = { ...current.replies }
  const generated = { ...current.generated }
  const received: string[] = []
  for (const [nodeId, { variants, provenance }] of Object.entries(getState().entries)) {
    if (!present.has(nodeId)) continue
    const key = generatedKey(dialogueId, nodeId)
    const session = variantsOf(replies[key] ?? null)
    if (variants) {
      const { variants: united, displaced, isShownTheirs } = session
        ? uniteVariants(session, variants)
        : { variants, displaced: [], isShownTheirs: true }
      replies[key] = { dialogueId, nodeId, folded: replies[key]?.folded ?? false, ...united }
      keepDisplacedOptions(dialogueId, displaced.map((option) => ({ nodeId, speaker: united.source.speaker, option })))
      if (isShownTheirs) received.push(nodeId)
    }
    if (provenance) {
      const held = generated[key]
      generated[key] = held ? { ...held, costUsd: held.costUsd ?? provenance.costUsd } : provenance
    }
  }
  hydrating = true
  try {
    replyStore.setState({ replies, generated })
  } finally {
    hydrating = false
  }
  return received
}

/** Journal lu : ses options rejoignent la séance, qui rend au journal ce qu'il n'a pas. */
export function hydrateReplies(journal: JournalStore, dialogueId: string): void {
  readReplies(journal, dialogueId)
  if (!replyStore) return
  // En lecture seule, la scène se montre comme elle est : rien n'y sera écrasé.
  if (journal.getState().canWrite) replyHistory?.followReopened()
  // Ce que la session tient pour ce dialogue (variante arrivée dialogue fermé) entre au journal.
  const session = replyStore.getState()
  copyReplies(journal, dialogueId, session, new Set([...Object.keys(session.replies), ...Object.keys(session.generated)]))
}

/** Journal réuni à celui du serveur (409) : la prochaine option d'ici effacerait sinon celles de l'autre appareil. */
export function receiveReplies(journal: JournalStore, dialogueId: string): void {
  replyHistory?.followReceived(readReplies(journal, dialogueId))
}

/** Texte écrit par l'auteur dans l'option affichée : elle le porte, une réouverture la reconnaît. */
export function retouchShownOption(dialogueId: string, nodeId: string, line: string): void {
  const state = replyStore?.getState()
  const key = generatedKey(dialogueId, nodeId)
  const reply = state?.replies[key]
  if (!replyStore || !state || !reply) return
  const options = reply.options.map((option, rank) =>
    rank === reply.shown ? { ...option, line, elsewhere: undefined } : option,
  )
  replyStore.setState({ replies: { ...state.replies, [key]: { ...reply, options } } })
  keepLineEditText(nodeId, line)
}

/** `history` : les options relues suivent le texte de leur réplique. */
export function installEditJournalReplies(
  journal: JournalStore,
  store: StoreApi<WriteSlotState>,
  history: ReplyHistory,
): void {
  replyStore = store
  replyHistory = history

  store.subscribe((state, previous) => {
    if (hydrating) return
    if (state.replies === previous.replies && state.generated === previous.generated) return
    const { dialogueId } = journal.getState()
    if (!dialogueId) return
    const keys = new Set([
      ...Object.keys(state.replies),
      ...Object.keys(previous.replies),
      ...Object.keys(state.generated),
      ...Object.keys(previous.generated),
    ])
    const changed = [...keys].filter(
      (key) => state.replies[key] !== previous.replies[key] || state.generated[key] !== previous.generated[key],
    )
    copyReplies(journal, dialogueId, state, changed)
  })

  // Document enregistré champ encore ouvert, ou texte rendu par CTRL+Z : le journal suit, sinon la page
  // rechargée prendrait ce texte pour celui d'un autre appareil. Pas avant la lecture du journal, qui
  // remet d'abord chaque option en face de son texte.
  useGraphViewStore.subscribe(({ documentSaved }, previous) => {
    const { dialogueId, status } = journal.getState()
    if (documentSaved === previous.documentSaved || !dialogueId || status !== 'ready') return
    if (openDialogueId(useGraphStore.getState()) !== dialogueId) return
    for (const { dialogueId: owner, nodeId, options, shown } of Object.values(store.getState().replies)) {
      const line = owner === dialogueId ? currentLine(nodeId) : null
      if (line !== null && line !== options[shown].line) retouchShownOption(dialogueId, nodeId, line)
    }
  })
}
