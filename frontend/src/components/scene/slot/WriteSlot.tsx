/**
 * Emplacement à écrire (story 20.11 lot B) : un seul corps pour le Script (bloc pointillé au bout du
 * chemin, board `Main`) et le Graphe (carte pointillée de 300 px à droite de la carte, board
 * `Graphe`). Au repos : « taper » crée la réplique vide reliée (0 appel), la consigne décrit ce qui
 * doit se passer, « Générer la suite » (CTRL+↵) lance la génération diffusée, l'estimation dit ce
 * qu'elle coûtera. Puis EN ÉCRITURE (board `Generer`), interrompue, en échec (board `Etats` 02) ou
 * bloquée par le budget (board `Etats` 03). L'état vit dans `writeSlotStore` : le Script et le
 * Graphe montrent la même génération, qui continue hors de la vue.
 *
 * Sans droit d'écriture : la phrase « Connexion requise », sans champ, bouton ni estimation.
 *
 * « 4 ISSUES » (`group`, lot D) : consigne commune et estimation des issues vides ensemble ; pas
 * de frappe directe, CTRL+↵ lance un job par issue.
 *
 * Scène vide (`opening`, lot C) : même corps, « Générer la première réplique » est nourrie par la
 * fiche ; le résultat crée `START` avec ses options.
 *
 * Au téléphone (story 20.18 lot A, board `Mobile`), Script seulement : au repos, ni en-tête de
 * locuteur ni « ou taper directement » ; consigne de 44 px au repos, « Générer la suite » pleine largeur de
 * 44 px, l'estimation dedans (« ≈ N TOKENS · ≈ X € ») et sans CTRL+↵ ; boutons de 44 px.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MutableRefObject,
  type RefObject,
} from 'react'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { useWriteSlotGeneration, useWriteSlotStore } from '../../../store/writeSlotStore'
import {
  ACTIVE_STATUSES,
  generatedCostLabel,
  LOT_READING_MESSAGE,
  openingSlotKey,
  writeSlotKey,
  type WriteSlotGeneration,
  type WriteSlotTarget,
} from '../../../store/writeSlot/model'
import { freeOutcomesOf } from '../../../store/writeSlot/targets'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  redesignAccent,
  redesignControl,
  redesignDim,
  redesignFont,
  redesignHairline,
  redesignNodeBorder,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { formatCost, formatNumber, formatUsdCost } from '../../../utils/formatCurrency'
import { parseDialogueLine, visibleDialogueBlocks } from '../../../utils/dialogueLineBlocks'
import { ScriptLinkLine, ScriptSpeakerHeader } from '../script/ScriptBlock'
import { LockIcon } from '../script/LockIcon'
import { TabBanner, type ScriptSlotHighlight } from '../script/ScriptSlot'
import { monoText, writeLabel } from '../script/scriptModel'
import { closedPrimaryStyle } from '../sceneStyles'
import { keyHint, secondaryButtonFor, instructionsRowPx } from './slotStyles'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import { useOpeningEstimate, useSessionModelLabel, useWriteSlotEstimate } from './useWriteSlotEstimate'
import { InstructionsField } from './InstructionsField'
import { CARD_SLOT_WIDTH_PX, errorReason } from './slotModel'
import { visuallyHidden } from '../../../theme/visuallyHidden'
import { isFocusFree } from '../../../utils/returnFocus'

export type WriteSlotVariant = 'script' | 'card'

export const GUEST_SLOT_MESSAGE = 'Connexion requise pour écrire la suite.'
export const READ_ONLY_SLOT_MESSAGE = 'Lecture seule : la scène ne peut pas être écrite ici.'
export const ESTIMATE_OVER_BUDGET_MESSAGE = 'Le coût estimé dépasse le budget restant : aucun appel ne part.'

/** « 1 180 / ≈ 4 000 TOKENS REÇUS · 0,01 $ ENGAGÉS ». */
export function ReceivedLine({ generation, style }: { generation: WriteSlotGeneration; style?: CSSProperties }) {
  const expected = generation.expectedTokens
  return (
    <span data-testid="write-slot-received" style={{ ...monoText(10, '0.05em'), color: redesignText.muted, ...style }}>
      <span style={{ color: redesignText.body }}>{formatNumber(generation.receivedTokens)}</span>
      {expected ? ` / ≈ ${formatNumber(expected)}` : ''} TOKENS REÇUS · {formatUsdCost(generation.costEngagedUsd)}{' '}
      ENGAGÉS
    </span>
  )
}


