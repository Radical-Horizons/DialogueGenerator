/**
 * Formulaires locaux des popovers de mécaniques (story 20.9) : `ConditionEditor` et
 * `EffectEditor` lisent `choices.N.*` par `useFormContext`. Le formulaire part des réponses du
 * store, y écrit chaque changement de conditions ou d'effets, et se réinitialise quand le store
 * change d'ailleurs (undo, autre vue).
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { FormProvider, useForm } from 'react-hook-form'
import type { DialogueNodeData } from '../../../schemas/nodeEditorSchema'
import { useGraphStore } from '../../../store/graphStore'

type ChoiceRecord = Record<string, unknown>

/** Champs que ce formulaire écrit dans la réponse. */
const FORM_FIELDS = ['visibilityConditions', 'choiceEffects'] as const

/** Forme comparable : clés triées, vides retirés (`undefined`, `null`, bloc ou liste sans élément). */
function canonical(value: unknown): unknown {
  if (value === undefined || value === null) return null
  if (Array.isArray(value)) return value.length === 0 ? null : value.map(canonical)
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if ('items' in record && Array.isArray(record.items) && record.items.length === 0) return null
    const entries = Object.keys(record)
      .sort()
      .map((key) => [key, canonical(record[key])] as const)
      .filter(([, v]) => v !== null)
    return entries.length === 0 ? null : Object.fromEntries(entries)
  }
  return value
}

const sameMechanic = (a: unknown, b: unknown) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b))

/** Copie détachée : le store ne doit jamais partager un objet que le formulaire modifie. */
const detached = <T,>(value: T): T => (value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T))

export function ChoiceMechanicsForm({
  nodeId,
  choiceKey,
  choices,
  index,
  children,
}: {
  nodeId: string
  choiceKey: string
  /** Réponses de la réplique dans le store : le formulaire les indexe comme le document. */
  choices: ChoiceRecord[]
  index: number
  children: ReactNode
}) {
  const form = useForm<DialogueNodeData>({
    defaultValues: { choices: detached(choices) } as unknown as DialogueNodeData,
  })
  const target = useRef({ nodeId, choiceKey, index })
  target.current = { nodeId, choiceKey, index }
  const resetting = useRef(false)

  useEffect(() => {
    const subscription = form.watch((values) => {
      if (resetting.current) return
      const { nodeId: id, choiceKey: key, index: at } = target.current
      const choice = ((values as { choices?: ChoiceRecord[] }).choices ?? [])[at]
      if (!choice) return
      for (const field of FORM_FIELDS) {
        useGraphStore.getState().updateChoiceMechanics(id, key, field, detached(choice[field]))
      }
    })
    return () => subscription.unsubscribe()
  }, [form])

  // Le store a changé sans le formulaire (undo, autre vue) : le formulaire le reprend.
  const storeChoice = choices[index]
  useEffect(() => {
    const formChoice = (form.getValues('choices') as unknown as ChoiceRecord[] | undefined)?.[index]
    if (!storeChoice || FORM_FIELDS.every((field) => sameMechanic(formChoice?.[field], storeChoice[field]))) return
    resetting.current = true
    try {
      form.reset({ choices: detached(choices) } as unknown as DialogueNodeData)
    } finally {
      resetting.current = false
    }
  }, [form, choices, index, storeChoice])

  return <FormProvider {...form}>{children}</FormProvider>
}

/**
 * Même pont pour la réplique elle-même (story 20.9 lot B) : `ConditionEditor variant="node"` lit
 * `visibilityConditions` à la racine du formulaire ; chaque changement part à `updateNodeMechanics`.
 */
export function NodeMechanicsForm({
  nodeId,
  visibilityConditions,
  children,
}: {
  nodeId: string
  /** Condition d'entrée de la réplique dans le store. */
  visibilityConditions: unknown
  children: ReactNode
}) {
  const form = useForm<DialogueNodeData>({
    defaultValues: { visibilityConditions: detached(visibilityConditions) } as unknown as DialogueNodeData,
  })
  const target = useRef(nodeId)
  target.current = nodeId
  const resetting = useRef(false)

  useEffect(() => {
    const subscription = form.watch((values) => {
      if (resetting.current) return
      useGraphStore
        .getState()
        .updateNodeMechanics(target.current, 'visibilityConditions', detached((values as ChoiceRecord).visibilityConditions))
    })
    return () => subscription.unsubscribe()
  }, [form])

  useEffect(() => {
    if (sameMechanic(form.getValues('visibilityConditions' as never), visibilityConditions)) return
    resetting.current = true
    try {
      form.reset({ visibilityConditions: detached(visibilityConditions) } as unknown as DialogueNodeData)
    } finally {
      resetting.current = false
    }
  }, [form, visibilityConditions])

  return <FormProvider {...form}>{children}</FormProvider>
}
