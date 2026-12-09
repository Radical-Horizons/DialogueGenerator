/**
 * Fusion pure formulaire d'édition → données nœud pour le store (ADR-006).
 * Les champs de connexion (edges) ne doivent pas être écrasés par un form stale.
 * La réplique (`line`, story 18.5b) et le texte des réponses (`choices[].text`, story 18.6) ne
 * sont jamais écrits par le formulaire : ils s'écrivent dans la carte et le bloc de script (A14),
 * le panneau les montre en lecture. Tous les chemins de flush passent par ici, ce qui ferme d'un
 * coup les scénarios A, B et C de 18.3.
 */
import type { Edge } from 'reactflow'
import type { Choice, DialogueNodeData, EndNodeData, TestNodeData } from '../schemas/nodeEditorSchema'

/** La réplique du store, telle quelle : absente, elle le reste. */
function withStoreLine(
  merged: Record<string, unknown>,
  nodeData: Record<string, unknown>
): Record<string, unknown> {
  const { line: _formLine, ...rest } = merged
  void _formLine
  return 'line' in nodeData ? { ...rest, line: nodeData.line } : rest
}

/** Priorité au store non vide, sinon valeur form (évite écrasement post-génération). */
export function pickTestConnectionField(storeVal: unknown, formVal: unknown): string {
  if (typeof storeVal === 'string' && storeVal.trim() !== '') return storeVal
  if (typeof formVal === 'string') return formVal
  return ''
}

/**
 * Fusionne les données dialogue du store avec le form pour un push store.
 */
export function mergeDialogueNodeFormIntoStoreData(
  nodeData: Record<string, unknown>,
  formValues: DialogueNodeData
): Record<string, unknown> {
  const storeChoices = (nodeData.choices || []) as Choice[]
  const formChoices = formValues.choices || []
  const storeChoicesById = new Map(
    storeChoices
      .filter((choice): choice is Choice & { choiceId: string } => typeof choice.choiceId === 'string')
      .map((choice) => [choice.choiceId, choice] as const)
  )
  const mergedChoices: Choice[] = formChoices.map((fc, i) => {
    // choiceId en map ; si absent (form/store désalignés), repli index pour ne pas perdre targetNode.
    const storeChoice =
      typeof fc.choiceId === 'string' && fc.choiceId.trim() !== ''
        ? (storeChoicesById.get(fc.choiceId) ?? storeChoices[i])
        : storeChoices[i]
    const targetNode =
      storeChoice?.targetNode !== undefined && storeChoice.targetNode !== ''
        ? storeChoice.targetNode
        : fc.targetNode
    const resolvedTest =
      storeChoice?.test !== undefined && storeChoice.test !== null && storeChoice.test !== ''
        ? storeChoice.test
        : fc.test
    const { test: _formTest, ...fcWithoutTest } = fc
    void _formTest
    return {
      ...fcWithoutTest,
      // Texte du store, résolu comme `targetNode` ; une ligne pas encore dans le store reste vide.
      text: storeChoice?.text ?? '',
      choiceId: storeChoice?.choiceId ?? fc.choiceId,
      targetNode,
      ...(resolvedTest !== undefined && resolvedTest !== null && resolvedTest !== ''
        ? { test: resolvedTest }
        : {}),
      testCriticalFailureNode: storeChoice?.testCriticalFailureNode ?? fc.testCriticalFailureNode,
      testFailureNode: storeChoice?.testFailureNode ?? fc.testFailureNode,
      testSuccessNode: storeChoice?.testSuccessNode ?? fc.testSuccessNode,
      testCriticalSuccessNode: storeChoice?.testCriticalSuccessNode ?? fc.testCriticalSuccessNode,
    }
  })
  // Le formulaire peut avoir moins de lignes que le store (RHF désaligné) : ne pas tronquer les choix en queue.
  if (storeChoices.length > mergedChoices.length) {
    for (let j = mergedChoices.length; j < storeChoices.length; j++) {
      mergedChoices.push(storeChoices[j])
    }
  }
  const storeNext = (nodeData as { nextNode?: string }).nextNode
  const resolvedNext =
    storeNext !== undefined ? (storeNext ?? '') : (formValues.nextNode ?? '')

  return withStoreLine(
    { ...nodeData, ...formValues, choices: mergedChoices, nextNode: resolvedNext },
    nodeData
  )
}

/**
 * Pour un dialogue sans choix, aligne `nextNode` sur les arêtes courantes (SoT graphe).
 * Évite que le debounce RHF réécrive le document depuis un merge sans arêtes (perte du changement ConnectionTargetSelect).
 */
export function applyLinearNextNodeFromGraphEdges(
  dialogueNodeId: string,
  merged: Record<string, unknown>,
  edges: Edge[]
): Record<string, unknown> {
  const choices = (merged.choices as Choice[] | undefined) ?? []
  if (choices.length > 0) return merged
  let nextFromNextNodeType: string | undefined
  let nextFromSuivant: string | undefined
  for (const e of edges) {
    if (e.source !== dialogueNodeId) continue
    if (e.label === 'Suivant') {
      nextFromSuivant = e.target
    }
    if ((e.data as { edgeType?: string } | undefined)?.edgeType === 'nextNode') {
      nextFromNextNodeType = e.target
    }
  }
  const resolved = nextFromNextNodeType ?? nextFromSuivant
  if (!resolved) return merged
  return { ...merged, nextNode: resolved }
}