/** Réplique reçue, passage par passage ; le curseur clignote au bout tant qu'elle s'écrit. */
function DraftText({ line, caretColor, variant }: { line: string; caretColor: string | null; variant: WriteSlotVariant }) {
  const blocks = visibleDialogueBlocks(parseDialogueLine(line))
  const size = variant === 'card' ? 15.5 : 19
  const caret = caretColor ? (
    <span
      aria-hidden="true"
      data-testid="write-slot-caret"
      style={{ display: 'inline-block', width: 1.5, height: size, marginLeft: 2, verticalAlign: -3, background: caretColor }}
    />
  ) : null
  if (blocks.length === 0) return <p style={{ margin: 0, lineHeight: 1.4 }}>{caret}</p>
  return (
    <div data-testid="write-slot-draft" style={{ display: 'flex', flexDirection: 'column', gap: variant === 'card' ? 5 : 9 }}>
      {blocks.map((block, index) => (
        <p
          key={block.start}
          style={
            block.kind === 'narration'
              ? { margin: 0, fontSize: variant === 'card' ? '12.5px' : '15px', lineHeight: 1.6, fontStyle: 'italic', color: redesignText.secondary }
              : { margin: 0, fontFamily: redesignFont.serif, fontSize: `${size}px`, lineHeight: variant === 'card' ? 1.4 : 1.6, color: redesignText.dialogue }
          }
        >
          {block.text}
          {index === blocks.length - 1 && caret}
        </p>
      ))}
    </div>
  )
}

function DraftChoices({ choices }: { choices: string[] }) {
  const shown = choices.filter((text) => text.trim())
  if (shown.length === 0) return null
  return (
    <ol
      aria-label="Réponses reçues"
      style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}
    >
      {shown.map((text, index) => (
        <li key={index} style={{ display: 'flex', gap: 9, fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
          <span style={{ ...monoText(11, '0'), color: redesignText.muted }}>{String(index + 1).padStart(2, '0')}</span>
          <span>{text}</span>
        </li>
      ))}
    </ol>
  )
}

/** « TRACE ▸ » : absente tant qu'aucune trace n'est arrivée, repliée par défaut. */
function TraceToggle({ trace, phone = false }: { trace: string; phone?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!trace) return null
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        data-testid="write-slot-trace-toggle"
        onClick={() => setOpen((value) => !value)}
        style={{
          ...monoText(10, '0.08em'),
          height: phone ? SCENE_TOUCH_TARGET_PX : 24,
          border: 'none',
          background: 'transparent',
          padding: 0,
          color: redesignText.muted,
          cursor: 'pointer',
        }}
      >
        TRACE {open ? '▾' : '▸'}
      </button>
      {open && (
        <p
          data-testid="write-slot-trace"
          style={{
            margin: '3px 0 0',
            paddingLeft: 11,
            borderLeft: `1px solid ${redesignHairline.strong}`,
            fontSize: '12.5px',
            lineHeight: 1.55,
            fontStyle: 'italic',
            color: redesignText.secondary,
            whiteSpace: 'pre-wrap',
          }}
        >
          {trace}
        </p>
      )}
    </div>
  )
}

