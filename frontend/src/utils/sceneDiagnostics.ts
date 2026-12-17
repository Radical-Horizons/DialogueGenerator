/**
 * Diagnostics continus d'une scène (story 20.14, board `Problemes`) : calculés dans le front sur
 * `document.nodes`, sans appel réseau. Une seule source pour le popover « Santé de la scène », la
 * barre d'état et les marques du Script et de la carte (`sceneDiagnosticsStore`).
 *
 * ERREURS : réponse vide mais reliée, réponse / issue / suite reliée à une réplique introuvable,
 * réplique vide. AVERTISSEMENTS : réponse vide non reliée, réplique jamais atteinte. Suites et
 * issues à écrire restent des compteurs (`scriptCounters`), jamais des problèmes.
 */
import { TEST_RESULT_EDGE_CONFIG } from './graphEdgeBuilders'
import { choiceHasNonemptyTest, isOpenTarget } from './graphChoiceLabels'
import { choiceKeyOf } from './stableChoiceId'
import {
  pad2,
  readNodes,
  SCRIPT_OUTCOME_LABELS,
  scriptNodeTitle,
  shortestScriptPaths,
  type ScriptChoice,
  type ScriptNode,
  type ScriptStep,
} from './scriptPath'

/** Champ qui porte un lien : ce que « Délier » vide. */
export type DiagnosticLinkField =
  | 'targetNode'
  | 'testCriticalFailureNode'
  | 'testFailureNode'
  | 'testSuccessNode'
  | 'testCriticalSuccessNode'
  | 'nextNode'

export type SceneDiagnosticKind = 'empty-linked-choice' | 'missing-target' | 'empty-line' | 'empty-choice' | 'unreached'

export type SceneDiagnosticSeverity = 'error' | 'warning'

export interface SceneDiagnostic {
  /** Clé stable : sorte, nœud, réponse, champ. */
  id: string
  kind: SceneDiagnosticKind
  severity: SceneDiagnosticSeverity
  nodeId: string
  /** `choiceKeyOf` de la réponse ; `null` pour la réplique elle-même. */
  choiceKey: string | null
  choiceIndex: number | null
  /** Liens que « Délier » vide ; vide quand rien n'est à délier. */
  unlinkFields: DiagnosticLinkField[]
  /** Titre du popover (« Réplique vide »). */
  label: string
  /** État mono de la marque (« VIDE MAIS RELIÉE »). */
  meta: string
  /** Sous-ligne mono de la marque (« → MÈNE À « Réussite » »). */
  sub: string
  /** Réplique concernée, par son titre. */
  where: string
  /** Chemin court depuis l'ouverture (« 03 › É. CRIT › RÉP. 04 ») ; `null` si jamais atteinte. */
  path: string | null
  /** Plus court chemin jusqu'à la réplique ; `null` si jamais atteinte. */
  steps: ScriptStep[] | null
}

export interface SceneDiagnostics {
  errors: SceneDiagnostic[]
  /** Réponses vides non reliées, dans l'ordre du document. */
  emptyChoices: SceneDiagnostic[]
  /** Répliques sans chemin depuis l'ouverture, dans l'ordre du document. */
  unreached: SceneDiagnostic[]
}

export const EMPTY_SCENE_DIAGNOSTICS: SceneDiagnostics = { errors: [], emptyChoices: [], unreached: [] }

export const DIAGNOSTIC_LABELS = {
  emptyLinked: 'Réponse vide reliée à une suite',
  emptyLinkedMeta: 'VIDE MAIS RELIÉE',
  missingChoice: 'Réponse reliée à une réplique introuvable',
  missingNext: 'Suite reliée à une réplique introuvable',
  missingMeta: 'SUITE INTROUVABLE',
  emptyLine: 'Réplique vide',
  emptyLineMeta: 'RÉPLIQUE VIDE',
  emptyChoices: 'Réponses vides',
  emptyChoiceMeta: '▲ RÉPONSE VIDE',
  unreached: 'Répliques jamais atteintes',
  unreachedMeta: 'JAMAIS ATTEINTE',
  unreachedWhere: 'Aucun chemin depuis l’ouverture',
  opening: 'OUVERTURE',
} as const

