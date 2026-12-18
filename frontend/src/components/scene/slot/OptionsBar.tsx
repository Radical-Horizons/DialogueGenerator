/**
 * Options d'une réplique générée (story 20.11 lot C), parcourues sur place : dans le bloc du Script
 * (board `Generer`, état OPTIONS) et sur la carte (board `Gestes` 03). L'option affichée est le
 * contenu du nœud ; l'état vit dans `writeSlotStore` : Script et Graphe montrent la même option.
 *
 * Une variante en cours s'écrit sous les actions (« VARIANTE EN ÉCRITURE »), avec le même corps que
 * l'emplacement à écrire : reçus, engagés, Interrompre ; interrompue ou en échec, elle se garde
 * comme option, se retire ou se relance.
 *
 * Au téléphone (story 20.18 lot A), dans le Script : toute cible fait 44 px de haut.
 */
import { useMemo, type CSSProperties } from 'react'
import {
  ACTIVE_STATUSES,
  generatedCostLabel,
  useWriteSlotStore,
  variantKey,
  type ReplyOptions,
} from '../../../store/writeSlotStore'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  redesignAccent,
  redesignControl,
  redesignGenerated,
  redesignHairline,
  redesignRadius,
  redesignText,
} from '../../../theme/redesignTokens'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { formatCost } from '../../../utils/formatCurrency'
import { monoText } from '../script/scriptModel'
import { chainStopProps } from '../fieldChain'
import { GenerationBody, type WriteSlotVariant } from './WriteSlot'
import { keyHint, secondaryButtonFor } from './slotStyles'
import { useScenePhone } from '../shell/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import {
  OPTIONS_LEGEND,
  useVariantGeneration,
  VARIANT_BUSY_REASON,
  variantBlockedReason,
} from './optionsModel'
import { useOpeningEstimate, useWriteSlotEstimate } from './useWriteSlotEstimate'
import { theme } from '../../../theme'

const navButton = (size: number): CSSProperties => ({
  width: size,
  height: size,
  padding: 0,
  borderRadius: redesignRadius.control,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontSize: size > 24 ? '14px' : '13px',
  lineHeight: 1,
  cursor: 'pointer',
})

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()

/**
 * « ‹ OPTION n SUR N › » et ses tirets (Script), « ‹ n/N › » (carte). Changer d'option écrit
 * l'option dans le nœud, sans étape d'undo.
 */
export function OptionsNav({ nodeId, reply, variant }: { nodeId: string; reply: ReplyOptions; variant: WriteSlotVariant }) {
  const count = reply.options.length
  const shown = reply.shown
  const show = (index: number) => useWriteSlotStore.getState().showOption(nodeId, index)
  const card = variant === 'card'
  const phone = useScenePhone() && !card
  const size = card ? 26 : phone ? SCENE_TOUCH_TARGET_PX : 24
  return (
    <div
      role="group"
      aria-label="Options générées"
      data-testid="reply-options-nav"
      className={card ? 'nodrag nopan' : undefined}
      onClick={stop}
      onMouseDown={card ? stop : undefined}
      onDoubleClick={stop}
      style={{ display: 'flex', alignItems: 'center', gap: card ? 2 : 5, marginLeft: card ? 0 : 9, flex: 'none' }}
    >
      <button
        type="button"
        aria-label="Option précédente"
        tabIndex={card ? -1 : undefined}
        {...chainStopProps}
        disabled={shown <= 0}
        onClick={() => show(shown - 1)}
        style={{ ...navButton(size), opacity: shown <= 0 ? 0.4 : 1, cursor: shown <= 0 ? 'default' : 'pointer' }}
      >
        ‹
      </button>
      <span
        data-testid="reply-options-counter"
        aria-live="polite"
        style={{
          ...monoText(card ? 10.5 : 10, card ? '0.04em' : '0.08em'),
          minWidth: card ? 34 : 108,
          textAlign: 'center',
          color: card ? redesignText.body : redesignText.strong,
          whiteSpace: 'nowrap',
        }}
      >
        {card ? `${shown + 1}/${count}` : `OPTION ${shown + 1} SUR ${count}`}
      </span>
      <button
        type="button"
        aria-label="Option suivante"
        tabIndex={card ? -1 : undefined}
        {...chainStopProps}
        disabled={shown >= count - 1}
        onClick={() => show(shown + 1)}
        style={{
          ...navButton(size),
          opacity: shown >= count - 1 ? 0.4 : 1,
          cursor: shown >= count - 1 ? 'default' : 'pointer',
        }}
      >
        ›
      </button>
      {!card && (
        <span style={{ display: 'flex', gap: 5, marginLeft: 5 }}>
          {reply.options.map((_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`Afficher l’option ${index + 1}`}
              aria-pressed={index === shown}
              onClick={() => show(index)}
              style={{
                width: 16,
                height: phone ? SCENE_TOUCH_TARGET_PX : 14,
                padding: phone ? '21px 0' : '6px 0',
                boxSizing: 'border-box',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: 16,
                  height: 2,
                  background: index === shown ? redesignAccent.base : redesignHairline.chip,
                }}
              />
            </button>
          ))}
        </span>
      )}
    </div>
  )
}