interface WriteSlotProps {
  variant: WriteSlotVariant
  target: WriteSlotTarget
  /** Nom accessible de la section. */
  label: string
  /** Script : « SUITE DE LA RÉPONSE 01 · RÉUSSITE — À ÉCRIRE ». Carte : « SUITE · RÉP. 01 ». */
  linkText: string
  /** Rappel à droite de la ligne « Connexion requise ». */
  sideLabel: string
  speakerColor: string
  readOnly: boolean
  /** « Taper » : la réplique vide reliée, curseur dedans. */
  onWrite: () => void
  /** Graphe : ÉCHAP au repos referme l'emplacement. */
  onClose?: () => void
  /** Graphe : la consigne prend le focus à l'ouverture. */
  autoFocus?: boolean
  /** Première réplique d'une scène vide : « Générer la première réplique » (job d'un dialogue). */
  opening?: boolean
  /** Emplacement de groupe « 4 ISSUES » : rien ne s'y tape. */
  group?: boolean
  /** Juste avant une génération (le Script y garde le chemin affiché). */
  onBeforeGenerate?: () => void
  highlight?: ScriptSlotHighlight | null
  sectionRef?: RefObject<HTMLElement>
}

export function WriteSlot({
  variant,
  target,
  label,
  linkText,
  sideLabel,
  speakerColor,
  readOnly,
  onWrite,
  onClose,
  autoFocus = false,
  opening = false,
  group = false,
  onBeforeGenerate,
  highlight = null,
  sectionRef,
}: WriteSlotProps) {
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const isGuest = useAuthStore((state) => state.user?.role === 'guest')
  const key = dialogueId ? (opening ? openingSlotKey(dialogueId) : writeSlotKey(dialogueId, target)) : null
  const generation = useWriteSlotGeneration(key)
  const instructions = useWriteSlotStore((state) => (key ? state.instructions[key] ?? '' : ''))
  const blocked = useWriteSlotStore((state) => (key ? state.blocked[key] ?? null : null))
  const held = useWriteSlotStore((state) => key !== null && state.held[key] === true)
  const reachedBudget = useWriteSlotStore((state) => state.reachedBudget)
  const atRest = generation === null
  const graphEstimate = useWriteSlotEstimate(target, instructions, atRest && !readOnly && !opening)
  const openingEstimate = useOpeningEstimate(instructions, atRest && !readOnly && opening)
  const estimate = opening ? openingEstimate : graphEstimate
  const modelLabel = useSessionModelLabel()
  const groupSize = useGraphStore((state) =>
    group && target.choiceIndex !== null ? freeOutcomesOf(state.nodes, target.parentNodeId, target.choiceIndex).length : 0,
  )

  useEffect(() => {
    if (!readOnly) void useWriteSlotStore.getState().refreshBudget()
  }, [readOnly])

  const card = variant === 'card'
  const phone = useScenePhone() && !card
  const overBudget = estimate.budgetExceeded
  const generateDisabled = readOnly || !key || reachedBudget !== null || overBudget
  const expectedTokens = estimate.result?.completion_tokens ?? null

  const actions = useMemo(() => {
    const store = useWriteSlotStore.getState()
    return {
      generate: () => {
        if (generateDisabled) return
        onBeforeGenerate?.()
        if (opening) void store.generateOpening(target.speaker, { expectedTokens })
        else void store.generate(target, { expectedTokens })
      },
      cancelHeld: () => key && store.cancelHeld(key),
      interrupt: () => key && void store.interrupt(key),
      keep: () => key && void store.keepWritten(key),
      discard: () => key && store.discard(key),
      retry: () => {
        if (!key || reachedBudget) return
        void store.retry(key)
      },
    }
  }, [generateDisabled, target, expectedTokens, key, reachedBudget, onBeforeGenerate, opening])

  const { setSection, onFocus, onBlur } = useKeptFocus(key, sectionRef)

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (readOnly || event.nativeEvent.isComposing) return
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.shiftKey) {
      event.preventDefault()
      event.stopPropagation()
      if (event.repeat) return
      if (atRest) actions.generate()
      else if (generation?.status === 'error') actions.retry()
      return
    }
    if (event.key === 'Escape') {
      if (generation && ACTIVE_STATUSES.has(generation.status)) {
        event.preventDefault()
        event.stopPropagation()
        actions.interrupt()
        return
      }
      if (atRest && held) {
        event.preventDefault()
        event.stopPropagation()
        actions.cancelHeld()
        return
      }
      if (atRest && onClose) {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
      return
    }
    // Atteint par TAB, l'emplacement a le focus sans être un contrôle : ↵ écrit.
    if (event.key === 'Enter' && event.target === event.currentTarget && atRest && !group) {
      event.preventDefault()
      onWrite()
    }
  }

  const status = generation?.status
  const headerStatus = !generation
    ? { label: 'À ÉCRIRE', color: redesignText.label }
    : ACTIVE_STATUSES.has(generation.status)
      ? { label: 'EN ÉCRITURE', color: redesignAccent.text }
      : generation.status === 'ready'
        ? { label: 'REÇU', color: redesignAccent.text }
        : { label: 'INTERROMPU', color: redesignState.error }

  const sectionStyle: CSSProperties = card
    ? {
        width: CARD_SLOT_WIDTH_PX,
        boxSizing: 'border-box',
        border: `1px ${atRest ? 'dashed' : 'solid'} ${atRest ? redesignNodeBorder.strong : redesignHairline.strong}`,
        borderRadius: 8,
        background: redesignSurface.node,
        padding: '11px 14px 13px',
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
        cursor: 'default',
      }
    : {
        boxShadow: highlight ? `0 0 0 3px ${redesignAccent.ring}` : 'none',
        border: `1px ${atRest ? 'dashed' : 'solid'} ${atRest ? redesignNodeBorder.strong : redesignHairline.strong}`,
        borderRadius: 8,
        padding: phone ? 14 : '14px 18px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
      }

  return (
    <section
      // Une autre suite est un autre emplacement : le focus de celui-ci ne passe pas au suivant.
      key={key}
      ref={setSection}
      tabIndex={-1}
      aria-label={highlight ? `${label} · ${highlight.rank} sur ${highlight.total}` : label}
      aria-busy={generation ? ACTIVE_STATUSES.has(generation.status) : undefined}
      data-testid={card ? 'card-write-slot' : 'script-slot'}
      data-slot-status={status ?? (held ? 'held' : 'rest')}
      data-tab-target={highlight ? true : undefined}
      className={card ? 'dg-focus-panel nodrag nowheel nopan' : 'dg-focus-panel'}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      style={sectionStyle}
    >
      {!card && <h2 style={visuallyHidden}>{label}</h2>}
      {highlight && !phone && <TabBanner {...highlight} />}
      {card ? (
        <span style={{ ...monoText(10, '0.08em'), color: redesignText.secondary }}>{linkText}</span>
      ) : (
        <ScriptLinkLine text={linkText} />
      )}
      {!card && !(phone && atRest) && (
        <ScriptSpeakerHeader
          speaker={target.speaker}
          color={speakerColor}
          status={headerStatus}
          title={opening ? 'Ouverture' : undefined}
        />
      )}
      {card && generation && (
        <span style={{ ...monoText(10, '0.08em'), color: headerStatus.color }}>{headerStatus.label}</span>
      )}

      {generation ? (
        <GenerationBody generation={generation} variant={variant} actions={actions} reachedBudget={reachedBudget !== null} />
      ) : (
        <>
          {readOnly ? (
            <div
              style={{
                minHeight: 38,
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 9,
                padding: '0 14px',
                border: `1px solid ${redesignHairline.strong}`,
                borderRadius: 8,
              }}
            >
              <LockIcon color={redesignText.muted} />
              <span style={{ fontSize: '13px', color: redesignText.secondary }}>{isGuest ? GUEST_SLOT_MESSAGE : READ_ONLY_SLOT_MESSAGE}</span>
              <span style={{ flex: 1 }} />
              {!card && <span style={{ ...monoText(), color: redesignText.label, whiteSpace: 'nowrap' }}>{sideLabel}</span>}
            </div>
          ) : (
            <RestBody
              opening={opening}
              group={group}
              variant={variant}
              target={target}
              slotKey={key}
              instructions={instructions}
              onWrite={onWrite}
              onGenerate={actions.generate}
              generateDisabled={generateDisabled}
              autoFocus={autoFocus}
              phone={phone}
              estimateLine={
                estimate.result
                  ? `≈ ${formatNumber(estimate.result.prompt_tokens + estimate.result.completion_tokens)} TOKENS · ${formatCost(estimate.result.estimated_cost_eur, { approx: true })}${group ? ` · ${groupSize} ISSUES` : card || phone ? '' : ` · ${modelLabel} · 1 OPTION`}`
                  : null
              }
              onCancelHeld={held ? actions.cancelHeld : null}
              reason={
                reachedBudget ? null : held ? LOT_READING_MESSAGE : blocked ?? (overBudget ? ESTIMATE_OVER_BUDGET_MESSAGE : null)
              }
              reasonAnnounced={held || blocked !== null}
            />
          )}
          {!readOnly && reachedBudget && <BudgetReachedNotice quota={reachedBudget.quota} announced />}
        </>
      )}
    </section>
  )
}

