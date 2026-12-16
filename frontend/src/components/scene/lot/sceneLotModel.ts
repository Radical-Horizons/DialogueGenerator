/**
 * Tiroir Lot (story 20.12 lot B, board `Lot`) : libellés et calculs purs. Tous les libellés
 * visibles du lot (tiroir, barre d'état, Script, Fil, classeur) sont ici, en termes techniques
 * usuels ; les montants arrivent en euros du serveur, jamais convertis ici.
 */
import type {
  SceneLotJob,
  SceneLotPreviewResponse,
  SceneLotScope,
  SceneLotScopeCounts,
  SceneSlotPayload,
} from '../../../api/sceneLots'
import { formatEuros } from '../shell/contextDrawerStyles'
import { groupThousands, pad2, SCRIPT_OUTCOME_LABELS, type ScriptOutcome } from '../../../utils/scriptPath'

export const LOT_LABELS = {
  /** Entrées : Fil du Script, palette, aide des raccourcis. */
  entry: 'Générer en lot',
  shortcut: 'CTRL+MAJ+↵',
  drawerAria: 'Génération en lot',
  closeAria: 'Fermer le tiroir',
  escape: 'ÉCHAP',

  setupHeader: 'GÉNÉRATION EN LOT',
  setupTitle: (n: number) => `${n > 1 ? 'suites à écrire' : 'suite à écrire'} dans la scène`,
  setupSub: 'Une suite par réponse, quatre par réponse testée (une par issue).',

  scopeSection: 'PORTÉE',
  marksToggle: 'AFFICHER DANS LE SCRIPT',
  scopeAria: 'Portée du lot',
  scopes: {
    choice: 'Réponse sélectionnée',
    node: 'Réplique sélectionnée',
    level: 'Niveau 1',
    scene: 'Scène entière',
  } satisfies Record<SceneLotScope, string>,
  noChoiceAnchor: 'AUCUNE RÉPONSE SÉLECTIONNÉE',
  noNodeAnchor: 'AUCUNE RÉPLIQUE SÉLECTIONNÉE',
  levelSub: "RÉPLIQUES APRÈS L'OUVERTURE",
  sceneSub: 'TOUS LES NIVEAUX',

  filtersSection: 'FILTRES',
  skipEmpty: 'Exclure les réponses vides',
  skipEmptySub: 'Réponse sans texte : aucune suite générée.',
  skipUnreached: 'Exclure les répliques jamais atteintes',
  skipUnreachedSub: "Répliques sans chemin depuis l'ouverture.",
  depth: 'Profondeur maximale',
  depthAria: 'Niveau maximal du parent',
  depthOption: (d: number) => `Jusqu'au niveau ${d}`,
  depthSub: 'niveau du parent',

  estimateSection: 'ESTIMATION',
  suites: 'SUITES',
  tokens: 'TOKENS',
  cost: 'COÛT',
  model: 'MODÈLE',
  parentsSuffix: (n: number) => ` · ${n} ${n > 1 ? 'RÉPLIQUES PARENTES' : 'RÉPLIQUE PARENTE'}`,
  perSuite: (n: number, perSuite: number) => ` · ${groupThousands(n)} × ≈ ${groupThousands(perSuite)}`,
  previewLoading: 'CALCUL…',
  previewFailed: 'Estimation indisponible',
  note: 'Génération séquentielle côté serveur. Chaque réplique arrive',
  noteEnd: '. Le lot continue si l’app est fermée.',
  generate: (n: number) => `Générer ${n} ${n > 1 ? 'suites' : 'suite'}`,
  emptyScope: 'Aucune suite à générer pour cette portée et ces filtres.',

  runningHeader: 'LOT EN COURS',
  interruptedHeader: 'LOT INTERROMPU',
  doneHeader: 'LOT TERMINÉ',
  lotTitle: 'suites générées',
  runningLine: (current: string) => (current ? `En cours : ${current}.` : 'En attente du serveur.'),
  byHand: "Interrompu par l'auteur.",
  byRestart: 'Interrompu par un redémarrage du serveur.',
  byError: (message: string) => `Arrêté sur une erreur : ${message}`,
  resumeLine: (k: number) => ` Reprise : ${k} ${k > 1 ? 'suites restantes' : 'suite restante'}, rien de déjà généré n'est refacturé.`,
  doneLine: 'Toutes les suites du lot sont générées.',
  errorsLine: (k: number) => ` ${k} en erreur.`,
  parentsSection: (n: number) => `RÉPLIQUES PARENTES — ${n}`,
  parentsCount: 'GÉNÉRÉES / TOTAL',
  pending: 'À VALIDER',
  rest: 'RESTE',
  restValue: (k: number) => `${k} ${k > 1 ? 'SUITES' : 'SUITE'}`,
  of: ' SUR ',
  interrupt: 'Interrompre',
  resume: (k: number) => `Reprendre : ${k} ${k > 1 ? 'suites restantes' : 'suite restante'}`,
  abandon: 'Abandonner le lot',
  newLot: 'Nouveau lot',
  detail: 'Détail ›',
  threadTotal: (n: number) => `/ ${n} ${n > 1 ? 'SUITES' : 'SUITE'}`,
  unreached: 'JAMAIS ATTEINTE',
  level: (n: number) => `NIVEAU ${n}`,
  stateDone: 'Terminée',
  stateNow: 'En cours',
  stateCut: 'Interrompue',
  stateWait: 'En attente',

  /** Barre d'état et classeur. */
  idleStatus: (n: number) => `${groupThousands(n)} ${n > 1 ? 'SUITES À ÉCRIRE' : 'SUITE À ÉCRIRE'}`,
  statusRunning: (done: number, total: number) => `LOT · ${done} / ${total}`,
  statusInterrupted: (done: number, total: number) => `LOT INTERROMPU — ${done} / ${total}`,
  statusDone: (ok: number, total: number) => `LOT TERMINÉ — ${ok} / ${total}`,
  statusRest: (k: number) => `${k} ${k > 1 ? 'RESTANTES' : 'RESTANTE'}`,
  statusPending: (k: number) => `${k} À VALIDER`,
  statusInterrupt: 'INTERROMPRE',
  statusResume: 'REPRENDRE',
  binderRunning: (done: number, total: number) => `LOT · ${done} / ${total}`,
  binderInterrupted: (done: number, total: number) => `LOT INTERROMPU · ${done} / ${total}`,
  binderDone: (pending: number) => `LOT TERMINÉ · ${pending} À VALIDER`,
  progressAria: 'Avancement du lot',

  /** Marques du Script. */
  markInLot: 'DANS LE LOT',
  markNow: 'EN COURS',
  markPending: (k: number) => `${k} À VALIDER`,
  slotInLot: 'DANS LE LOT',
} as const