const OUTCOME_FIELDS = TEST_RESULT_EDGE_CONFIG.map(({ field }) => field)

const hasText = (value: unknown): boolean => typeof value === 'string' && value.trim() !== ''

/** Un id trop long se coupe au milieu, comme le board (« NODE_node-d281…_CHOICE_4 »). */
export function shortNodeId(id: string): string {
  return id.length > 26 ? `${id.slice(0, 15)}…${id.slice(-9)}` : id
}

function crumbsOf(steps: readonly ScriptStep[]): string[] {
  const crumbs: string[] = []
  for (const step of steps) {
    crumbs.push(pad2(step.choiceIndex + 1))
    if (step.outcome !== undefined) crumbs.push(SCRIPT_OUTCOME_LABELS[step.outcome])
  }
  return crumbs
}

function nodePath(steps: readonly ScriptStep[] | undefined): string | null {
  if (!steps) return null
  const crumbs = crumbsOf(steps)
  return crumbs.length > 0 ? crumbs.join(' › ') : DIAGNOSTIC_LABELS.opening
}

function choicePath(steps: readonly ScriptStep[] | undefined, choiceIndex: number): string | null {
  if (!steps) return null
  return [...crumbsOf(steps), `RÉP. ${pad2(choiceIndex + 1)}`].join(' › ')
}

/** Chemin court d'une réplique (`choiceIndex` nul) ou d'une de ses réponses, comme les diagnostics. */
export function scriptPlacePath(steps: readonly ScriptStep[] | undefined, choiceIndex: number | null): string | null {
  return choiceIndex === null ? nodePath(steps) : choicePath(steps, choiceIndex)
}

function choicesOf(node: ScriptNode): ScriptChoice[] {
  return Array.isArray(node.choices) ? node.choices.filter((c) => c && typeof c === 'object') : []
}

/** Champs de lien d'une réponse : ses 4 issues si elle porte un test, sinon sa cible. */
function linkFieldsOf(choice: ScriptChoice): DiagnosticLinkField[] {
  if (choiceHasNonemptyTest(choice) && isOpenTarget(choice.targetNode)) return [...OUTCOME_FIELDS]
  return ['targetNode']
}