/**
 * Lancer, interrompre ou retirer démonte le champ ou le bouton qui avait le focus : l'emplacement le
 * garde, sinon ÉCHAP tomberait sur la page et n'interromprait rien.
 */
function useKeptFocus(key: string | null, sectionRef?: RefObject<HTMLElement>) {
  const section = useRef<HTMLElement | null>(null)
  const focusedKey = useRef<string | null>(null)
  const setSection = useCallback(
    (element: HTMLElement | null) => {
      section.current = element
      if (sectionRef) (sectionRef as MutableRefObject<HTMLElement | null>).current = element
    },
    [sectionRef],
  )
  useLayoutEffect(() => {
    if (key && focusedKey.current === key && isFocusFree()) section.current?.focus({ preventScroll: true })
  })
  return {
    setSection,
    onFocus: () => {
      focusedKey.current = key
    },
    onBlur: ({ currentTarget }: FocusEvent<HTMLElement>) => {
      // Fenêtre quittée : le focus reste au champ, il le retrouvera.
      if (!currentTarget.contains(document.activeElement)) focusedKey.current = null
    },
  }
}

/**
 * Focus de la consigne à l'ouverture, sans défilement : posé avant que la vue du graphe ne vienne
 * sur l'emplacement (image suivante), un `focus()` simple faisait défiler le canvas lui-même.
 */
