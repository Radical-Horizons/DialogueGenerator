/**
 * Bloc de script (board `Main`) : lien depuis la réponse suivie, en-tête (locuteur, état,
 * titre), réplique en serif, puis les réponses du PJ. Un clic dans la réplique (story 18.5b), dans
 * le texte d'une réponse (story 18.6), sur le locuteur ou le titre (story 18.7) y monte le champ
 * d'écriture ; l'en-tête dit alors « EN ÉCRITURE ». « + Réponse » et la suppression d'une réponse
 * s'y font aussi (lot B).
 *
 * Au clavier (story 18.9), TAB dans un champ ouvert ou sur un bouton du bloc suit la même chaîne que
 * la carte : locuteur, titre, réplique, chaque réponse et ses boutons, « + Réponse ». Au-delà des
 * bouts, TAB garde le sens du Script (suite vide suivante, `onChainBoundary`).
 *
 * Réplique générée à options (story 20.11 lot C, board `Generer`, état OPTIONS) : en-tête
 * « PROPOSITION », légende de la teinte, actions sous les réponses ; dès deux options,
 * « ‹ OPTION n SUR N › » et la comparaison ont leur rangée, sinon l'en-tête écraserait le locuteur.
 * Hors champ, ↵ garde l'option affichée, ← → passent à la voisine et ÉCHAP replie les options (ou
 * interrompt la variante) ; la réplique qui arrive prend le focus s'il est libre.
 */
import { useCallback, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import { DialogueLineField } from '../DialogueLineField'
import { GeneratedTintContext } from '../../shared/generatedTint'
import { useGeneratedProvenance, useReplyOptions, useWriteSlotStore } from '../../../store/writeSlotStore'
import { ACTIVE_STATUSES, generatedCostLabel, variantKey } from '../../../store/writeSlot/model'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { CompareLink, FoldedOptions, OptionsActions, OptionsLegend, OptionsNav } from '../slot/OptionsBar'
import { stepOptionByKey } from '../slot/optionsModel'
import { useArrivalFocus } from '../slot/useArrivalFocus'
import { OptionsCompareDialog } from '../slot/OptionsCompareDialog'
import { DialogueSpeakerField } from '../DialogueSpeakerField'
import { DialogueTitleField } from '../DialogueTitleField'
import { useGraphStore } from '../../../store/graphStore'
import { useAuthStore } from '../../../store/authStore'
import { selectIsGuest } from '../../../store/authSelectors'
import { useEditingFields } from '../useEditingFields'
import { useChoiceGestures } from '../useChoiceGestures'
import { rowTargetSize, useFocusAddAfterRemoval, useTouchDensity } from '../choiceRowGestures'
import {
  chainStopProps,
  FIELD_CHAIN_ATTR,
  FieldChainContext,
  handleFieldChainKeyDown,
  type FieldChainHost,
} from '../fieldChain'
import { maxChoicesOf } from '../../../utils/stableChoiceId'
import {
  redesignAccent,
  redesignDim,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  scriptTitleFallback,
  type ScriptBlock as ScriptBlockModel,
  type ScriptOutcome,
} from '../../../utils/scriptPath'
import { ScriptResponses } from './ScriptResponses'
import { NextLinkButton } from '../links/NextLinkButton'
import { NodeDiagnosticMarks } from '../DiagnosticMark'
import { WhyButton } from '../discussion/WhyButton'
import { CompareWithButton } from '../compare/CompareWithButton'
import { VersionsButton } from '../versions/VersionsButton'
import { ScriptReviewNotes } from './ScriptReviewNote'
import { choiceNextSpeaker, monoText, scriptAddChoiceButtonStyle } from './scriptModel'
import { useScenePhone } from '../../../hooks/useSceneBinderLayout'
import { ScriptMarginPastille } from './ScriptMargin'
import { SCRIPT_MARGIN_COLUMNS, SCRIPT_MARGIN_GAP, type ScriptMargin } from './scriptMarginModel'
import { SCENE_TOUCH_TARGET_PX } from '../shell/binderStyles'
import { visuallyHidden } from '../../../theme/visuallyHidden'

export function ScriptLinkLine({ text }: { text: string }) {
  return (
    <div
      style={{
        ...monoText(),
        display: 'flex',
        alignItems: 'center',
        gap: 9,
        color: redesignText.label,
      }}
    >
      <span aria-hidden="true" style={{ width: 20, height: 1, flex: 'none', background: redesignHairline.strong }} />
      {text}
    </div>
  )
}

const NO_SPEAKER = 'Locuteur à préciser'

export function ScriptSpeakerHeader({
  speaker,
  color,
  status,
  title,
  trailing,
}: {
  /** Nom en lecture (emplacement à écrire), ou champ du bloc. */
  speaker: ReactNode
  color: string
  status?: { label: string; color: string } | null
  title?: ReactNode
  /** Après le titre : « VERSIONS · n » (story 20.17), « Pourquoi ? » (story 20.21), « Comparer avec… » (12.2). */
  trailing?: ReactNode
}) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 9px', minWidth: 0 }}>
      <span
        aria-hidden="true"
        data-testid="script-speaker-dot"
        style={{ width: 7, height: 7, flex: 'none', borderRadius: 99, background: color }}
      />
      <span
        style={{
          ...monoText(10.5, '0.09em'),
          display: 'flex',
          minWidth: 0,
          maxWidth: '100%',
          color: redesignText.secondary,
          textTransform: 'uppercase',
          whiteSpace: 'nowrap',
        }}
      >
        {speaker || NO_SPEAKER}
      </span>
      {status && (
        <span style={{ ...monoText(), flex: 'none', color: status.color, whiteSpace: 'nowrap' }}>{status.label}</span>
      )}
      {/* Le titre cède la place le premier : il se contente de ce que laisse le reste de la rangée. */}
      <span
        style={{
          flex: '1 1 60px',
          display: 'flex',
          justifyContent: 'flex-end',
          minWidth: 0,
          fontSize: '12px',
          color: redesignText.muted,
        }}
      >
        {title}
      </span>
      {trailing && <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 9 }}>{trailing}</span>}
    </div>
  )
}