export function computeSceneDiagnostics(rawNodes: unknown): SceneDiagnostics {
  const nodes = readNodes(rawNodes)
  if (nodes.length === 0) return EMPTY_SCENE_DIAGNOSTICS
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const paths = shortestScriptPaths(nodes)
  const errors: SceneDiagnostic[] = []
  const emptyChoices: SceneDiagnostic[] = []
  const unreached: SceneDiagnostic[] = []

  for (const node of nodes) {
    const steps = paths.get(node.id)
    const where = scriptNodeTitle(node)
    const base = { nodeId: node.id, where, steps: steps ?? null }

    if (!hasText(node.line)) {
      errors.push({
        ...base,
        id: `empty-line|${node.id}`,
        kind: 'empty-line',
        severity: 'error',
        choiceKey: null,
        choiceIndex: null,
        unlinkFields: [],
        label: DIAGNOSTIC_LABELS.emptyLine,
        meta: DIAGNOSTIC_LABELS.emptyLineMeta,
        sub: '',
        path: nodePath(steps),
      })
    }

    const choices = choicesOf(node)
    if (choices.length === 0 && typeof node.nextNode === 'string' && !isOpenTarget(node.nextNode) && !byId.has(node.nextNode)) {
      errors.push({
        ...base,
        id: `missing-target|${node.id}|-|nextNode`,
        kind: 'missing-target',
        severity: 'error',
        choiceKey: null,
        choiceIndex: null,
        unlinkFields: ['nextNode'],
        label: DIAGNOSTIC_LABELS.missingNext,
        meta: DIAGNOSTIC_LABELS.missingMeta,
        sub: `→ ${shortNodeId(node.nextNode)} · ABSENTE DE LA SCÈNE`,
        path: nodePath(steps),
      })
    }

    choices.forEach((choice, choiceIndex) => {
      const choiceKey = choiceKeyOf(choice, choiceIndex)
      const fields = linkFieldsOf(choice)
      const linked: DiagnosticLinkField[] = []
      let missing = false
      const choiceBase = { ...base, choiceKey, choiceIndex, path: choicePath(steps, choiceIndex) }
      for (const field of fields) {
        const target = choice[field]
        if (typeof target !== 'string' || isOpenTarget(target)) continue
        if (byId.has(target)) {
          linked.push(field)
          continue
        }
        missing = true
        const outcome = TEST_RESULT_EDGE_CONFIG.find((entry) => entry.field === field)
        errors.push({
          ...choiceBase,
          id: `missing-target|${node.id}|${choiceKey}|${field}`,
          kind: 'missing-target',
          severity: 'error',
          unlinkFields: [field],
          label: DIAGNOSTIC_LABELS.missingChoice,
          meta: DIAGNOSTIC_LABELS.missingMeta,
          sub: `→ ${outcome ? `${outcome.shortLabel} · ` : ''}${shortNodeId(target)} · ABSENTE DE LA SCÈNE`,
        })
      }
      if (hasText(choice.text)) return
      if (linked.length > 0) {
        const first = byId.get(choice[linked[0]] as string) as ScriptNode
        errors.push({
          ...choiceBase,
          id: `empty-linked-choice|${node.id}|${choiceKey}`,
          kind: 'empty-linked-choice',
          severity: 'error',
          unlinkFields: linked,
          label: DIAGNOSTIC_LABELS.emptyLinked,
          meta: DIAGNOSTIC_LABELS.emptyLinkedMeta,
          sub: `→ MÈNE À « ${scriptNodeTitle(first)} »`,
        })
        return
      }
      // Reliée vers une réplique absente : l'erreur suffit, jamais en plus « réponse vide ».
      if (missing) return
      emptyChoices.push({
        ...choiceBase,
        id: `empty-choice|${node.id}|${choiceKey}`,
        kind: 'empty-choice',
        severity: 'warning',
        unlinkFields: [],
        label: DIAGNOSTIC_LABELS.emptyChoices,
        meta: DIAGNOSTIC_LABELS.emptyChoiceMeta,
        sub: '',
      })
    })

    if (!steps) {
      unreached.push({
        ...base,
        id: `unreached|${node.id}`,
        kind: 'unreached',
        severity: 'warning',
        choiceKey: null,
        choiceIndex: null,
        unlinkFields: [],
        label: DIAGNOSTIC_LABELS.unreached,
        meta: DIAGNOSTIC_LABELS.unreachedMeta,
        sub: '',
        path: null,
      })
    }
  }

  return { errors, emptyChoices, unreached }
}

export function warningCount(diagnostics: SceneDiagnostics): number {
  return diagnostics.emptyChoices.length + diagnostics.unreached.length
}

export type SceneHealthTone = 'error' | 'pending' | 'ok'

const plural = (n: number, word: string) => `${n.toLocaleString('fr-FR')} ${word}${n > 1 ? 'S' : ''}`

/** Libellé de la barre d'état : « n ERREURS », sinon « n AVERTISSEMENTS », sinon « AUCUN PROBLÈME ». */
export function sceneHealthStatus(diagnostics: SceneDiagnostics): { tone: SceneHealthTone; label: string } {
  if (diagnostics.errors.length > 0) return { tone: 'error', label: plural(diagnostics.errors.length, 'ERREUR') }
  const warnings = warningCount(diagnostics)
  if (warnings > 0) return { tone: 'pending', label: plural(warnings, 'AVERTISSEMENT') }
  return { tone: 'ok', label: 'AUCUN PROBLÈME' }
}
