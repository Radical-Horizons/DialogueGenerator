/**
 * Options d'une réplique générée (story 20.11 lot C), parcourues sur place : dans le bloc du Script
 * (board `Generer`, état OPTIONS) et sur la carte (board `Gestes` 03). L'option affichée est le
 * contenu du nœud ; l'état vit dans `writeSlotStore` : Script et Graphe montrent la même option.
 *
 * Une variante en cours s'écrit sous les actions (« VARIANTE EN ÉCRITURE »), avec le même corps que
 * l'emplacement à écrire : reçus, engagés, Interrompre ; interrompue ou en échec, elle se garde
 * comme option, se retire ou se relance. « Consigne » ouvre le champ que Réessayer et Variante
 * envoient (`RedoInstructions`).
 *
 * Au téléphone (story 20.18 lot A), dans le Script : toute cible fait 44 px de haut ; les actions
 * aussi sous un pointeur grossier, à toute largeur.
 */
import { useMemo, useRef, type CSSProperties } from 'react'
import { useWriteSlotStore } from '../../../store/writeSlotStore'
import { ACTIVE_STATUSES, generatedCostLabel, variantKey, type ReplyOptions } from '../../../store/writeSlot/model'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  redesignAccent,
  redesignControl,
  redesignDim,
  redesignGenerated,
  redesignHairline,
  redesignRadius,
  redesignText,
} from '../../../theme/redesignTokens'
import { formatCost } from '../../../utils/formatCurrency'
import { monoText } from '../script/scriptModel'
import { chainStopProps } from '../fieldChain'
import { GenerationBody, type WriteSlotVariant } from './WriteSlot'
import { CARD_ACTIONS_GAP, cardActionButton, keyHint, secondaryButtonFor } from './slotStyles'
import { RedoInstructionsButton, RedoInstructionsField, RedoRefusal } from './RedoInstructions'
import { LAUNCHER_PROPS, useArrivalFocus } from './useArrivalFocus'
import { useRedoEstimate, useRedoInstructions } from './useRedoInstructions'
import { useTouchDensity } from '../choiceRowGestures'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import { focusFallback, isFocusFree } from '../../../utils/returnFocus'
import { InactiveAction } from '../../shared/InactiveAction'
import {
  BUDGET_REACHED_NOTE,
  OPTIONS_LEGEND,
  stepOptionByKey,
  useVariantGeneration,
  VARIANT_BUSY_NOTE,
  variantBlockedReason,
} from './optionsModel'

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

/** La réplique partie avec le bouton qui avait le focus : il va à la consigne de l'emplacement revenu. */
function focusReturnedSlot(): void {
  if (!isFocusFree()) return
  const instructions = document.querySelector<HTMLElement>('[data-testid="script-slot"] textarea')
  if (instructions) instructions.focus({ preventScroll: true })
  else focusFallback()
}

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()

/**
 * « ‹ OPTION n SUR N › » et ses tirets (Script), « ‹ n/N › » (carte), dès deux options : une seule n'a
 * rien à parcourir. Changer d'option écrit l'option dans le nœud, sans étape d'undo.
 */
