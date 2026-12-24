/**
 * Éditeur « Conditions de visibilité » (Story 9.2) — nœud ou choix, hors NodeEditorPanel.
 *
 * Story 20.19 (R21) : le flag d'une condition vient du catalogue (`FlagCatalog.csv`) ou des flags
 * du dialogue (`dialogueFlags`) ; une saisie inconnue reste dans son champ sans être écrite au
 * formulaire (donc au store), avec la raison et la suggestion la plus proche.
 */
import { memo, useEffect, useMemo, useState } from 'react'
import { useFieldArray, useFormContext, Controller } from 'react-hook-form'
import * as contextAPI from '../../../api/context'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useCatalogField, useFieldFlags, type CatalogFieldMode } from '../../../hooks/useCatalogField'
import { useGraphStore } from '../../../store/graphStore'
import { redesignState } from '../../../theme/redesignTokens'
import { resolveFlag } from '../../../utils/mechanicsCatalog'
import { CatalogRefusal } from '../../shared/CatalogRefusal'
import { theme } from '../../../theme'
import type { DialogueNodeData } from '../../../schemas/nodeEditorSchema'
import type { ConditionAtomForm } from '../../../schemas/visibilityConditionsSchema'
import type { FlagDefinition } from '../../../types/flags'
import type { CommunityResponse } from '../../../types/api'
import {
  formatVisibilityConditionsSummary,
  evaluateVisibilityConditions,
} from '../../../utils/visibilityConditions'
import { useGraphViewStore } from '../../../store/graphViewStore'

type Variant = 'node' | 'choice'
const REPUTATION_AXES = ['Admiration', 'Prestige', 'Crainte'] as const

export interface ConditionEditorProps {
  variant: Variant
  /** Index du choix si variant === 'choice' */
  choiceIndex?: number
  /** Un flag attend dans un champ (en cours ou refusé) : rien n'en est écrit. */
  onPendingChange?: (pending: boolean) => void
  /** Un flag est refusé (hors catalogue), raison affichée. */
  onRefusedChange?: (refused: boolean) => void
}

function defaultAtom(kind: ConditionAtomForm['kind']): ConditionAtomForm {
  switch (kind) {
    case 'flag_bool':
      return { kind: 'flag_bool', flagId: '', equals: true }
    case 'flag_counter':
      return { kind: 'flag_counter', flagId: '', operator: '>=', value: 0 }
    case 'flag_enum':
      return { kind: 'flag_enum', flagId: '', operator: '=', value: '' }
    case 'reputation':
      return {
        kind: 'reputation',
        axisId: 'Prestige',
        factionId: '',
        operator: '>=',
        threshold: 0,
      }
    default:
      return { kind: 'flag_bool', flagId: '', equals: true }
  }
}

/** Flags admis : catalogue Unity et flags du dialogue ; catalogue injoignable ou vide : saisie libre. */
function useFlagChoices(): { mode: CatalogFieldMode; catalogIds: string[]; dialogueIds: string[]; catalogById: Record<string, FlagDefinition> } {
  const { flags, status } = useFlagCatalog()
  const bindings = useGraphStore((s) => s.dialogueFlagBindings)
  return useMemo(() => {
    const catalogById: Record<string, FlagDefinition> = {}
    flags.forEach((flag) => {
      catalogById[flag.id] = flag
    })
    const mode: CatalogFieldMode =
      status === 'ready' ? (flags.length > 0 ? 'check' : 'free') : status === 'error' ? 'free' : 'wait'
    return {
      mode,
      catalogIds: flags.map((flag) => flag.id),
      dialogueIds: (bindings ?? []).map((binding) => binding.flagId),
      catalogById,
    }
  }, [flags, status, bindings])
}

