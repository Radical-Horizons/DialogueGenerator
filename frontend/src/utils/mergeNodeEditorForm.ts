/**
 * Fusion pure formulaire d'édition → données nœud pour le store (ADR-006).
 * Les champs de connexion (edges) ne doivent pas être écrasés par un form stale.
 * La réplique (`line`, story 18.5b), le texte des réponses (`choices[].text`, story 18.6), le
 * locuteur et le titre (`speaker`, `title`, story 18.7) ne sont jamais écrits par le formulaire :
 * ils s'écrivent dans la carte et le bloc de script (A14), le panneau les montre en lecture. Tous
 * les chemins de flush passent par ici, ce qui ferme d'un coup les scénarios A, B et C de 18.3. La
 * liste des réponses elle-même est celle du store (lot B) : le panneau n'en ajoute ni n'en retire.
 */
import type { Edge } from 'reactflow'
import type { Choice, DialogueNodeData, EndNodeData, TestNodeData } from '../schemas/nodeEditorSchema'

/** Textes du nœud écrits dans la scène, jamais par le formulaire. */
const SCENE_TEXT_FIELDS = ['line', 'speaker', 'title'] as const

/** Les textes du store, tels quels : absents, ils le restent. */
function withStoreTexts(
  merged: Record<string, unknown>,
  nodeData: Record<string, unknown>
): Record<string, unknown> {
  const result = { ...merged }
  for (const field of SCENE_TEXT_FIELDS) {
    if (field in nodeData) result[field] = nodeData[field]
    else delete result[field]
  }
  return result
}

/** Priorité au store non vide, sinon valeur form (évite écrasement post-génération). */
export function pickTestConnectionField(storeVal: unknown, formVal: unknown): string {
  if (typeof storeVal === 'string' && storeVal.trim() !== '') return storeVal
  if (typeof formVal === 'string') return formVal
  return ''
}

/**
 * Ligne du formulaire qui porte la mécanique d'une réponse du store : même `choiceId`, sinon la
 * ligne de même index quand un côté au moins n'a pas d'id (repli de toujours, pour ne pas perdre
 * une cible). Deux ids différents désignent deux réponses : une ligne retirée dans la scène ne
 * prête jamais sa mécanique à sa voisine (18.6, lot B).
 */
function formChoiceFor(storeChoice: Choice, index: number, formChoices: Choice[]): Choice | undefined {
  const id = choiceIdOf(storeChoice)
  if (id !== null) {
    const byId = formChoices.find((fc) => choiceIdOf(fc) === id)
    if (byId) return byId
  }
  const sameIndex = formChoices[index]
  if (!sameIndex) return undefined
  const formId = choiceIdOf(sameIndex)
  return id !== null && formId !== null && formId !== id ? undefined : sameIndex
}

function choiceIdOf(choice: Choice): string | null {
  return typeof choice.choiceId === 'string' && choice.choiceId.trim() !== '' ? choice.choiceId : null
}

/**
 * Fusionne les données dialogue du store avec le form pour un push store. La liste des réponses
 * est celle du store (18.6, lot B : elles s'ajoutent et se suppriment dans la scène) : une ligne
 * du formulaire absente du store est abandonnée, la mécanique de chaque réponse est reprise de sa
 * ligne (`formChoiceFor`), texte et connexions restent ceux du store.
 */
export function mergeDialogueNodeFormIntoStoreData(
  nodeData: Record<string, unknown>,
  formValues: DialogueNodeData
): Record<string, unknown> {
  const storeChoices = (nodeData.choices || []) as Choice[]
  const formChoices = formValues.choices || []
  const mergedChoices: Choice[] = storeChoices.map((storeChoice, i) => {
    const fc = formChoiceFor(storeChoice, i, formChoices)
    if (!fc) return storeChoice
    const targetNode =
      storeChoice.targetNode !== undefined && storeChoice.targetNode !== ''
        ? storeChoice.targetNode
        : fc.targetNode
    const resolvedTest =
      storeChoice.test !== undefined && storeChoice.test !== null && storeChoice.test !== ''
        ? storeChoice.test
        : fc.test
    // La fin voulue ne s'écrit que dans la scène (story 20.8 lot B) : celle du store.
    const { test: _formTest, intendedEnd: _formEnd, ...fcWithoutTest } = fc
    void _formTest
    void _formEnd
    return {
      ...fcWithoutTest,
      ...(storeChoice.intendedEnd === true ? { intendedEnd: true } : {}),
      text: storeChoice.text ?? '',
      choiceId: storeChoice.choiceId ?? fc.choiceId,
      targetNode,
      ...(resolvedTest !== undefined && resolvedTest !== null && resolvedTest !== ''
        ? { test: resolvedTest }
        : {}),
      testCriticalFailureNode: storeChoice.testCriticalFailureNode ?? fc.testCriticalFailureNode,
      testFailureNode: storeChoice.testFailureNode ?? fc.testFailureNode,
      testSuccessNode: storeChoice.testSuccessNode ?? fc.testSuccessNode,
      testCriticalSuccessNode: storeChoice.testCriticalSuccessNode ?? fc.testCriticalSuccessNode,
    }
  })
  const storeNext = (nodeData as { nextNode?: string }).nextNode
  const resolvedNext =
    storeNext !== undefined ? (storeNext ?? '') : (formValues.nextNode ?? '')

  return withStoreTexts(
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
  return withStoreTexts(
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
 * Rien pour une réplique : le panneau n'écrit aucun de ses textes et les lit dans le store
 * (stories 18.5b, 18.6, 18.7).
 */
export function textFingerprintFromNodeData(
  nodeType: string,
  values: Record<string, unknown>
): string {
  const text = (v: unknown) => (typeof v === 'string' ? v : '')
  if (nodeType === 'testNode') {
    return JSON.stringify({ test: text(values.test) })
  }
  return ''
}

/**
 * Lignes du formulaire alignées sur les réponses du store (dialogue) : une réponse ajoutée ou
 * retirée dans la scène y apparaît ou en disparaît ; chaque ligne garde sa mécanique saisie et
 * reprend les champs de connexion du store.
 */
export function applyStoreConnectionFieldsToDialogueFormChoices(
  storeChoices: Choice[],
  formChoices: Choice[]
): Choice[] {
  return storeChoices.map((sc, i) => {
    const fc = formChoiceFor(sc, i, formChoices)
    if (!fc) return sc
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