function focusWithoutScroll(element: HTMLTextAreaElement | null) {
  element?.focus({ preventScroll: true })
}

function RestBody({
  opening,
  group,
  variant,
  target,
  slotKey,
  instructions,
  onWrite,
  onGenerate,
  generateDisabled,
  autoFocus,
  estimateLine,
  reason,
  reasonAnnounced,
  onCancelHeld,
  phone = false,
}: {
  opening: boolean
  group: boolean
  variant: WriteSlotVariant
  target: WriteSlotTarget
  slotKey: string | null
  instructions: string
  onWrite: () => void
  onGenerate: () => void
  generateDisabled: boolean
  autoFocus: boolean
  estimateLine: string | null
  reason: string | null
  /** Refus ou attente déjà annoncés par `writeSlotStore`. */
  reasonAnnounced: boolean
  /** Génération retenue le temps de lire le lot : « Annuler » y renonce. */
  onCancelHeld: (() => void) | null
  /** Script au téléphone : cibles de 44 px, estimation dans le bouton. */
  phone?: boolean
}) {
  const card = variant === 'card'
  const caretHeight = card ? 16 : '1em'
  return (
    <>
      {!group && (
        <button
          type="button"
          data-testid="write-slot-type"
          onClick={onWrite}
          style={{
            alignSelf: 'stretch',
            textAlign: 'left',
            border: 'none',
            background: 'transparent',
            padding: 0,
            margin: 0,
            fontFamily: redesignFont.serif,
            fontSize: card ? '15.5px' : 'var(--dg-reading-size, 19px)',
            lineHeight: card ? 1.4 : 'var(--dg-reading-line, 1.6)',
            color: redesignText.muted,
            cursor: 'text',
            ...(phone ? { minHeight: SCENE_TOUCH_TARGET_PX } : {}),
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 1.5,
              height: caretHeight,
              marginRight: 3,
              verticalAlign: -3,
              background: redesignAccent.base,
            }}
          />
          {opening ? writeLabel(target.speaker).replace('la réplique', 'la première réplique') : writeLabel(target.speaker)}
        </button>
      )}
      <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
        <span
          style={{
            ...monoText(10, '0.1em'),
            flex: 'none',
            lineHeight: `${instructionsRowPx(phone)}px`,
            color: redesignText.label,
          }}
        >
          CONSIGNE
        </span>
        <InstructionsField
          data-testid="write-slot-instructions"
          ref={autoFocus ? focusWithoutScroll : undefined}
          value={instructions}
          tall={phone}
          placeholder={
            group
              ? 'Pour chaque issue (facultatif)'
              : card || phone
                ? 'Ce qui se passe (facultatif)'
                : 'Décrire ce qui doit se passer (facultatif)'
          }
          onChange={(event) => {
            if (slotKey) useWriteSlotStore.getState().setInstructions(slotKey, event.target.value)
          }}
        />
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: card ? '5px 9px' : 14, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid="write-slot-generate"
          disabled={generateDisabled}
          aria-disabled={generateDisabled}
          aria-keyshortcuts="Control+Enter"
          onClick={onGenerate}
          className={card ? undefined : 'dg-btn-primary'}
          style={
            phone
              ? {
                  width: '100%',
                  minHeight: SCENE_TOUCH_TARGET_PX,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexWrap: 'wrap',
                  gap: '0 9px',
                  padding: '0 14px',
                  borderRadius: 6,
                  fontSize: '14px',
                  ...(generateDisabled ? closedPrimaryStyle : null),
                }
              : card
              ? {
                  height: 28,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 7,
                  padding: '0 10px',
                  border: `1px solid ${redesignControl.border}`,
                  borderRadius: 6,
                  background: 'transparent',
                  color: generateDisabled ? redesignText.muted : redesignText.body,
                  fontFamily: 'inherit',
                  fontSize: '12px',
                  cursor: generateDisabled ? 'not-allowed' : 'pointer',
                }
              : {
                  // Board `Fiche` : la première réplique porte le bouton de 36 px.
                  height: opening ? 36 : 34,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 9,
                  padding: '0 14px',
                  borderRadius: 6,
                  fontSize: opening ? '13.5px' : '13px',
                  ...(generateDisabled ? closedPrimaryStyle : null),
                }
          }
        >
          {group ? 'Générer les issues' : card ? 'Générer' : opening ? 'Générer la première réplique' : 'Générer la suite'}
          {phone ? (
            estimateLine && (
              <span
                data-testid="write-slot-estimate"
                style={{ ...monoText(10, '0.05em'), fontWeight: 400, opacity: redesignDim.onFill }}
              >
                {estimateLine}
              </span>
            )
          ) : (
            <span
              style={{
                ...monoText(10, '0.05em'),
                fontWeight: 400,
                color: card || generateDisabled ? redesignText.label : undefined,
              }}
            >
              CTRL+↵
            </span>
          )}
        </button>
        {!card && !phone && <span style={{ fontSize: '12.5px', color: redesignText.secondary }}>ou taper directement</span>}
        {!card && !opening && !phone && <span style={{ flex: 1 }} />}
        {estimateLine && !opening && !phone && (
          <span data-testid="write-slot-estimate" style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
            {estimateLine}
          </span>
        )}
      </div>
      {estimateLine && opening && !phone && (
        <span data-testid="write-slot-estimate" style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
          {estimateLine}
        </span>
      )}
      {reason && (
        <p role={reasonAnnounced ? undefined : 'status'} data-testid="write-slot-blocked" style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          {reason}
        </p>
      )}
      {onCancelHeld && (
        <button
          type="button"
          data-testid="write-slot-cancel-held"
          onClick={onCancelHeld}
          style={{ ...secondaryButtonFor(phone), alignSelf: 'flex-start' }}
        >
          Annuler{!phone && <span style={keyHint}>ÉCHAP</span>}
        </button>
      )}
    </>
  )
}

