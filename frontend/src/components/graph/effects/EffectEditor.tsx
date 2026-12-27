/**
 * Liste ordonnée d'effets catalogue sur un choix (Story 9.3).
 */
import { memo, useEffect, useMemo, useState } from 'react'
import { useFieldArray, useFormContext } from 'react-hook-form'
import * as contextAPI from '../../../api/context'
import { theme } from '../../../theme'
import type { DialogueNodeData } from '../../../types/dialogueNode'
import type { ChoiceEffect } from '../../../types/choiceEffects'
import type { CommunityResponse } from '../../../types/api'
import {
  applyChoiceEffectsToEvalState,
  formatChoiceEffectsSummary,
} from '../../../utils/choiceEffects'
import { HELP_TERMS, type HelpTermId } from '../../../utils/helpTerms'
import { FieldHelp } from '../../help/FieldHelp'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { FlagIdField } from '../../shared/flags/FlagIdField'
import { useFlagChoices } from '../../shared/flags/useFlagChoices'

export interface EffectEditorProps {
  choiceIndex: number
}

const REPUTATION_AXES = ['Admiration', 'Prestige', 'Crainte'] as const

function defaultEffect(kind: ChoiceEffect['kind']): ChoiceEffect {
  switch (kind) {
    case 'set_bool':
      return { kind: 'set_bool', flagId: '', value: true }
    case 'adjust_counter':
      return { kind: 'adjust_counter', flagId: '', operator: '=', value: 0 }
    case 'set_enum':
      return { kind: 'set_enum', flagId: '', value: '' }
    case 'reputation_delta':
      return { kind: 'reputation_delta', axisId: 'Prestige', factionId: '', delta: 0 }
    default:
      return { kind: 'set_bool', flagId: '', value: true }
  }
}

const KIND_HELP: Record<ChoiceEffect['kind'], HelpTermId> = {
  set_bool: 'flagBool',
  adjust_counter: 'flagCounter',
  set_enum: 'flagEnum',
  reputation_delta: 'reputation',
}

function EffectKind({ kind }: { kind: ChoiceEffect['kind'] }) {
  const help = KIND_HELP[kind]
  return (
    <FieldHelp help={help} style={{ flex: '1 1 auto' }}>
      <span style={{ fontSize: '0.75rem', color: theme.text.secondary }}>{HELP_TERMS[help].name}</span>
    </FieldHelp>
  )
}