/**
 * Fusionne les données TestNode du store avec le form pour un push store.
 */
export function mergeTestNodeFormIntoStoreData(
  nodeData: Record<string, unknown>,
  formValues: TestNodeData
): Record<string, unknown> {
  return withStoreLine(
    {
      ...nodeData,
      ...formValues,
      criticalFailureNode: pickTestConnectionField(nodeData.criticalFailureNode, formValues.criticalFailureNode),
      failureNode: pickTestConnectionField(nodeData.failureNode, formValues.failureNode),
      successNode: pickTestConnectionField(nodeData.successNode, formValues.successNode),
      criticalSuccessNode: pickTestConnectionField(nodeData.criticalSuccessNode, formValues.criticalSuccessNode),
    },
    nodeData
  )
}

/**
 * Fusion pour nœud de fin (pas de champs de connexion spécifiques).
 */
export function mergeEndNodeFormIntoStoreData(
  nodeData: Record<string, unknown>,
  formValues: EndNodeData
): Record<string, unknown> {
  return { ...nodeData, ...formValues }
}

export type NodeEditorFormValues = DialogueNodeData | TestNodeData | EndNodeData

/**
 * Dispatche la fusion selon le type React Flow du nœud.
 */
export function mergeNodeFormIntoStoreData(
  nodeType: string,
  nodeData: Record<string, unknown>,
  formValues: NodeEditorFormValues
): Record<string, unknown> {
  if (nodeType === 'dialogueNode') {
    return mergeDialogueNodeFormIntoStoreData(nodeData, formValues as DialogueNodeData)
  }
  if (nodeType === 'testNode') {
    return mergeTestNodeFormIntoStoreData(nodeData, formValues as TestNodeData)
  }
  return mergeEndNodeFormIntoStoreData(nodeData, formValues as EndNodeData)
}

/** Empreinte stable des connexions pour détecter un changement store sans changement de sélection. */
export function connectionFingerprintFromNodeData(
  nodeType: string,
  nodeData: Record<string, unknown>
): string {
  if (nodeType === 'testNode') {
    const d = nodeData
    return JSON.stringify({
      cf: d.criticalFailureNode ?? '',
      f: d.failureNode ?? '',
      s: d.successNode ?? '',
      cs: d.criticalSuccessNode ?? '',
    })
  }
  if (nodeType === 'dialogueNode') {
    const choices = (nodeData.choices || []) as Choice[]
    const slice = choices.map((c) => ({
      t: c.targetNode ?? '',
      tcf: c.testCriticalFailureNode ?? '',
      tf: c.testFailureNode ?? '',
      ts: c.testSuccessNode ?? '',
      tcs: c.testCriticalSuccessNode ?? '',
      vc: c.visibilityConditions,
      fx: c.choiceEffects,
    }))
    const next = (nodeData as { nextNode?: string }).nextNode ?? ''
    const nv = (nodeData as { visibilityConditions?: unknown }).visibilityConditions
    return JSON.stringify({ next, choices: slice, nv })
  }
  return ''
}

/**
 * Empreinte des champs texte saisis dans le panneau. Même forme pour les données store et
 * les valeurs formulaire : les deux se comparent directement (vide et absent sont égaux).
 * Sans la réplique ni le texte des réponses : le panneau ne les écrit pas et les lit dans le
 * store (stories 18.5b, 18.6).
 */
export function textFingerprintFromNodeData(
  nodeType: string,
  values: Record<string, unknown>
): string {
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  if (nodeType === 'testNode') {
    return JSON.stringify({ test: text(values.test) })
  }
  if (nodeType === 'dialogueNode') {
    return JSON.stringify({
      title: text(values.title),
      speaker: text(values.speaker),
    })
  }
  return ''
}

/**
 * Applique les champs de connexion du store sur les valeurs form (dialogue).
 */
export function applyStoreConnectionFieldsToDialogueFormChoices(
  storeChoices: Choice[],
  formChoices: Choice[]
): Choice[] {
  const storeChoicesById = new Map(
    storeChoices
      .filter((choice): choice is Choice & { choiceId: string } => typeof choice.choiceId === 'string')
      .map((choice) => [choice.choiceId, choice] as const)
  )
  return formChoices.map((fc, i) => {
    const sc =
      typeof fc.choiceId === 'string' && fc.choiceId.trim() !== ''
        ? storeChoicesById.get(fc.choiceId)
        : storeChoices[i]
    if (!sc) return fc
    return {
      ...fc,
      choiceId: sc.choiceId ?? fc.choiceId,
      targetNode: sc.targetNode,
      testCriticalFailureNode: sc.testCriticalFailureNode ?? fc.testCriticalFailureNode,
      testFailureNode: sc.testFailureNode ?? fc.testFailureNode,
      testSuccessNode: sc.testSuccessNode ?? fc.testSuccessNode,
      testCriticalSuccessNode: sc.testCriticalSuccessNode ?? fc.testCriticalSuccessNode,
      visibilityConditions: fc.visibilityConditions ?? sc.visibilityConditions,
      choiceEffects: fc.choiceEffects ?? sc.choiceEffects,
    }
  })
}