export function OptionsNav({ nodeId, reply, variant }: { nodeId: string; reply: ReplyOptions; variant: WriteSlotVariant }) {
  const count = reply.options.length
  const shown = reply.shown
  const show = (index: number) => useWriteSlotStore.getState().showOption(nodeId, index)
  const card = variant === 'card'
  const phone = useScenePhone() && !card
  const size = card ? 26 : phone ? SCENE_TOUCH_TARGET_PX : 24
  if (count < 2) return null
  return (
    <div
      role="group"
      aria-label="Options générées"
      data-testid="reply-options-nav"
      className={card ? 'nodrag nopan' : undefined}
      onClick={stop}
      onMouseDown={card ? stop : undefined}
      onDoubleClick={stop}
      onKeyDown={card ? (event) => void stepOptionByKey(event, reply) : undefined}
      style={{ display: 'flex', alignItems: 'center', gap: card ? 2 : 5, flex: 'none' }}
    >
      <button
        type="button"
        aria-label="Option précédente"
        tabIndex={card ? -1 : undefined}
        {...chainStopProps}
        aria-disabled={shown <= 0 || undefined}
        onClick={() => shown > 0 && show(shown - 1)}
        style={{ ...navButton(size), opacity: shown <= 0 ? 0.4 : 1, cursor: shown <= 0 ? 'default' : 'pointer' }}
      >
        ‹
      </button>
      <span
        data-testid="reply-options-counter"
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
        aria-disabled={shown >= count - 1 || undefined}
        onClick={() => shown < count - 1 && show(shown + 1)}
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

/** « comparer les N côte à côte › » (Script). */
export function CompareLink({ count, onCompare }: { count: number; onCompare: () => void }) {
  const phone = useScenePhone()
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

/**
 * Actions de l'option affichée : Garder ↵ (seul bouton plein), Réessayer, Variante, Rejeter, coût
 * réel ; au Script, le pied d'estimation et la variante en écriture dessous.
 */
export function OptionsActions({
  nodeId,
  reply,
  variant,
  onEditingChange,
}: {
  nodeId: string
  reply: ReplyOptions
  variant: WriteSlotVariant
  /** Carte : champ « Consigne » en écriture (elle garde son palier). */
  onEditingChange?: (field: string, editing: boolean) => void
}) {
  const card = variant === 'card'
  const phone = useScenePhone() && !card
  const touch = useTouchDensity()
  const tall = phone || touch
  const height = tall ? SCENE_TOUCH_TARGET_PX : 32
  const variantJob = useVariantGeneration(nodeId)
  const budgetReached = useWriteSlotStore((state) => state.reachedBudget !== null)
  const jobActive = variantJob !== null && ACTIVE_STATUSES.has(variantJob.status)
  const blockedReason = variantBlockedReason(reply, variantJob, budgetReached)
  const shownOption = reply.options[reply.shown]
  const redo = useRedoInstructions(nodeId)
  const redoOpen = redo.value !== null && !jobActive
  const estimate = useRedoEstimate(
    nodeId,
    reply.source,
    redo.value ?? shownOption?.instructions ?? '',
    !jobActive && (!card || redoOpen),
  )
  const expectedTokens = estimate.result?.completion_tokens ?? null
  const store = useWriteSlotStore.getState()
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const jobKey = dialogueId ? variantKey(dialogueId, nodeId) : null
  // Au Script, c'est le bloc entier qui prend le focus.
  const cardKeepRef = useRef<HTMLButtonElement>(null)
  useArrivalFocus(nodeId, cardKeepRef)

  const run = (action: () => unknown) => (event: { stopPropagation: () => void }) => {
    event.stopPropagation()
    void action()
  }
  const buttonStyle: CSSProperties = card ? cardActionButton(touch) : { ...secondaryButtonFor(tall), height }
  const disabledStyle = (disabled: boolean): CSSProperties =>
    disabled ? { color: redesignText.muted, cursor: 'not-allowed' } : {}
  const retryReason = jobActive ? VARIANT_BUSY_NOTE : budgetReached ? BUDGET_REACHED_NOTE : null
  const shownBlockedReason = jobActive ? null : blockedReason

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
      onKeyDown={card ? (event) => void stepOptionByKey(event, reply) : undefined}
      style={{ display: 'flex', flexDirection: 'column', gap: 9 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: card ? CARD_ACTIONS_GAP : 9, flexWrap: 'wrap' }}>
        <button
          ref={card ? cardKeepRef : undefined}
          type="button"
          data-testid="reply-option-keep"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          onClick={run(() => store.keepOption(nodeId))}
          className={card ? undefined : 'dg-btn-primary'}
          style={
            card
              ? buttonStyle
              : {
                  height,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '0 14px',
                  borderRadius: redesignRadius.control,
                  fontSize: '13px',
                }
          }
        >
          Garder
          {!card && !tall && <span style={{ ...monoText(10, '0.05em'), fontWeight: 400, opacity: redesignDim.onFill }}>↵</span>}
        </button>
        <InactiveAction reason={retryReason}>
          <button
            type="button"
            data-testid="reply-option-retry"
            {...LAUNCHER_PROPS}
            tabIndex={card ? -1 : undefined}
            {...chainStopProps}
            onClick={run(() => store.retryOption(nodeId, { expectedTokens }))}
            style={{ ...buttonStyle, ...disabledStyle(retryReason !== null) }}
          >
            Réessayer
          </button>
        </InactiveAction>
        <InactiveAction reason={jobActive ? VARIANT_BUSY_NOTE : null}>
          <button
            type="button"
            data-testid="reply-option-variant"
            {...LAUNCHER_PROPS}
            tabIndex={card ? -1 : undefined}
            {...chainStopProps}
            disabled={shownBlockedReason !== null}
            aria-describedby={shownBlockedReason ? `variant-reason-${nodeId}` : undefined}
            title={shownBlockedReason ?? undefined}
            onClick={run(() => store.variant(nodeId, { expectedTokens }))}
            style={{ ...buttonStyle, ...disabledStyle(blockedReason !== null) }}
          >
            Variante
          </button>
        </InactiveAction>
        <button
          type="button"
          data-testid="reply-option-reject"
          tabIndex={card ? -1 : undefined}
          {...chainStopProps}
          onClick={run(() => {
            void store.rejectOption(nodeId)
            requestAnimationFrame(focusReturnedSlot)
          })}
          style={buttonStyle}
        >
          Rejeter
        </button>
        <RedoInstructionsButton
          state={redo}
          card={card}
          disabled={jobActive}
          style={{ ...buttonStyle, ...disabledStyle(jobActive) }}
        />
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
      {redoOpen && (
        <RedoInstructionsField
          state={redo}
          card={card}
          tall={tall}
          submit={() => blockedReason === null && void store.variant(nodeId, { expectedTokens })}
          submitLabel="VARIANTE"
          costEur={estimate.result?.estimated_cost_eur}
          onEditingChange={onEditingChange}
        />
      )}
      <RedoRefusal state={redo} />
      {shownBlockedReason && (
        <span id={`variant-reason-${nodeId}`} style={{ ...monoText(10, '0.05em'), color: redesignText.label }}>
          {shownBlockedReason}
        </span>
      )}
      {!card && (
        <p data-testid="reply-options-footer" style={{ ...monoText(10, '0.05em'), margin: 0, color: redesignText.label }}>
          RÉESSAYER OU VARIANTE{' '}
          {estimate.result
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