export type LotPhase = 'setup' | 'running' | 'interrupted' | 'done'

/** État affiché d'un lot ; abandonné ou absent = réglage. */
export function lotPhase(job: SceneLotJob | null): LotPhase {
  if (!job) return 'setup'
  switch (job.status) {
    case 'queued':
    case 'running':
      return 'running'
    case 'cancelled':
    case 'interrupted':
    case 'error':
      return 'interrupted'
    case 'completed':
      return 'done'
    default:
      return 'setup'
  }
}

/** Emplacements traités : `ok`, en erreur ou sautés. */
export function processedCount(job: SceneLotJob): number {
  return Object.keys(job.results).length
}

export function okCount(job: SceneLotJob): number {
  return Object.values(job.results).filter((result) => result.status === 'ok').length
}

export function errorCount(job: SceneLotJob): number {
  return Object.values(job.results).filter((result) => result.status === 'error').length
}

/** Restent à générer à la reprise : tout ce qui n'a pas de résultat `ok`. */
export function remainingCount(job: SceneLotJob): number {
  return Math.max(0, job.total - okCount(job))
}

/** Montant serveur en euros, deux décimales, virgule. */
export function formatLotEuros(value: number): string {
  return `${formatEuros(value)} €`
}

export function outcomeLabel(rank: number | null | undefined): string | null {
  return rank === null || rank === undefined ? null : SCRIPT_OUTCOME_LABELS[rank as ScriptOutcome] ?? null
}

