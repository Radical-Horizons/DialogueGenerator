/**
 * Versions d'une réplique du dialogue ouvert (story 20.17) : celles du journal d'édition, les
 * anciennes régénérations (`regenerationHistory`, texte non conservé) et le texte réel de la
 * réplique, qui est toujours la version actuelle (dernière ligne, ajoutée s'il ne vaut aucune version).
 */
import { useMemo } from 'react'
import { useEditJournalEntry } from '../../../store/editJournalStore'
import { useGraphStore } from '../../../store/graphStore'
import { versionRows, type VersionRow } from '../../../utils/editJournalModel'

export const CURRENT_ROW_ID = 'current'

export interface NodeVersions {
  /** Résumées (au-delà des 20 dernières), sous « PLUS ANCIENNES · n ». */
  older: VersionRow[]
  /** De la plus ancienne à la version actuelle (dernière). */
  rows: VersionRow[]
  /** Rang de la version actuelle dans `rows`. */
  currentIndex: number
  /** Texte réel de la réplique. */
  line: string
  /** Versions connues (journal et anciennes), sans le texte réel quand il n'en est pas une. */
  recorded: number
}

interface NodeTexts {
  line: string
  history: unknown
}

const EMPTY_TEXTS: NodeTexts = { line: '', history: undefined }

export function useNodeVersions(nodeId: string | null): NodeVersions | null {
  const entry = useEditJournalEntry(nodeId)
  const node = useGraphStore((state) => (nodeId ? state.nodes.find((n) => n.id === nodeId) : undefined))
  const data = node?.data as { line?: unknown; regenerationHistory?: unknown } | undefined
  const texts: NodeTexts = data
    ? { line: typeof data.line === 'string' ? data.line : '', history: data.regenerationHistory }
    : EMPTY_TEXTS
  const { line, history } = texts
  return useMemo(() => {
    if (!nodeId || !node) return null
    const { summarized, rows } = versionRows(entry, history)
    const recorded = summarized.length + rows.length
    const last = rows[rows.length - 1]
    const all =
      last && !last.legacy && last.text === line
        ? rows
        : [
            ...rows,
            {
              id: CURRENT_ROW_ID,
              at: '',
              kind: 'retouchee' as const,
              text: line,
              version: null,
              legacy: false,
              summarized: false,
            },
          ]
    return { older: summarized, rows: all, currentIndex: all.length - 1, line, recorded }
  }, [nodeId, node, entry, history, line])
}

/** Nombre de versions connues de la réplique (pastille « VERSIONS · n »). */
export function useVersionCount(nodeId: string): number {
  const entry = useEditJournalEntry(nodeId)
  const history = useGraphStore(
    (state) => (state.nodes.find((n) => n.id === nodeId)?.data as { regenerationHistory?: unknown } | undefined)?.regenerationHistory,
  )
  return useMemo(() => {
    const { summarized, rows } = versionRows(entry, history)
    return summarized.length + rows.length
  }, [entry, history])
}