export function GenerationBody({
  generation,
  variant,
  actions,
  reachedBudget,
  keepLabel = 'Garder ce qui est écrit',
}: {
  generation: WriteSlotGeneration
  variant: WriteSlotVariant
  actions: { interrupt: () => void; keep: () => void; discard: () => void; retry: () => void }
  reachedBudget: boolean
  /** Variante : « Garder comme option ». */
  keepLabel?: string
}) {
  const active = ACTIVE_STATUSES.has(generation.status)
  const { status } = generation
  const phone = useScenePhone() && variant !== 'card'
  const secondaryButton = secondaryButtonFor(phone)
  const caretColor = active ? redesignAccent.base : status === 'error' ? redesignState.error : null
  const hasText = Boolean(generation.draft.line.trim() || generation.draft.choices.some((text) => text.trim()))
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: variant === 'card' ? 9 : 11 }}>
      <DraftText line={generation.draft.line} caretColor={caretColor} variant={variant} />
      <DraftChoices choices={generation.draft.choices} />
      <TraceToggle trace={generation.trace} phone={phone} />
      {status === 'error' && generation.error && (
        <div
          data-testid="write-slot-error"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            paddingTop: 11,
            borderTop: `1px solid ${redesignHairline.standard}`,
          }}
        >
          <span style={{ ...monoText(), color: redesignState.error }}>{`ÉCHEC · ${errorReason(generation.error)}`}</span>
          <span style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
            {generation.error.message}
            {hasText ? ' Le texte reçu est gardé.' : ''}
          </span>
        </div>
      )}
      {status === 'ready' ? (
        <span data-testid="write-slot-received" style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
          {generatedCostLabel({ durationMs: generation.result?.durationMs ?? 0, costUsd: generation.result?.costUsd ?? 0 })}
        </span>
      ) : (
        status !== 'error' && <ReceivedLine generation={generation} />
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
        {status === 'error' && (
          <button
            type="button"
            data-testid="write-slot-retry"
            disabled={reachedBudget}
            onClick={actions.retry}
            style={{ ...secondaryButton, cursor: reachedBudget ? 'not-allowed' : 'pointer' }}
          >
            Réessayer{!phone && <span style={keyHint}>CTRL+↵</span>}
          </button>
        )}
        <button
          type="button"
          data-testid="write-slot-keep"
          disabled={status === 'interrupting' || (!active && !hasText && status !== 'ready')}
          onClick={actions.keep}
          style={secondaryButton}
        >
          {keepLabel}
        </button>
        {active ? (
          <button
            type="button"
            data-testid="write-slot-interrupt"
            disabled={status === 'interrupting'}
            onClick={actions.interrupt}
            style={secondaryButton}
          >
            Interrompre{!phone && <span style={keyHint}>ÉCHAP</span>}
          </button>
        ) : (
          <button type="button" data-testid="write-slot-discard" onClick={actions.discard} style={secondaryButton}>
            Retirer
          </button>
        )}
      </div>
      {status === 'error' && <ReceivedLine generation={generation} />}
    </div>
  )
}