export const ConditionEditor = memo(function ConditionEditor({
  variant,
  choiceIndex = 0,
  onPendingChange,
  onRefusedChange,
}: ConditionEditorProps) {
  const { control, watch, setValue, getValues } = useFormContext<DialogueNodeData>()
  const fieldName =
    variant === 'node'
      ? 'visibilityConditions.items'
      : (`choices.${choiceIndex}.visibilityConditions.items` as const)

  const { fields, append, remove } = useFieldArray({
    control,
    name: fieldName as 'visibilityConditions.items',
  })

  const combinatorPath =
    variant === 'node'
      ? 'visibilityConditions.combinator'
      : (`choices.${choiceIndex}.visibilityConditions.combinator` as const)

  const blockPath =
    variant === 'node'
      ? 'visibilityConditions'
      : (`choices.${choiceIndex}.visibilityConditions` as const)

  const watchBlock = watch(blockPath as 'visibilityConditions')
  const summary = useMemo(
    () => formatVisibilityConditionsSummary(watchBlock),
    [watchBlock],
  )

  const flagChoices = useFlagChoices()
  const { catalogById } = flagChoices
  const [communities, setCommunities] = useState<CommunityResponse[]>([])

  const onFlagPending = useFieldFlags(onPendingChange)
  const onFlagRefused = useFieldFlags(onRefusedChange)

  useEffect(() => {
    let c = false
    contextAPI
      .listCommunities({ fields: 'index' })
      .then((res) => {
        if (!c) setCommunities(res.communities)
      })
      .catch((err: unknown) => {
        console.warn('[ConditionEditor] listCommunities failed', err)
      })
    return () => {
      c = true
    }
  }, [])

  const visibilityEvalState = useGraphViewStore((s) => s.visibilityEvalState)
  const setVisibilityEvalFlag = useGraphViewStore((s) => s.setVisibilityEvalFlag)
  const setVisibilityEvalReputation = useGraphViewStore((s) => s.setVisibilityEvalReputation)
  const clearVisibilityEvalState = useGraphViewStore((s) => s.clearVisibilityEvalState)

  const simPreview = useMemo(() => {
    const hasKeys =
      Object.keys(visibilityEvalState.flags).length > 0 ||
      Object.keys(visibilityEvalState.reputation).length > 0
    if (!hasKeys || !watchBlock?.items?.length) return null
    const { satisfied } = evaluateVisibilityConditions(watchBlock, visibilityEvalState)
    return satisfied ? 'ok' : 'fail'
  }, [visibilityEvalState, watchBlock])

  const flagIdsUsed = useMemo(() => {
    const ids = new Set<string>()
    const items = watchBlock?.items || []
    for (const it of items as ConditionAtomForm[]) {
      if (!it) continue
      if ('flagId' in it && it.flagId) ids.add(it.flagId)
    }
    return [...ids]
  }, [watchBlock])

  const reputationKeys = useMemo(() => {
    const keys: { axisId: string; factionId: string }[] = []
    const items = watchBlock?.items || []
    for (const it of items as ConditionAtomForm[]) {
      if (it?.kind === 'reputation') {
        keys.push({ axisId: it.axisId, factionId: it.factionId })
      }
    }
    return keys
  }, [watchBlock])

  return (
    <div
      style={{
        padding: '0.75rem',
        backgroundColor: theme.background.secondary,
        borderRadius: 6,
        border: `1px solid ${theme.border.primary}`,
        marginBottom: '0.75rem',
      }}
      data-testid={variant === 'node' ? 'condition-editor-node' : `condition-editor-choice-${choiceIndex}`}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <h4 style={{ margin: 0, fontSize: '0.85rem', color: theme.text.primary }}>
          Conditions {variant === 'choice' ? `(choix #${choiceIndex + 1})` : '(nœud)'}
          <span
            aria-label="Aide conditions"
            title="Ces conditions structurées pilotent la visibilité du nœud ou du choix. Les variables globales du dialogue se déclarent dans « Variables et flags »."
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 16,
              height: 16,
              marginLeft: 6,
              borderRadius: '50%',
              border: `1px solid ${theme.border.primary}`,
              color: theme.text.secondary,
              fontSize: '0.7rem',
              cursor: 'help',
            }}
          >
            ?
          </span>
        </h4>
        <button
          type="button"
          onClick={() => {
            const cur = getValues(blockPath as 'visibilityConditions')
            if (!cur?.combinator) {
              setValue(blockPath as 'visibilityConditions', {
                combinator: 'AND',
                items: cur?.items ?? [],
              })
            }
            append(defaultAtom('flag_bool'))
          }}
          style={{
            padding: '0.25rem 0.5rem',
            fontSize: '0.75rem',
            cursor: 'pointer',
            borderRadius: 4,
            border: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.button.default.background,
            color: theme.button.default.color,
          }}
        >
          + Condition
        </button>
      </div>
      {!watchBlock?.items?.length ? (
        <div style={{ fontSize: '0.8rem', color: theme.text.secondary, marginTop: 8 }}>
          Aucune condition structurée. Ajoutez-en pour contraindre l’affichage en jeu.
        </div>
      ) : (
        <>
          {fields.map((field, index) => (
            <div key={field.id}>
              {index > 0 ? (
                <div style={{ display: 'flex', justifyContent: 'center', margin: '0 0 8px' }}>
                  <Controller
                    name={combinatorPath as 'visibilityConditions.combinator'}
                    control={control}
                    render={({ field: combinatorField }) => (
                      <select
                        {...combinatorField}
                        aria-label={`Combinateur avant condition ${index + 1}`}
                        style={{
                          padding: '0.25rem 0.4rem',
                          backgroundColor: theme.background.tertiary,
                          color: theme.text.primary,
                          borderRadius: 4,
                          border: `1px solid ${theme.border.primary}`,
                          fontSize: '0.75rem',
                        }}
                      >
                        <option value="AND">ET (AND)</option>
                        <option value="OR">OU (OR)</option>
                      </select>
                    )}
                  />
                </div>
              ) : null}
              <ConditionRow
                index={index}
                fieldName={fieldName}
                catalogById={catalogById}
                flagChoices={flagChoices}
                onFlagPending={onFlagPending}
                onFlagRefused={onFlagRefused}
                communities={communities}
                onRemove={() => {
                  remove(index)
                  const b = getValues(blockPath as 'visibilityConditions')
                  if ((b?.items?.length ?? 1) <= 1) {
                    setValue(blockPath as 'visibilityConditions', undefined)
                  }
                }}
              />
            </div>
          ))}

          {summary ? (
            <div
              style={{
                marginTop: 8,
                fontSize: '0.75rem',
                color: theme.text.secondary,
                fontStyle: 'italic',
              }}
              title={summary}
            >
              Résumé : {summary.length > 120 ? `${summary.slice(0, 117)}…` : summary}
            </div>
          ) : null}
        </>
      )}

      {/* Simulation minimale (Story 9.2 AC7) */}
      <div style={{ marginTop: 12, paddingTop: 8, borderTop: `1px dashed ${theme.border.primary}` }}>
        <div style={{ fontSize: '0.75rem', fontWeight: 600, color: theme.text.primary, marginBottom: 6 }}>
          Simulation (aperçu)
        </div>
        {simPreview === 'fail' && (
          <div role="status" style={{ fontSize: '0.72rem', color: theme.state.warning.color, marginBottom: 6 }}>
            Conditions non satisfaites avec l’état ci-dessous (grisé sur le graphe si valeurs renseignées).
          </div>
        )}
        {flagIdsUsed.map((fid) => (
          <div key={fid} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <label style={{ fontSize: '0.72rem', width: 120, overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {fid}
            </label>
            <input
              aria-label={`Simulation flag ${fid}`}
              placeholder="true / false / nombre / enum"
              style={{
                flex: 1,
                padding: '0.2rem 0.35rem',
                fontSize: '0.75rem',
                backgroundColor: theme.background.tertiary,
                color: theme.text.primary,
                border: `1px solid ${theme.border.primary}`,
                borderRadius: 4,
              }}
              onChange={(e) => {
                const raw = e.target.value.trim()
                if (raw === 'true') setVisibilityEvalFlag(fid, true)
                else if (raw === 'false') setVisibilityEvalFlag(fid, false)
                else if (raw !== '' && !Number.isNaN(Number(raw))) setVisibilityEvalFlag(fid, Number(raw))
                else if (raw !== '') setVisibilityEvalFlag(fid, raw)
              }}
            />
          </div>
        ))}
        {reputationKeys.map((rk, i) => (
          <div key={`${rk.axisId}-${rk.factionId}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            <span style={{ fontSize: '0.72rem' }}>
              Réputation {rk.axisId}/{rk.factionId}
            </span>
            <input
              aria-label={`Simulation réputation ${rk.axisId}`}
              type="number"
              style={{
                width: 80,
                padding: '0.2rem',
                fontSize: '0.75rem',
                backgroundColor: theme.background.tertiary,
                color: theme.text.primary,
                border: `1px solid ${theme.border.primary}`,
                borderRadius: 4,
              }}
              onChange={(e) => {
                const v = Number(e.target.value)
                if (!Number.isNaN(v)) setVisibilityEvalReputation(rk.axisId, rk.factionId, v)
              }}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={() => clearVisibilityEvalState()}
          style={{
            marginTop: 6,
            fontSize: '0.7rem',
            padding: '0.2rem 0.45rem',
            cursor: 'pointer',
            borderRadius: 4,
            border: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.background.panel,
            color: theme.text.secondary,
          }}
        >
          Réinitialiser simulation
        </button>
      </div>
    </div>
  )
})

const OPS = ['=', '!=', '>=', '<=', '>', '<'] as const

type FlagChoices = ReturnType<typeof useFlagChoices>

/** Champ flag d'une condition : autocomplété, seul un flag connu s'écrit au formulaire. */
function FlagIdField({
  value,
  onCommit,
  flagChoices,
  listId,
  placeholder,
  pendingKey,
  onPending,
  onRefused,
}: {
  value: string
  onCommit: (flagId: string) => void
  flagChoices: FlagChoices
  listId: string
  placeholder: string
  pendingKey: string
  onPending: (key: string, pending: boolean) => void
  onRefused: (key: string, refused: boolean) => void
}) {
  const { mode, catalogIds, dialogueIds } = flagChoices
  const field = useCatalogField({
    stored: value,
    mode,
    resolve: (raw) => resolveFlag(raw, catalogIds, dialogueIds),
    onCommit,
  })
  const refusedNow = Boolean(field.refused)
  useEffect(() => onPending(pendingKey, field.pending), [pendingKey, field.pending, onPending])
  useEffect(() => onRefused(pendingKey, refusedNow), [pendingKey, refusedNow, onRefused])
  useEffect(
    () => () => {
      onPending(pendingKey, false)
      onRefused(pendingKey, false)
    },
    [pendingKey, onPending, onRefused],
  )
  const notice = field.refused ?? field.storedUnknown
  const ids = [...new Set([...catalogIds, ...dialogueIds])]
  return (
    <>
      <input
        placeholder={placeholder}
        aria-label="Flag de la condition"
        aria-invalid={Boolean(field.refused)}
        autoComplete="off"
        spellCheck={false}
        value={field.shown}
        onChange={(e) => field.change(e.target.value)}
        onBlur={field.settle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') field.settle()
        }}
        style={{
          width: '100%',
          marginBottom: 4,
          fontSize: '0.75rem',
          padding: 4,
          ...(field.refused ? { border: `1px solid ${redesignState.error}` } : null),
        }}
        list={listId}
      />
      <datalist id={listId}>
        {ids.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      {notice && (
        <CatalogRefusal
          kind="flag"
          value={field.refused ? field.shown : value}
          suggestion={notice.suggestion}
          present={!field.refused}
          onAccept={field.accept}
          onCancel={field.refused ? field.cancel : undefined}
          style={{ marginBottom: 4 }}
        />
      )}
    </>
  )
}

const ConditionRow = memo(function ConditionRow({
  index,
  fieldName,
  catalogById,
  flagChoices,
  onFlagPending,
  onFlagRefused,
  communities,
  onRemove,
}: {
  index: number
  fieldName: string
  catalogById: Record<string, FlagDefinition>
  flagChoices: FlagChoices
  onFlagPending: (key: string, pending: boolean) => void
  onFlagRefused: (key: string, refused: boolean) => void
  communities: CommunityResponse[]
  onRemove: () => void
}) {
  const { watch, setValue } = useFormContext<DialogueNodeData>()
  const base = `${fieldName}.${index}` as const
  // Chemin construit dynamiquement : rattaché au chemin typé équivalent,
  // même convention que le `useFieldArray` plus haut.
  const atom = watch(base as 'visibilityConditions.items.0') as ConditionAtomForm | undefined
  const kind = atom?.kind ?? 'flag_bool'

  return (
    <div
      style={{
        padding: '0.5rem',
        marginBottom: 8,
        backgroundColor: theme.background.panel,
        borderRadius: 4,
        border: `1px solid ${theme.border.secondary}`,
      }}
    >
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 6 }}>
        <select
          aria-label={`Type condition ${index + 1}`}
          value={kind}
          onChange={(e) => {
            const k = e.target.value as ConditionAtomForm['kind']
            setValue(base as never, defaultAtom(k) as never)
          }}
          style={{ fontSize: '0.75rem', padding: '0.2rem', flex: '0 0 auto' }}
        >
          <option value="flag_bool">Flag bool</option>
          <option value="flag_counter">Flag compteur</option>
          <option value="flag_enum">Flag enum</option>
          <option value="reputation">Réputation</option>
        </select>
        <button type="button" onClick={onRemove} style={{ marginLeft: 'auto', fontSize: '0.7rem' }}>
          Retirer
        </button>
      </div>

      {kind === 'flag_bool' && (
        <>
          <FlagIdField
            value={(atom as { flagId?: string })?.flagId ?? ''}
            onCommit={(flagId) => setValue(`${base}.flagId` as never, flagId as never)}
            flagChoices={flagChoices}
            listId={`flag-datalist-${index}`}
            placeholder="flagId (catalogue)"
            pendingKey={`${base}`}
            onPending={onFlagPending}
            onRefused={onFlagRefused}
          />
          <label style={{ fontSize: '0.72rem' }}>
            <input
              type="checkbox"
              checked={Boolean((atom as { equals?: boolean })?.equals)}
              onChange={(e) => setValue(`${base}.equals` as never, e.target.checked as never)}
            />{' '}
            doit être true
          </label>
        </>
      )}

      {kind === 'flag_counter' && (
        <>
          <FlagIdField
            value={(atom as { flagId?: string })?.flagId ?? ''}
            onCommit={(flagId) => setValue(`${base}.flagId` as never, flagId as never)}
            flagChoices={flagChoices}
            listId={`flag-datalist-c-${index}`}
            placeholder="flagId"
            pendingKey={`${base}`}
            onPending={onFlagPending}
            onRefused={onFlagRefused}
          />
          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
            <select
              value={(atom as { operator?: string })?.operator ?? '>='}
              onChange={(e) => setValue(`${base}.operator` as never, e.target.value as never)}
            >
              {OPS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={(atom as { value?: number })?.value ?? 0}
              onChange={(e) => setValue(`${base}.value` as never, Number(e.target.value) as never)}
              style={{ width: 80, fontSize: '0.75rem' }}
            />
          </div>
        </>
      )}

      {kind === 'flag_enum' && (
        <>
          <FlagIdField
            value={(atom as { flagId?: string })?.flagId ?? ''}
            onCommit={(flagId) => setValue(`${base}.flagId` as never, flagId as never)}
            flagChoices={flagChoices}
            listId={`flag-datalist-e-${index}`}
            placeholder="flagId"
            pendingKey={`${base}`}
            onPending={onFlagPending}
            onRefused={onFlagRefused}
          />
          <div style={{ display: 'flex', gap: 4 }}>
            <select
              value={(atom as { operator?: string })?.operator ?? '='}
              onChange={(e) => setValue(`${base}.operator` as never, e.target.value as never)}
            >
              <option value="=">=</option>
              <option value={'!='}>≠</option>
            </select>
            <EnumValueSelect
              flagId={(atom as { flagId?: string })?.flagId ?? ''}
              catalogById={catalogById}
              value={(atom as { value?: string })?.value ?? ''}
              onChange={(v) => setValue(`${base}.value` as never, v as never)}
            />
          </div>
        </>
      )}

      {kind === 'reputation' && (
        <div style={{ display: 'grid', gap: 4, fontSize: '0.75rem' }}>
          <select
            aria-label="Axe réputation"
            value={(atom as { axisId?: string })?.axisId ?? ''}
            onChange={(e) => setValue(`${base}.axisId` as never, e.target.value as never)}
          >
            {REPUTATION_AXES.map((axis) => (
              <option key={axis} value={axis}>
                {axis}
              </option>
            ))}
          </select>
          <select
            aria-label="Communauté réputation"
            value={(atom as { factionId?: string })?.factionId ?? ''}
            onChange={(e) => setValue(`${base}.factionId` as never, e.target.value as never)}
          >
            <option value="">— communauté —</option>
            {communities.map((community) => (
              <option key={community.name} value={community.name}>
                {community.name}
              </option>
            ))}
          </select>
          <div style={{ display: 'flex', gap: 4 }}>
            <select
              aria-label="Comparaison réputation"
              value={(atom as { operator?: string })?.operator ?? '>='}
              onChange={(e) => setValue(`${base}.operator` as never, e.target.value as never)}
            >
              {OPS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
            <input
              aria-label="Seuil réputation"
              type="number"
              value={(atom as { threshold?: number })?.threshold ?? 0}
              onChange={(e) => setValue(`${base}.threshold` as never, Number(e.target.value) as never)}
            />
          </div>
        </div>
      )}
    </div>
  )
})

const EnumValueSelect = memo(function EnumValueSelect({
  flagId,
  catalogById,
  value,
  onChange,
}: {
  flagId: string
  catalogById: Record<string, FlagDefinition>
  value: string
  onChange: (v: string) => void
}) {
  const def = flagId ? catalogById[flagId] : undefined
  const options = def?.semanticType === 'enum' ? def.enumValues ?? [] : []
  if (options.length > 0) {
    return (
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ flex: 1, fontSize: '0.75rem' }}
      >
        <option value="">—</option>
        {options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    )
  }
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder="valeur enum"
      style={{ flex: 1, fontSize: '0.75rem' }}
    />
  )
})