const WRITING_STATUS = { label: 'EN ÉCRITURE', color: redesignAccent.text }
const PROPOSAL_STATUS = { label: 'PROPOSITION', color: redesignAccent.text }

/** Champ, bouton ou lien : ↵ et ÉCHAP y gardent leur sens. */
function isOwnKeyTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('input, textarea, select, button, a, [contenteditable="true"]') !== null
}

function statusOf(status: unknown): { label: string; color: string } | null {
  if (status === 'accepted') return { label: 'VALIDÉ', color: redesignState.ok }
  if (status === 'pending') return { label: 'À VALIDER', color: redesignState.pending }
  return null
}

export function ScriptBlock({
  block,
  speakerColor,
  playerName,
  onFollow,
  onOpenInGraph,
  onChainBoundary,
  articleRef,
  readOnly,
  speakerOf,
  reviewMargin = false,
  dimmed = false,
  margin = null,
}: {
  block: ScriptBlockModel
  speakerColor: string
  playerName: string
  /** Invité ou sans droit : la réplique se lit, rien ne s'y écrit. */
  readOnly: boolean
  onFollow: (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => void
  /** CTRL+CLIC (hors bouton) : ouvrir la réplique dans le graphe. */
  onOpenInGraph?: (nodeId: string) => void
  articleRef?: Ref<HTMLElement>
  /** TAB au-delà du premier ou du dernier arrêt de la chaîne : vrai si le Script l'a pris. */
  onChainBoundary?: (backwards: boolean) => boolean
  /** Fiche à deux PNJ ou plus : locuteur d'une réplique, pour « → NOM » (story 20.10). */
  speakerOf?: (nodeId: string) => unknown
  /** Notes de relecture en marge (dès 1280 px, story 20.14 lot B). */
  reviewMargin?: boolean
  /** Mode Focus (story 20.16) : bloc hors focus, à 0,5. */
  dimmed?: boolean
  /** Ambiance (story 20.20) : pastille du locuteur dans une colonne de 44 px ; absente en Aucune ou au téléphone. */
  margin?: ScriptMargin | null
}) {
  const { node, title, link, stepIndex, step } = block
  const ownArticleRef = useRef<HTMLElement | null>(null)
  const setArticle = useCallback(
    (element: HTMLElement | null) => {
      ownArticleRef.current = element
      if (typeof articleRef === 'function') articleRef(element)
      else if (articleRef) (articleRef as { current: HTMLElement | null }).current = element
    },
    [articleRef],
  )
  const headingId = useId()
  const speaker = typeof node.speaker === 'string' ? node.speaker.trim() : ''
  const titleFallback = scriptTitleFallback(node)
  /** Les champs écrivent dans le graphe : une réplique qui n'y est pas garde un en-tête en lecture. */
  const inGraph = useGraphStore((state) => state.nodes.some((n) => n.id === node.id))
  const choices = Array.isArray(node.choices) ? node.choices : []
  const { editing: writing, onFieldEditingChange } = useEditingFields()
  const { addChoice, removeChoice } = useChoiceGestures(node.id)
  const { addButtonRef, afterRemoval } = useFocusAddAfterRemoval()
  const removeAndRefocus = (choiceKey: string) => {
    if (removeChoice(choiceKey)) afterRemoval()
  }
  const canAdd = !readOnly && choices.length < maxChoicesOf(node)
  const chainHost = useMemo<FieldChainHost>(() => ({ chain: true, tabbable: true }), [])
  const generated = useGeneratedProvenance(node.id)
  const phone = useScenePhone()
  const coarse = useTouchDensity()
  const touch = phone || coarse
  // Au téléphone, locuteur et titre s'ouvrent au doigt : zone de 44 px (hauteur de ligne, pas de
  // corps de texte plus gros), story 20.18 lot A.
  const headerFieldStyle: CSSProperties | undefined =
    phone && !readOnly ? { minHeight: SCENE_TOUCH_TARGET_PX, lineHeight: `${SCENE_TOUCH_TARGET_PX - 2}px` } : undefined
  const line = typeof node.line === 'string' ? node.line : ''
  // Invité ou sans droit : aucune action d'option.
  const reply = useReplyOptions(node.id)
  const options = readOnly ? null : reply
  const isGuest = useAuthStore(selectIsGuest)
  const unfolded = options !== null && !options.folded
  const several = unfolded && options.options.length > 1
  useArrivalFocus(node.id, ownArticleRef, true)
  const [comparing, setComparing] = useState(false)
  // Options parties (gardées, rejetées, undo) : la comparaison ne se rouvre pas à leur retour.
  if (comparing && !options) setComparing(false)
  const dialogueId = useGraphStore((state) => openDialogueId(state))
  const variantJobActive = useWriteSlotStore((state) => {
    const job = dialogueId ? state.generations[variantKey(dialogueId, node.id)] : undefined
    return job !== undefined && ACTIVE_STATUSES.has(job.status)
  })
  const onOptionKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (!options || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return
    if (event.nativeEvent.isComposing) return
    // La comparaison est un portail : ses touches remontent ici par l'arbre React.
    if (comparing || (event.target as Element).closest?.('[role="dialog"]')) return
    // Sur une réponse, les flèches parcourent les réponses (`scriptKeyboard.ts`).
    const onResponse = (event.target as Element).closest?.('[data-testid="script-response"]')
    if (!options.folded && !onResponse && stepOptionByKey(event, options)) return
    if (isOwnKeyTarget(event.target)) return
    const store = useWriteSlotStore.getState()
    if (event.key === 'Enter') {
      event.preventDefault()
      if (options.folded) store.unfold(node.id)
      else void store.keepOption(node.id)
      return
    }
    if (event.key === 'Escape') {
      if (variantJobActive && dialogueId) {
        event.preventDefault()
        void store.interrupt(variantKey(dialogueId, node.id))
      } else if (!options.folded) {
        event.preventDefault()
        store.fold(node.id)
      }
    }
  }
  const content = (
    <>
      {link && (
        <div style={{ marginBottom: 14 }}>
          <ScriptLinkLine text={link} />
        </div>
      )}
      <div style={{ marginBottom: 'var(--dg-reading-gap-sm, 11px)' }}>
        <ScriptSpeakerHeader
          speaker={
            inGraph ? (
              <DialogueSpeakerField
                nodeId={node.id}
                readOnly={readOnly}
                placeholder={NO_SPEAKER}
                style={headerFieldStyle}
                onEditingChange={(editing) => onFieldEditingChange('speaker', editing)}
              />
            ) : (
              speaker
            )
          }
          color={speakerColor}
          status={writing ? WRITING_STATUS : unfolded ? PROPOSAL_STATUS : statusOf(node.status)}
          trailing={
            inGraph ? (
              <>
                <VersionsButton nodeId={node.id} />
                <WhyButton nodeId={node.id} />
                <CompareWithButton nodeId={node.id} />
              </>
            ) : undefined
          }
          title={
            inGraph ? (
              <DialogueTitleField
                nodeId={node.id}
                readOnly={readOnly}
                fallbackText={titleFallback.text}
                placeholder={titleFallback.placeholder}
                emptyReadOnly={titleFallback.placeholder}
                style={headerFieldStyle}
                onEditingChange={(editing) => onFieldEditingChange('title', editing)}
              />
            ) : (
              title
            )
          }
        />
        {several && (
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '5px 14px', marginTop: 5 }}>
            <OptionsNav nodeId={node.id} reply={options} variant="script" />
            <CompareLink count={options.options.length} onCompare={() => setComparing(true)} />
          </div>
        )}
      </div>
      <div style={{ margin: '0 0 14px' }}>
        <GeneratedTintContext.Provider value={generated !== null && Boolean(line) && generated.line === line}>
        <DialogueLineField
          nodeId={node.id}
          readOnly={readOnly}
          variant="script"
          label={`Réplique de ${speaker || 'locuteur à préciser'}`}
          acceptEditRequest
          onEditingChange={(editing) => onFieldEditingChange('line', editing)}
        />
        </GeneratedTintContext.Provider>
      </div>
      <NodeDiagnosticMarks nodeId={node.id} readOnly={readOnly} />
      {unfolded && generated !== null && <OptionsLegend />}
      {choices.length > 0 && stepIndex !== null ? (
        <ScriptResponses
          nodeId={node.id}
          readOnly={readOnly}
          onEditingChange={onFieldEditingChange}
          choices={choices}
          step={step}
          playerName={playerName}
          onFollow={(choiceIndex, outcome) => onFollow(stepIndex, choiceIndex, outcome)}
          onAdd={canAdd ? addChoice : undefined}
          addButtonRef={addButtonRef}
          onRemove={readOnly ? undefined : removeAndRefocus}
          nextSpeakerOf={speakerOf ? (choice) => choiceNextSpeaker(choice, speaker, speakerOf) : undefined}
        />
      ) : (
        <div style={{ margin: '20px 0 34px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 20 }}>
            <p style={{ ...monoText(), margin: 0, color: redesignText.label }}>AUCUNE RÉPONSE</p>
            {!readOnly && inGraph && (
              <NextLinkButton
                nodeId={node.id}
                showTarget
                style={{ ...monoText(), minHeight: rowTargetSize(touch), color: redesignText.secondary }}
              />
            )}
          </div>
          {canAdd && (
            <button
              ref={addButtonRef}
              type="button"
              data-testid="script-add-choice"
              {...chainStopProps}
              onClick={addChoice}
              style={{
                ...scriptAddChoiceButtonStyle,
                marginTop: 9,
                paddingLeft: 0,
                ...(phone ? { height: SCENE_TOUCH_TARGET_PX } : {}),
              }}
            >
              + Réponse
            </button>
          )}
        </div>
      )}
      {options &&
        (options.folded ? (
          <FoldedOptions nodeId={node.id} reply={options} />
        ) : (
          <div style={{ margin: '-14px 0 34px' }}>
            <OptionsActions nodeId={node.id} reply={options} variant="script" />
          </div>
        ))}
      {comparing && unfolded && (
        <OptionsCompareDialog nodeId={node.id} reply={options} onClose={() => setComparing(false)} />
      )}
      {!isGuest && !options && generated && node.status === 'pending' && (
        <p data-testid="script-generated-cost" style={{ ...monoText(10, '0.05em'), margin: '-20px 0 34px', color: redesignText.muted }}>
          {generatedCostLabel(generated)}
        </p>
      )}
    </>
  )
  return (
    <FieldChainContext.Provider value={chainHost}>
    <article
      ref={setArticle}
      data-block={node.id}
      aria-labelledby={headingId}
      onClickCapture={(event) => {
        if (!onOpenInGraph || !(event.ctrlKey || event.metaKey)) return
        if ((event.target as Element).closest('button')) return
        // Avant la marge de la réponse, qui suivrait le chemin sur le même clic.
        event.preventDefault()
        event.stopPropagation()
        onOpenInGraph(node.id)
      }}
      {...{ [FIELD_CHAIN_ATTR]: '' }}
      tabIndex={options ? -1 : undefined}
      className="dg-focus-panel"
      data-options={options ? (options.folded ? 'folded' : 'shown') : undefined}
      onKeyDown={onOptionKeys}
      onKeyDownCapture={(event) =>
        handleFieldChainKeyDown(event, {
          fromReads: false,
          onBoundary: (backwards) => onChainBoundary?.(backwards) ?? false,
        })
      }
      data-focus-dimmed={dimmed ? '' : undefined}
      style={{
        scrollMarginTop: 34,
        scrollMarginBottom: 14,
        position: 'relative',
        opacity: dimmed ? redesignDim.focusBlock : 1,
        transition: 'opacity var(--dg-motion-base, 160ms) ease-out',
        ...(margin && { display: 'grid', gridTemplateColumns: SCRIPT_MARGIN_COLUMNS, columnGap: SCRIPT_MARGIN_GAP }),
      }}
    >
      <h2 id={headingId} style={visuallyHidden}>{`Réplique ${title} de ${speaker || 'locuteur à préciser'}`}</h2>
      {reviewMargin && <ScriptReviewNotes nodeId={node.id} articleRef={ownArticleRef} readOnly={readOnly} />}
      {margin ? (
        <>
          <ScriptMarginPastille margin={margin} />
          <div style={{ minWidth: 0 }}>{content}</div>
        </>
      ) : (
        content
      )}
    </article>
    </FieldChainContext.Provider>
  )
}
