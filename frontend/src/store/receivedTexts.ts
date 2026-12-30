/**
 * Textes reçus sans place (story 20.29) : une suite ou une option payée dont la réponse a disparu, a
 * été reliée ailleurs, ou dont la réplique a déjà quatre options. Rien n'est posé dans la scène ; le
 * texte reste lisible et copiable jusqu'à ce que l'auteur l'écarte, rechargement compris.
 *
 * Gardés sur ce poste (`localStorage`), jamais dans le document, son journal d'édition ni l'export.
 */
import { create } from 'zustand'
import type { DisplacedOption } from '../utils/editJournalModel'

export const RECEIVED_TEXTS_STORAGE_KEY = 'dialogueGenerator.receivedTexts.v1'

/** `target` : réponse supprimée ou reliée ailleurs ; `gone` : réplique retirée ; `full` : quatre options ; `closed` : options closes ; `request` : pose impossible. */
export type UnplacedReason = 'target' | 'gone' | 'full' | 'closed' | 'request'

export interface ReceivedText {
  /** Un appel = un texte : le même résultat relu ne s'ajoute pas deux fois. */
  id: string
  dialogueId: string
  reason: UnplacedReason
  speaker: string
  title: string
  line: string
  choices: string[]
  /** `null` : coût inconnu (sélection multiple, dont le coût ne se dit pas par réplique). */
  costUsd: number | null
  receivedAt: string
}

interface ReceivedTextsState {
  texts: ReceivedText[]
  keep: (text: Omit<ReceivedText, 'receivedAt'>) => void
  dismiss: (id: string) => void
  /** Relit le poste (chargement, autre onglet). */
  reload: () => void
}

function isReceivedText(value: unknown): value is ReceivedText {
  const text = value as Partial<ReceivedText> | null
  return (
    typeof text === 'object' &&
    text !== null &&
    typeof text.id === 'string' &&
    typeof text.dialogueId === 'string' &&
    typeof text.line === 'string' &&
    Array.isArray(text.choices)
  )
}

function readStored(): ReceivedText[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECEIVED_TEXTS_STORAGE_KEY) ?? '[]') as unknown
    return Array.isArray(parsed) ? parsed.filter(isReceivedText) : []
  } catch {
    return []
  }
}

/** Textes que le poste a refusé de garder (stockage plein ou bloqué) : tenus en mémoire. */
let unsaved: ReceivedText[] = []

/** Textes du poste (un autre onglet a pu en garder ou en écarter) et ceux que lui a refusés. */
function readAll(): ReceivedText[] {
  const stored = readStored()
  return [...stored, ...unsaved.filter((text) => !stored.some((existing) => existing.id === text.id))]
}

function writeStored(texts: ReceivedText[]): void {
  try {
    if (texts.length === 0) localStorage.removeItem(RECEIVED_TEXTS_STORAGE_KEY)
    else localStorage.setItem(RECEIVED_TEXTS_STORAGE_KEY, JSON.stringify(texts))
    unsaved = []
  } catch (error) {
    const stored = readStored()
    unsaved = texts.filter((text) => !stored.some((existing) => existing.id === text.id))
    console.warn('Texte sans place non gardé sur ce poste :', error)
  }
}

export const useReceivedTextsStore = create<ReceivedTextsState>((set) => ({
  texts: readStored(),
  keep: (text) => {
    const known = readAll()
    if (known.some((existing) => existing.id === text.id)) return
    const texts = [...known, { ...text, receivedAt: new Date().toISOString() }]
    writeStored(texts)
    set({ texts })
  },
  dismiss: (id) => {
    const texts = readAll().filter((text) => text.id !== id)
    writeStored(texts)
    set({ texts })
  },
  reload: () => set({ texts: readAll() }),
}))

/** Options qui n'ont plus de place dans leur réplique : elle en a quatre, ou n'en propose plus. */
export function keepDisplacedOptions(
  dialogueId: string,
  displaced: readonly DisplacedOption[],
  reason: UnplacedReason = 'full',
): void {
  for (const { nodeId, speaker, option } of displaced) {
    useReceivedTextsStore.getState().keep({
      id: option.callId ?? `${dialogueId}|${nodeId}|${option.line}`,
      dialogueId,
      reason,
      speaker,
      title: option.title,
      line: option.line,
      choices: option.choices.map((choice) => (typeof choice.text === 'string' ? choice.text : '')),
      costUsd: option.costUsd,
    })
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key === RECEIVED_TEXTS_STORAGE_KEY || event.key === null) useReceivedTextsStore.getState().reload()
  })
}

/** Texte à copier : la réplique, puis une réponse par ligne. */
export function receivedTextToCopy(text: Pick<ReceivedText, 'line' | 'choices'>): string {
  const choices = text.choices.filter((choice) => choice.trim())
  return [text.line, ...choices.map((choice) => `- ${choice}`)].filter((part) => part.trim()).join('\n')
}