/** « comparer les N côte à côte › » (Script, dès deux options). */
export function CompareLink({ count, onCompare }: { count: number; onCompare: () => void }) {
  const phone = useScenePhone()
  if (count < 2) return null
  return (
    <button
      type="button"
      data-testid="reply-options-compare"
      onClick={onCompare}
      style={{
        flex: 'none',
        minHeight: phone ? SCENE_TOUCH_TARGET_PX : undefined,
        border: 'none',
        background: 'transparent',
        padding: 0,
        fontFamily: 'inherit',
        fontSize: '12px',
        color: redesignText.secondary,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      comparer les {count} côte à côte ›
    </button>
  )
}

/** Légende de la teinte, sous la réplique (Script). */
export function OptionsLegend() {
  return (
    <div style={{ ...monoText(10, '0.08em'), display: 'flex', alignItems: 'center', gap: 9, margin: '0 0 20px', color: redesignText.label }}>
      <span aria-hidden="true" style={{ width: 14, height: 9, flex: 'none', background: redesignGenerated.swatch }} />
      {OPTIONS_LEGEND}
    </div>
  )
}

/** Estimation d'une variante de cette réplique : même emplacement, même consigne. */
function useVariantEstimate(nodeId: string, reply: ReplyOptions, enabled: boolean) {
  const nodes = useGraphStore((state) => state.nodes)
  const { source } = reply
  const instructions = reply.options[reply.shown]?.instructions ?? ''
  const choiceIndex = useMemo(() => {
    if (source.kind !== 'continuation' || source.choiceKey === null) return null
    const parent = nodes.find((node) => node.id === source.parentNodeId)
    const choices = (parent?.data?.choices ?? []) as unknown[]
    const index = choices.findIndex((choice, i) => choiceKeyOf(choice, i) === source.choiceKey)
    return index < 0 ? null : index
  }, [nodes, source])
  const continuation = source.kind === 'continuation'
  const graph = useWriteSlotEstimate(
    {
      parentNodeId: continuation ? source.parentNodeId : '',
      choiceIndex,
      outcome: continuation ? source.outcome : null,
      speaker: source.speaker,
    },
    instructions,
    enabled && continuation,
    nodeId,
  )
  const opening = useOpeningEstimate(instructions, enabled && !continuation)
  return continuation ? graph : opening
}

/**
 * Actions de l'option affichée : Garder ↵ (seul bouton plein), Réessayer, Variante, Rejeter, coût
 * réel ; au Script, le pied d'estimation et la variante en écriture dessous.
 */
export function OptionsActions({
  nodeId,
  reply,
  variant,
}: {
  nodeId: string
  reply: ReplyOptions
  variant: WriteSlotVariant
}) {
  const card = variant === 'card'
  const phone = useScenePhone() && !card
  const height = phone ? SCENE_TOUCH_TARGET_PX : 32
  const variantJob = useVariantGeneration(nodeId)
  const budgetReached = useWriteSlotStore((state) => state.reachedBudget !== null)
  const jobActive = variantJob !== null && ACTIVE_STATUSES.has(variantJob.status)
  const blockedReason = variantBlockedReason(reply, variantJob, budgetReached)
  const estimate = useVariantEstimate(nodeId, reply, !card && !jobActive)
  const expectedTokens = estimate.result?.completion_tokens ?? null
  const shownOption = reply.options[reply.shown]
  const store = useWriteSlotStore.getState()
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const jobKey = dialogueId ? variantKey(dialogueId, nodeId) : null

  const run = (action: () => unknown) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    void action()
  }
  const buttonStyle: CSSProperties = card
    ? {
        height: 26,
        padding: '0 9px',
        border: `1px solid ${redesignControl.border}`,
        borderRadius: redesignRadius.control,
        background: 'transparent',
        color: redesignText.body,
        fontFamily: 'inherit',
        fontSize: '12px',
        cursor: 'pointer',
      }
    : { ...secondaryButtonFor(phone), height }
  const disabledStyle = (disabled: boolean): CSSProperties =>
    disabled ? { color: redesignText.muted, cursor: 'not-allowed' } : {}
  const retryDisabled = jobActive || budgetReached

  const jobActions = useMemo(
    () => ({
      interrupt: () => jobKey && void useWriteSlotStore.getState().interrupt(jobKey),
      keep: () => jobKey && void useWriteSlotStore.getState().keepWritten(jobKey),
      discard: () => jobKey && useWriteSlotStore.getState().discard(jobKey),
      retry: () => jobKey && void useWriteSlotStore.getState().retry(jobKey),
    }),
    [jobKey],
  )

  return (
    <div
      data-testid={card ? 'text-card-options-actions' : 'reply-options-actions'}
      className={card ? 'nodrag' : undefined}
      style={{ display: 'flex', flexDirection: 'column', gap: card ? 9 : 9 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid="reply-option-keep"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          onClick={run(() => store.keepOption(nodeId))}
          style={
            card
              ? buttonStyle
              : {
                  height,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '0 14px',
                  border: 'none',
                  borderRadius: redesignRadius.control,
                  background: redesignAccent.fill,
                  color: theme.button.primary.color,
                  fontFamily: 'inherit',
                  fontSize: '13px',
                  fontWeight: 600,
                  cursor: 'pointer',
                }
          }
        >
          Garder
          {!card && !phone && <span style={{ ...monoText(10, '0.05em'), fontWeight: 400, opacity: 0.85 }}>↵</span>}
        </button>
        <button
          type="button"
          data-testid="reply-option-retry"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          disabled={retryDisabled}
          onClick={run(() => store.retryOption(nodeId, { expectedTokens }))}
          style={{ ...buttonStyle, ...disabledStyle(retryDisabled) }}
        >
          Réessayer
        </button>
        <button
          type="button"
          data-testid="reply-option-variant"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          disabled={blockedReason !== null}
          aria-describedby={blockedReason ? `variant-reason-${nodeId}` : undefined}
          title={blockedReason ?? undefined}
          onClick={run(() => store.variant(nodeId, { expectedTokens }))}
          style={{ ...buttonStyle, ...disabledStyle(blockedReason !== null) }}
        >
          Variante
        </button>
        <button
          type="button"
          data-testid="reply-option-reject"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          onClick={run(() => store.rejectOption(nodeId))}
          style={buttonStyle}
        >
          Rejeter
        </button>
        <span style={{ flex: 1 }} />
        {shownOption && shownOption.received && (
          <span
            data-testid={card ? 'text-card-generated-cost' : 'script-generated-cost'}
            style={{ ...monoText(10, '0.05em'), color: redesignText.muted, whiteSpace: 'nowrap' }}
          >
            {generatedCostLabel(shownOption)}
          </span>
        )}
      </div>
      {blockedReason && blockedReason !== VARIANT_BUSY_REASON && (
        <span id={`variant-reason-${nodeId}`} style={{ ...monoText(10, '0.05em'), color: redesignText.label }}>
          {blockedReason}
        </span>
      )}
      {!card && (
        <p data-testid="reply-options-footer" style={{ ...monoText(10, '0.05em'), margin: 0, color: redesignText.label }}>
          RÉESSAYER OU VARIANTE{' '}
          {estimate.result?.estimated_cost_eur != null
            ? formatCost(estimate.result.estimated_cost_eur, 'EUR', { approx: true })
            : '≈ —'}{' '}
          · ÉCHAP REPLIE SANS REJETER · CTRL+Z RETIRE TOUT
        </p>
      )}
      {variantJob && (
        <div
          data-testid="reply-variant-job"
          data-slot-status={variantJob.status}
          onClick={stop}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            marginTop: card ? 0 : 11,
            paddingTop: 11,
            borderTop: `1px solid ${redesignHairline.standard}`,
          }}
        >
          <span
            style={{
              ...monoText(10, '0.08em'),
              color: ACTIVE_STATUSES.has(variantJob.status) ? redesignAccent.text : redesignText.secondary,
            }}
          >
            {ACTIVE_STATUSES.has(variantJob.status)
              ? 'VARIANTE EN ÉCRITURE'
              : variantJob.status === 'ready'
                ? 'VARIANTE REÇUE'
                : 'VARIANTE INTERROMPUE'}
            {variantJob.replaceIndex !== null ? ` · REMPLACE L’OPTION ${variantJob.replaceIndex + 1}` : ''}
          </span>
          <GenerationBody
            generation={variantJob}
            variant={variant}
            actions={jobActions}
            reachedBudget={budgetReached}
            keepLabel="Garder comme option"
          />
        </div>
      )}
    </div>
  )
}

/** ÉCHAP : « N OPTIONS REPLIÉES · GARDÉES » et « Rouvrir ↵ » (board `Generer`). */
export function FoldedOptions({ nodeId, reply }: { nodeId: string; reply: ReplyOptions }) {
  const count = reply.options.length
  const phone = useScenePhone()
  return (
    <div
      data-testid="reply-options-folded"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        padding: '11px 14px',
        border: `1px dashed ${redesignHairline.chip}`,
        borderRadius: 8,
        margin: '0 0 34px',
      }}
    >
      <span style={{ ...monoText(10, '0.08em'), color: redesignAccent.text }}>
        {count} {count > 1 ? 'OPTIONS REPLIÉES · GARDÉES' : 'OPTION REPLIÉE · GARDÉE'}
      </span>
      <span style={{ flex: 1 }} />
      <button
        type="button"
        data-testid="reply-options-unfold"
        onClick={() => useWriteSlotStore.getState().unfold(nodeId)}
        style={{ ...secondaryButtonFor(phone) }}
      >
        Rouvrir{!phone && <span style={keyHint}>↵</span>}
      </button>
    </div>
  )
}