/** « TITRE › RÉPONSE 02 · RÉUSSITE ». */
export function slotPath(slot: SceneSlotPayload, titleOf: (nodeId: string) => string): string {
  const outcome = outcomeLabel(slot.outcome_rank)
  return `${titleOf(slot.parent_node_id).toUpperCase()} › RÉPONSE ${pad2(slot.choice_index + 1)}${outcome ? ` · ${outcome}` : ''}`
}

/** Comptes d'une portée dans l'aperçu ; « / brut » seulement s'il diffère. */
export function scopeCounts(
  preview: SceneLotPreviewResponse | null,
  scope: SceneLotScope,
): SceneLotScopeCounts | null {
  return preview?.scopes.find((entry) => entry.scope === scope) ?? null
}

export interface LotParentRow {
  parentNodeId: string
  level: number | null
  total: number
  done: number
  state: 'done' | 'now' | 'cut' | 'wait'
}

/** Répliques parentes du lot, dans l'ordre des emplacements, avec leur avancement. */
export function lotParentRows(job: SceneLotJob, phase: LotPhase): LotParentRow[] {
  const rows: LotParentRow[] = []
  const byParent = new Map<string, LotParentRow>()
  for (const slot of job.slots) {
    let row = byParent.get(slot.parent_node_id)
    if (!row) {
      row = { parentNodeId: slot.parent_node_id, level: slot.level ?? null, total: 0, done: 0, state: 'wait' }
      byParent.set(slot.parent_node_id, row)
      rows.push(row)
    }
    row.total += 1
    if (job.results[slot.key]?.status === 'ok') row.done += 1
  }
  const currentParent = job.detail ? job.detail.split('|')[0] : ''
  for (const row of rows) {
    if (row.done === row.total) row.state = 'done'
    else if (phase === 'running' && row.parentNodeId === currentParent) row.state = 'now'
    else if (phase === 'interrupted' && row.done > 0) row.state = 'cut'
    else row.state = 'wait'
  }
  return rows
}

/** Tokens estimés pour la part déjà générée (même estimation que le total, au prorata). */
export function spentTokens(job: SceneLotJob): number {
  if (job.total <= 0) return 0
  return Math.round(((job.prompt_tokens + job.completion_tokens) * okCount(job)) / job.total)
}

/** Ancre des portées `choice` et `node`. */
export interface LotAnchor {
  parentNodeId: string
  choiceIndex: number | null
}

export interface LotSettings {
  scope: SceneLotScope
  skipEmpty: boolean
  skipUnreached: boolean
  depthOn: boolean
  depth: number
}

export const DEFAULT_LOT_SETTINGS: LotSettings = {
  scope: 'scene',
  skipEmpty: true,
  skipUnreached: true,
  depthOn: false,
  depth: 1,
}

/** La profondeur ne vaut que pour le niveau et la scène. */
export function depthApplies(scope: SceneLotScope): boolean {
  return scope === 'level' || scope === 'scene'
}

/** Une portée ancrée sans ancre ne s'aperçoit pas. */
export function scopeAvailable(scope: SceneLotScope, anchor: LotAnchor | null): boolean {
  if (scope === 'choice') return anchor !== null && anchor.choiceIndex !== null
  if (scope === 'node') return anchor !== null
  return true
}

/** Clé de la réponse d'un emplacement ; un job antérieur à `choice_key` retombe sur la clé d'index. */
export function lotSlotChoiceKey(slot: SceneLotJob['slots'][number]): string {
  return slot.choice_key || `__idx_${slot.choice_index}`
}

/** Emplacements d'un lot pas encore générés (clé `scriptSlotKey`). */
export function lotOpenSlotKeys(job: SceneLotJob | null): Set<string> {
  if (!job || lotPhase(job) === 'setup') return new Set()
  return new Set(job.slots.filter((slot) => job.results[slot.key]?.status !== 'ok').map((slot) => slot.key))
}