export const EffectEditor = memo(function EffectEditor({ choiceIndex }: EffectEditorProps) {
  const { control, watch } = useFormContext<DialogueNodeData>()
  const base = `choices.${choiceIndex}.choiceEffects` as const

  const { fields, append, remove, move, update } = useFieldArray({
    control,
    name: base,
  })

  const watchEffects = watch(base) as ChoiceEffect[] | undefined
  const summary = useMemo(() => formatChoiceEffectsSummary(watchEffects), [watchEffects])

  const flagChoices = useFlagChoices()
  const { catalogById } = flagChoices
  const [communities, setCommunities] = useState<CommunityResponse[]>([])
  useEffect(() => {
    let c = false
    contextAPI
      .listCommunities({ fields: 'index' })
      .then((res) => {
        if (!c) setCommunities(res.communities)
      })
      .catch((err: unknown) => {
        console.warn('[EffectEditor] listCommunities failed', err)
      })
    return () => {
      c = true
    }
  }, [])

  const visibilityEvalState = useGraphViewStore((s) => s.visibilityEvalState)
  const applySimulation = useGraphViewStore((s) => s.applyChoiceEffectsSimulation)

  const simHint = useMemo(() => {
    if (!watchEffects?.length) return null
    const next = applyChoiceEffectsToEvalState(visibilityEvalState, watchEffects, catalogById)
    const dirty =
      JSON.stringify(next.flags) !== JSON.stringify(visibilityEvalState.flags) ||
      JSON.stringify(next.reputation) !== JSON.stringify(visibilityEvalState.reputation)
    return dirty ? 'Les effets modifieraient l’état simulé actuel.' : null
  }, [watchEffects, visibilityEvalState, catalogById])

  return (
    <div
      style={{
        marginTop: '0.75rem',
        padding: '0.75rem',
        backgroundColor: theme.background.secondary,
        borderRadius: 6,
        border: `1px solid ${theme.border.primary}`,
      }}
      data-testid={`effect-editor-${choiceIndex}`}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h5 style={{ margin: 0, fontSize: '0.85rem', color: theme.text.primary }}>Effets déclenchés</h5>
        <select
          aria-label="Ajouter un effet"
          defaultValue=""
          onChange={(e) => {
            const k = e.target.value as ChoiceEffect['kind'] | ''
            e.target.value = ''
            if (!k) return
            append(defaultEffect(k))
          }}
          style={{
            fontSize: '0.75rem',
            padding: '0.25rem 0.35rem',
            borderRadius: 4,
            border: `1px solid ${theme.input.border}`,
            backgroundColor: theme.background.tertiary,
            color: theme.text.primary,
          }}
        >
          <option value="">+ Ajouter…</option>
          <option value="set_bool">{HELP_TERMS.flagBool.name}</option>
          <option value="adjust_counter">{HELP_TERMS.flagCounter.name}</option>
          <option value="set_enum">{HELP_TERMS.flagEnum.name}</option>
          <option value="reputation_delta">{HELP_TERMS.reputation.name}</option>
        </select>
      </div>
      {summary ? (
        <div
          style={{ marginTop: 6, fontSize: '0.72rem', color: theme.text.secondary }}
          title={summary}
        >
          Aperçu : {summary}
        </div>
      ) : null}

      <ul style={{ listStyle: 'none', padding: 0, margin: '0.5rem 0 0' }}>
        {fields.map((field, idx) => {
          const eff = watchEffects?.[idx]
          const kind = eff?.kind
          return (
            <li
              key={field.id}
              style={{
                marginBottom: 8,
                padding: 8,
                borderRadius: 4,
                border: `1px solid ${theme.border.primary}`,
                backgroundColor: theme.background.tertiary,
              }}
            >
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {kind && <EffectKind kind={kind} />}
                <button
                  type="button"
                  disabled={idx === 0}
                  onClick={() => move(idx, idx - 1)}
                  style={{ fontSize: '0.65rem' }}
                >
                  Haut
                </button>
                <button
                  type="button"
                  disabled={idx >= fields.length - 1}
                  onClick={() => move(idx, idx + 1)}
                  style={{ fontSize: '0.65rem' }}
                >
                  Bas
                </button>
                <button
                  type="button"
                  onClick={() => remove(idx)}
                  style={{ fontSize: '0.65rem', color: theme.state.error.color }}
                >
                  Retirer
                </button>
              </div>
              {eff?.kind === 'set_bool' && (
                <div style={{ marginTop: 6, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <FlagIdField
                    value={eff.flagId}
                    onCommit={(flagId) => update(idx, { ...eff, flagId })}
                    flagChoices={flagChoices}
                    nature="bool"
                    listId={`effect-flag-${choiceIndex}-${idx}`}
                    label="Flag de l'effet"
                  />
                  <label style={{ fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input
                      type="checkbox"
                      checked={eff.value}
                      onChange={(e) => update(idx, { ...eff, value: e.target.checked })}
                    />
                    valeur
                  </label>
                </div>
              )}
              {eff?.kind === 'adjust_counter' && (
                <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <FlagIdField
                    value={eff.flagId}
                    onCommit={(flagId) => update(idx, { ...eff, flagId })}
                    flagChoices={flagChoices}
                    nature="compteur"
                    listId={`effect-flag-${choiceIndex}-${idx}`}
                    label="Flag de l'effet"
                  />
                  <select
                    value={eff.operator}
                    onChange={(e) =>
                      update(idx, {
                        ...eff,
                        operator: e.target.value as (ChoiceEffect & { kind: 'adjust_counter' })['operator'],
                      })
                    }
                  >
                    <option value="=">{'='}</option>
                    <option value="+=">{'+='}</option>
                    <option value="-=">{'-='}</option>
                  </select>
                  <input
                    type="number"
                    value={eff.value}
                    onChange={(e) =>
                      update(idx, { ...eff, value: parseFloat(e.target.value) || 0 })
                    }
                    style={{ width: 72 }}
                  />
                </div>
              )}
              {eff?.kind === 'set_enum' && (
                <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <FlagIdField
                    value={eff.flagId}
                    onCommit={(flagId) =>
                      update(idx, { kind: 'set_enum', flagId, value: catalogById[flagId]?.enumValues?.[0] ?? '' })
                    }
                    flagChoices={flagChoices}
                    nature="enum"
                    listId={`effect-flag-${choiceIndex}-${idx}`}
                    label="Flag de l'effet"
                  />
                  <select
                    aria-label="État posé par l'effet"
                    value={eff.value}
                    onChange={(e) => update(idx, { ...eff, value: e.target.value })}
                  >
                    {catalogById[eff.flagId]?.enumValues?.map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {eff?.kind === 'reputation_delta' && (
                <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <select
                    aria-label="Axe réputation effet"
                    value={eff.axisId}
                    onChange={(e) => update(idx, { ...eff, axisId: e.target.value })}
                    style={{ flex: '1 1 110px' }}
                  >
                    {REPUTATION_AXES.map((axis) => (
                      <option key={axis} value={axis}>
                        {axis}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Communauté réputation effet"
                    value={eff.factionId}
                    onChange={(e) => update(idx, { ...eff, factionId: e.target.value })}
                    style={{ flex: '1 1 140px' }}
                  >
                    <option value="">— communauté —</option>
                    {communities.map((community) => (
                      <option key={community.name} value={community.name}>
                        {community.name}
                      </option>
                    ))}
                  </select>
                  <input
                    aria-label="Delta réputation"
                    type="number"
                    value={eff.delta}
                    onChange={(e) =>
                      update(idx, { ...eff, delta: parseFloat(e.target.value) || 0 })
                    }
                    style={{ width: 72 }}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {fields.length > 0 ? (
        <>
          <button
            type="button"
            onClick={() => {
              if (watchEffects?.length) applySimulation(watchEffects, catalogById)
            }}
            style={{
              marginTop: 6,
              fontSize: '0.72rem',
              padding: '0.35rem 0.5rem',
              borderRadius: 4,
              border: `1px solid ${theme.border.primary}`,
              backgroundColor: theme.button.default.background,
              cursor: 'pointer',
            }}
          >
            Appliquer à la simulation (état flags / réputation)
          </button>
          {simHint ? (
            <div style={{ marginTop: 4, fontSize: '0.65rem', color: theme.text.secondary }}>
              {simHint}
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  )
})
