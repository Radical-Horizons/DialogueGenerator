/**
 * Mappe les erreurs de validation Unity (API) vers le champ du nœud qu'elles visent.
 */
import type { Node } from 'reactflow'
import type { SchemaValidationIssue } from '../types/graph'
import { readApiError } from '../types/errors'
import { buildUnityNodeIndexToIdMap, resolveGraphNodeIdFromUnityPath } from './unityNodeIndexMap'

export interface DocumentFieldError {
  nodeId: string
  /** Chemin relatif au nœud : speaker, line, choices.0.test, consequences.flag, … */
  field: string
  message: string
  code?: string
}

export interface ValidationReportRow {
  code?: string
  message: string
  path?: string | null
  node_id?: string | null
}

/** Code du serveur pour un test hors format : sa phrase entière ne tient pas sous le champ. */
const TEST_FORMAT_CODE = 'schema_pattern_test'
const TEST_FORMAT_MESSAGE = 'Format attendu : Attribut+Compétence:DD, sans espace.'

/** Résout l'id nœud depuis un chemin ``nodes.N…`` et la liste de nœuds Unity ou le graphe. */
export function resolveNodeIdFromUnityPath(
  path: string | undefined,
  unityNodes: Array<{ id?: string }>,
  graphNodes?: Node[],
  unityNodeIndexMap?: Map<number, string>,
): string | undefined {
  if (!path?.startsWith('nodes')) return undefined
  const indexMatch = /^nodes\.(\d+)/.exec(path)
  if (!indexMatch) return undefined
  const index = parseInt(indexMatch[1], 10)
  const unityNode = unityNodes[index]
  if (unityNode?.id && typeof unityNode.id === 'string') {
    return unityNode.id
  }
  if (graphNodes) {
    const indexMap = unityNodeIndexMap ?? buildUnityNodeIndexToIdMap(graphNodes)
    const fromMap = resolveGraphNodeIdFromUnityPath(path, indexMap)
    if (fromMap) return fromMap
  }
  return undefined
}

/**
 * Convertit un chemin JSON Unity en chemin de champ relatif au nœud.
 * Ex. nodes.0.choices.1.test → choices.1.test
 */
export function unityPathToFormField(path: string): string | null {
  const stripped = path.replace(/^nodes\.\d+\.?/, '')
  if (!stripped) return null
  if (/^(speaker|line|title|id|test|nextNode)$/.test(stripped)) {
    return stripped
  }
  if (/^consequences(\.|$)/.test(stripped)) {
    return stripped.startsWith('consequences.') ? stripped : 'consequences'
  }
  if (stripped === 'choices') {
    return 'choices'
  }
  if (/^choices\.\d+(\.|$)/.test(stripped)) {
    return stripped
  }
  return stripped
}

/** Indique si l'erreur vise un champ que l'auteur peut corriger. */
export function isEditableFormField(field: string): boolean {
  if (['speaker', 'line', 'title', 'test', 'nextNode', 'id'].includes(field)) {
    return true
  }
  if (/^consequences(\.|$)/.test(field)) return true
  if (field === 'choices') return true
  if (/^choices\.\d+\.(text|test|condition|targetNode|choiceId)$/.test(field)) {
    return true
  }
  return false
}

function rowToFieldError(
  row: ValidationReportRow,
  unityNodes: Array<{ id?: string }>,
  graphNodes?: Node[],
  unityNodeIndexMap?: Map<number, string>,
): DocumentFieldError | null {
  const path = row.path?.trim()
  const field = path ? unityPathToFormField(path) : null
  if (!field || !isEditableFormField(field)) return null
  const nodeId =
    row.node_id?.trim() ||
    resolveNodeIdFromUnityPath(path, unityNodes, graphNodes, unityNodeIndexMap) ||
    (unityNodes.length === 1 && typeof unityNodes[0]?.id === 'string'
      ? unityNodes[0].id
      : undefined)
  if (!nodeId) return null
  return {
    nodeId,
    field,
    message: row.code === TEST_FORMAT_CODE ? TEST_FORMAT_MESSAGE : row.message,
    code: row.code,
  }
}

/** Fusionne les lignes en erreurs par (nodeId, field) — garde le premier message. */
export function dedupeFieldErrors(errors: DocumentFieldError[]): DocumentFieldError[] {
  const seen = new Map<string, DocumentFieldError>()
  for (const err of errors) {
    const key = `${err.nodeId}::${err.field}`
    if (!seen.has(key)) {
      seen.set(key, err)
    }
  }
  return [...seen.values()]
}

function rowsFromApiError(error: unknown): ValidationReportRow[] {
  const report = (error as { response?: { data?: { validationReport?: unknown } } } | null)?.response?.data?.validationReport
  if (Array.isArray(report)) {
    return report.filter(
      (r): r is ValidationReportRow =>
        typeof r === 'object' && r !== null && typeof (r as ValidationReportRow).message === 'string',
    )
  }
  const { details } = readApiError(error)
  if (!details) return []

  const structured = details.structured_errors
  if (Array.isArray(structured) && structured.length > 0) {
    return structured.map((s) => {
      const item = s as SchemaValidationIssue
      return {
        code: item.code,
        message: item.message,
        path: item.path,
        node_id: item.node_id,
      }
    })
  }

  const validationErrors = details.validation_errors
  if (Array.isArray(validationErrors)) {
    return validationErrors
      .filter((m): m is string => typeof m === 'string' && m.length > 0)
      .map((message) => ({ message }))
  }
  return []
}

export interface ExtractedValidationIssues {
  fieldErrors: DocumentFieldError[]
  /** Erreurs sans champ éditable mappable (affichage global autorisé). */
  unmappedMessages: string[]
}

/** Extrait les erreurs de champ et les messages non mappables d'une erreur API axios. */
export function extractValidationIssuesFromApiError(
  error: unknown,
  unityNodes: Array<{ id?: string }>,
  graphNodes?: Node[],
): ExtractedValidationIssues {
  const rows = rowsFromApiError(error)
  const unityNodeIndexMap = graphNodes ? buildUnityNodeIndexToIdMap(graphNodes) : undefined
  const mapped: DocumentFieldError[] = []
  const unmappedMessages: string[] = []
  const seenUnmapped = new Set<string>()
  for (const row of rows) {
    const fieldError = rowToFieldError(row, unityNodes, graphNodes, unityNodeIndexMap)
    if (fieldError) {
      mapped.push(fieldError)
      continue
    }
    if (!seenUnmapped.has(row.message)) {
      seenUnmapped.add(row.message)
      unmappedMessages.push(row.message)
    }
  }
  const fieldErrors = dedupeFieldErrors(mapped)

  return { fieldErrors, unmappedMessages }
}

/** Diagnostics FR94 du rapport : conseils non bloquants, pas des erreurs de saisie. */
const NON_BLOCKING_REPORT_CODES = new Set(['social_system_confusion', 'reputation_palier_runtime_only'])

/** Rapport d'un enregistrement en brouillon, réduit à ce que l'export refuserait. */
export function blockingDraftReport(response: {
  validationReport?: Array<{ code?: string; message?: string; path?: string }>
}) {
  return {
    ...response,
    validationReport: (response.validationReport ?? []).filter(
      (row) => !NON_BLOCKING_REPORT_CODES.has(row.code ?? ''),
    ),
  }
}
