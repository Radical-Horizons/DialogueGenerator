/**
 * Carte de réplique de 360 px de la vue Graphe d'une scène (stories 20.2, 20.7 ; boards
 * `Carte` et `Paliers`). Trois paliers de zoom : écrire (réplique bornée à 12 lignes avec
 * fondu « LIRE TOUT », réponses entières, un port par réponse, pied d'une carte à valider),
 * lire (la réplique sur toute la place réservée à la carte, une ligne par réponse) et situer
 * (titre s'il y en a un, puis la première phrase). Les 4 issues d'un test sont des sorties de la
 * réponse (story 20.8) : une ligne et un port chacune au palier « écrire », un port commun ensuite.
 * Elles forment une colonne à droite du texte de la réponse, première issue sur sa première ligne ;
 * la carte s'élargit de cette colonne dès qu'une réponse porte un test (`textCardWidth`).
 *
 * Seul l'en-tête se glisse (`dragHandle` posé par le canvas). Au palier « écrire », un clic dans
 * la réplique (story 18.5b), dans le texte d'une réponse (story 18.6), sur le locuteur ou le titre
 * (story 18.7, sans déplacement : un glisser parti de là bouge la carte) sélectionne la carte et y
 * monte le champ d'écriture, sauf quand plusieurs cartes étaient sélectionnées ; l'en-tête dit
 * alors « EN ÉCRITURE ». Au même palier, « + Réponse » sous la liste et, au survol ou au focus
 * d'une réponse, son bouton de suppression (story 18.6, lot B).
 *
 * Au clavier (story 18.9), la carte est un widget composite : un seul arrêt de TAB (le nœud React
 * Flow), ENTRÉE ou ESPACE y entrent (canvas), TAB circule dans la chaîne de ses champs et boutons
 * (`fieldChain`), ÉCHAP rend le focus à la carte. Une carte qui a un champ ouvert ou une demande
 * d'édition en attente reste au palier « écrire », quel que soit le zoom (board `Paliers`).
 */
import {
  memo,
  useCallback,
  useContext,
  useMemo,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from 'react'
import { Handle, Position, useUpdateNodeInternals, type NodeProps } from 'reactflow'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useAuthStore } from '../../../store/authStore'
import { theme } from '../../../theme'
import {
  redesignAccent,
  redesignFont,
  redesignGraphEdge,
  redesignHairline,
  redesignNodeBorder,
  redesignNodeShadow,
  redesignRadius,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { DialogueLineText, Tinted } from '../../shared/DialogueLineText'
import { GeneratedTintContext } from '../../shared/generatedTint'
import { CardWriteSlots } from '../../scene/slot/CardWriteSlots'
import { openCardWriteSlot } from '../../scene/slot/slotModel'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import {
  generatedCostLabel,
  sourceOfNode,
  useGeneratedProvenance,
  useReplyOptions,
  useWriteSlotStore,
} from '../../../store/writeSlotStore'
import { OptionsActions, OptionsNav } from '../../scene/slot/OptionsBar'
import { RedoInstructionsButton, RedoInstructionsField, RedoRefusal } from '../../scene/slot/RedoInstructions'
import {
  useRedoEstimate,
  useRedoInstructions,
  type RedoInstructionsState,
} from '../../scene/slot/useRedoInstructions'
import { CARD_ACTIONS_GAP, cardActionButton } from '../../scene/slot/slotStyles'
import { DialogueLineField } from '../../scene/DialogueLineField'
import { DiagnosticMeta } from '../../scene/DiagnosticMark'
import {
  selectNodeDiagnostic,
  useChoiceDiagnostics,
  useSceneDiagnosticsStore,
} from '../../../store/sceneDiagnosticsStore'
import { DialogueChoiceField } from '../../scene/DialogueChoiceField'
import { DialogueSpeakerField } from '../../scene/DialogueSpeakerField'
import { DialogueTitleField } from '../../scene/DialogueTitleField'
import { choicePortId, outcomePortId } from '../../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, INTENDED_END_LABEL, isIntendedEnd } from '../../../utils/graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG, type TestOutcomeHandle } from '../../../utils/graphEdgeBuilders'
import { choiceKeyOf, maxChoicesOf } from '../../../utils/stableChoiceId'
import { isOutcomeWritten } from '../../../utils/textCardGraph'
import { OUTCOME_TEXT_COLORS } from '../outcomeColors'
import { useEditingFields } from '../../scene/useEditingFields'
import { useChoiceGestures } from '../../scene/useChoiceGestures'
import { IntendedEndChip } from '../../scene/intendedEnd'
import { MechanicChips } from '../../scene/mechanics/MechanicChips'
import { NextLinkButton } from '../../scene/links/NextLinkButton'
import {
  addMechanicChipStyle,
  touchAddMechanicChipStyle,
  touchMechanicChipStyle,
} from '../../scene/mechanics/mechanicChipsModel'
import { SCENE_TOUCH_TARGET_PX } from '../../scene/shell/binderStyles'
import { LineMechanicsFooter } from '../../scene/mechanics/LineMechanics'
import { lineConditionChipStyle, useLineMechanics, type LineMechanicsControls } from '../../scene/mechanics/useLineMechanics'
import { LINE_MECHANICS_ANCHOR, lineFlagOf } from '../../scene/mechanics/lineMechanicsModel'
import { useGddStaleIndicator } from '../../../hooks/useGddStaleIndicator'
import {
  chainStopProps,
  FIELD_CHAIN_ATTR,
  FieldChainContext,
  handleFieldChainKeyDown,
  type FieldChainHost,
} from '../../scene/fieldChain'
import type { ZoomTier } from '../../../utils/zoomTiers'
import {
  intendedEndButtonStyle,
  removeChoiceButtonStyle,
  rowTargetSize,
  setIntendedEnd,
  useFocusAddAfterRemoval,
  useRowReveal,
  useTouchDensity,
} from '../../scene/choiceRowGestures'
import { TextCardCanvasHiddenContext, TextCardCanvasReadOnlyContext } from './textCardCanvasContext'
import { TextCardMedallion } from './textCardAmbiance'
import { WhyButton } from '../../scene/discussion/WhyButton'
import { useWhyState } from '../../scene/discussion/discussionAccess'
import { moveFocusFromCard, placeCardFocus } from '../cardTabOrder'
import type { RegenerationEntry } from '../../../types/graph'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import {
  estimateTextCardLineCount,
  firstSentence,
  OUTCOME_COLUMN_PX,
  OUTCOME_COLUMN_TOP_PX,
  OUTCOME_GAP_PX,
  OUTCOME_ROW_PX,
  READ_CHOICE_ROW_PX,
  READ_LINE_PX,
  readTierLineCount,
  SITUATE_LINE_PX,
  SITUATE_TITLE_ROW_PX,
  situateTierLineCount,
  TEXT_CARD_DRAG_HANDLE_CLASS,
  TEXT_CARD_LINE_PX,
  TEXT_CARD_MAX_LINES,
  textCardHasOutcomeColumn,
  textCardWidth,
  displayedChoiceText,
  mechanicChipItems,
  type TextCardChoice,
} from '../../../utils/textCardLayout'

interface TextCardData {
  id: string
  speaker?: string
  title?: string
  line?: string
  choices?: TextCardChoice[]
  nextNode?: string
  status?: 'pending' | 'accepted'
  visibilityConditions?: VisibilityConditionsBlock
  lastGenerationInstructions?: string
  regenerationHistory?: RegenerationEntry[]
  validationErrors?: Array<{ message: string }>
  validationWarnings?: Array<{ message: string }>
  /** Posés par le canvas : issues qui mènent ici depuis la colonne d'avant, suites vers rien. */
  incomingOutcomes?: TestOutcomeHandle[]
  absentTargets?: string[]
  tag?: string
  consequences?: { flag?: string; description?: string }
  contextGddContentFingerprint?: unknown
  gddContextSelectionsSnapshot?: unknown
  [key: string]: unknown
}

const MAX_TEXT_HEIGHT_PX = Math.ceil(TEXT_CARD_MAX_LINES * TEXT_CARD_LINE_PX)
/** Boîte du champ (board `Carte`, l. 35) : 8 + 9 px autour des 12 lignes, en lecture comme en écriture. */
const MAX_FIELD_HEIGHT_PX = MAX_TEXT_HEIGHT_PX + 17
/** Fondu sur la dernière ligne visible d'une réplique bornée (board `Carte`). */
const READ_ALL_FADE_PX = 46

const monoStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.secondary,
}

/** « SUITE → » cliquable jusqu'au bas de sa rangée, sans changer la hauteur de la carte. */
const nextButtonStyle: CSSProperties = {
  ...monoStyle,
  display: 'block',
  lineHeight: 'inherit',
  padding: '0 0 12px',
  margin: '0 0 -12px',
}
const touchNextButtonStyle: CSSProperties = { ...monoStyle, display: 'block', height: SCENE_TOUCH_TARGET_PX }

const warningMonoStyle: CSSProperties = {
  ...monoStyle,
  fontStyle: 'normal',
  color: redesignState.pending,
}

/**
 * « ▲ RÉPLIQUE VIDE » de la carte ; en rouge, point compris, quand les diagnostics de la scène en
 * font une erreur (story 20.14), même libellé que le popover Santé.
 */
function EmptyLineMark({ nodeId, testId, style }: { nodeId: string; testId?: string; style?: CSSProperties }) {
  const diagnostic = useSceneDiagnosticsStore(selectNodeDiagnostic(nodeId))
  return (
    <span data-testid={testId} style={{ ...warningMonoStyle, ...style }}>
      {diagnostic?.kind === 'empty-line' ? (
        <DiagnosticMeta diagnostic={diagnostic} style={{ fontSize: 'inherit', letterSpacing: 'inherit' }} />
      ) : (
        '▲ RÉPLIQUE VIDE'
      )}
    </span>
  )
}

const lineStyle: CSSProperties = {
  fontFamily: redesignFont.serif,
  fontSize: '16px',
  lineHeight: `${TEXT_CARD_LINE_PX}px`,
  color: redesignText.dialogue,
  overflowWrap: 'break-word',
}

const portStyle = (color: string, dashed: boolean): CSSProperties => ({
  width: 10,
  height: 10,
  minWidth: 10,
  minHeight: 10,
  background: redesignSurface.canvas,
  border: `1.5px ${dashed ? 'dashed' : 'solid'} ${color}`,
  boxSizing: 'border-box',
})

const NEUTRAL_PORT = redesignGraphEdge.port
/** Port d'une issue à écrire (board `Graphe`). */
const OPEN_OUTCOME_PORT = redesignGraphEdge.portOpen
/** Décalage des ports de sortie : centrés sur le bord de la carte (board `Graphe`). */
const PORT_RIGHT_PX = -6
const CHOICE_PADDING_RIGHT_PX = 18
/** Écart entre les colonnes d'une réponse (numéro, texte, issues). */
const CHOICE_COLUMN_GAP_PX = 9

const writtenOutcomesOf = (choice: TextCardChoice, absentTargets: readonly string[] | undefined) =>
  TEST_RESULT_EDGE_CONFIG.filter(({ field }) => isOutcomeWritten(choice[field], absentTargets))

/**
 * « À ÉCRIRE » ouvre l'emplacement à écrire (`openCardWriteSlot`, story 20.11) : celui de la
 * réponse sans test, de la ligne d'issue, ou le groupe des issues vides (« 4 ISSUES », lot D).
 * Texte seul pour qui ne peut pas écrire.
 */
function ToWrite({
  nodeId,
  choiceIndex,
  outcome,
  label,
  readOnly,
  style,
}: {
  nodeId: string
  choiceIndex: number
  /** Issue seule à écrire (ligne d'issue, story 20.8 lot B) ; absente : toutes les issues vides. */
  outcome?: TestOutcomeHandle
  label: string
  readOnly: boolean
  style?: CSSProperties
}) {
  if (readOnly) {
    return (
      <span data-testid="text-card-to-write" style={style}>
        À ÉCRIRE
      </span>
    )
  }
  return (
    <button
      type="button"
      className="nodrag nopan"
      data-testid="text-card-to-write"
      tabIndex={-1}
      {...chainStopProps}
      aria-label={label}
      title={label}
      onClick={(event) => {
        event.stopPropagation()
        openCardWriteSlot(nodeId, choiceIndex, outcome ?? null)
      }}
      onKeyDown={stopPropagation}
      style={{
        flex: 'none',
        padding: 0,
        border: 'none',
        background: 'transparent',
        font: 'inherit',
        letterSpacing: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        ...style,
      }}
    >
      À ÉCRIRE
    </button>
  )
}

const outcomeRowStyle: CSSProperties = {
  ...monoStyle,
  position: 'relative',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'flex-end',
  gap: 7,
  height: OUTCOME_ROW_PX,
  lineHeight: `${OUTCOME_ROW_PX}px`,
}

/** Port d'une ligne d'issue : la ligne s'arrête au retrait de la réponse, le port au bord de la carte. */
const outcomePortStyle = (color: string, dashed: boolean): CSSProperties => ({
  ...portStyle(color, dashed),
  right: PORT_RIGHT_PX - CHOICE_PADDING_RIGHT_PX,
})

/**
 * Issues d'une réponse testée : 4 lignes, ou une seule tant que rien n'est écrit. Colonne à droite
 * du texte, la première ligne à hauteur de la première ligne de la réponse (2026-12-17).
 */
function OutcomeRows({
  nodeId,
  choice,
  index,
  choiceName,
  absentTargets,
  readOnly,
}: {
  nodeId: string
  choice: TextCardChoice
  index: number
  choiceName: string
  absentTargets: readonly string[] | undefined
  readOnly: boolean
}) {
  const key = choiceKeyOf(choice, index)
  const written = writtenOutcomesOf(choice, absentTargets)
  const num = String(index + 1).padStart(2, '0')
  if (written.length === 0) {
    return (
      <div
        data-testid="text-card-outcomes-empty"
        style={{ ...outcomeRowStyle, gap: 0, whiteSpace: 'pre' }}
      >
        {'4 ISSUES · '}
        <ToWrite
          nodeId={nodeId}
          choiceIndex={index}
          readOnly={readOnly}
          label={`Écrire les 4 issues de la réponse ${num}`}
        />
        <Handle
          type="source"
          position={Position.Right}
          id={choicePortId(key)}
          role="img"
          title={choiceName}
          aria-label={`4 issues à écrire : ${choiceName}`}
          isConnectable={!readOnly}
          style={outcomePortStyle(OPEN_OUTCOME_PORT, true)}
        />
      </div>
    )
  }
  return (
    <ul
      aria-label={`Issues de la réponse ${num}`}
      style={{
        listStyle: 'none',
        display: 'flex',
        flexDirection: 'column',
        gap: OUTCOME_GAP_PX,
        margin: 0,
        padding: 0,
      }}
    >
      {TEST_RESULT_EDGE_CONFIG.map((outcome) => {
        const isOutcomeFilled = written.includes(outcome)
        return (
          <li
            key={outcome.handleId}
            data-testid="text-card-outcome"
            data-outcome={outcome.handleId}
            data-written={isOutcomeFilled}
            style={outcomeRowStyle}
          >
            {!isOutcomeFilled && (
              <ToWrite
                nodeId={nodeId}
                choiceIndex={index}
                outcome={outcome.handleId}
                readOnly={readOnly}
                label={`Écrire l’issue ${outcome.label} de la réponse ${num}`}
                style={{ color: redesignText.muted }}
              />
            )}
            <span style={{ color: OUTCOME_TEXT_COLORS[outcome.handleId] }}>{outcome.shortLabel}</span>
            <Handle
              type="source"
              position={Position.Right}
              id={outcomePortId(key, outcome.handleId)}
              role="img"
              title={outcome.label}
              aria-label={`${outcome.label} : ${choiceName}`}
              isConnectable={!readOnly}
              style={outcomePortStyle(isOutcomeFilled ? outcome.color : OPEN_OUTCOME_PORT, !isOutcomeFilled)}
            />
          </li>
        )
      })}
    </ul>
  )
}

/** Port d'entrée ; « ? » dès qu'une condition de visibilité existe (board `Carte`, zone 2). */
function EntryPort({ condition, readOnly }: { condition: string; readOnly: boolean }) {
  if (!condition) {
    return (
      <Handle
        type="target"
        position={Position.Left}
        isConnectable={!readOnly}
        style={{ ...portStyle(NEUTRAL_PORT, false), top: 15 }}
      />
    )
  }
  const label = `Entrée sous condition : ${condition}`
  return (
    <Handle
      type="target"
      position={Position.Left}
      isConnectable={!readOnly}
      role="img"
      aria-label={label}
      title={label}
      data-testid="text-card-conditional-entry"
      style={{
        ...portStyle(NEUTRAL_PORT, false),
        width: 16,
        height: 16,
        minWidth: 16,
        minHeight: 16,
        top: 15,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        lineHeight: 1,
        color: redesignText.strong,
      }}
    >
      <span aria-hidden style={{ pointerEvents: 'none' }}>
        ?
      </span>
    </Handle>
  )
}

/** Délai au-delà duquel une carte lâche le palier « écrire » d'une demande qu'aucun champ n'a servie. */
const EDIT_REQUEST_HOLD_MS = 1000

/**
 * Un clic n'écrit que si au plus une carte était sélectionnée (elle ou une autre : passer d'une
 * carte à l'autre reste un seul clic, D1) ; jamais pendant une multi-sélection.
 */
const atMostOneCardSelected = () => useGraphStore.getState().selectedNodeIds.length <= 1

/**
 * Réplique bornée à 12 lignes, dans le champ d'écriture (story 18.5b) ; au-delà, fondu et
 * « LIRE TOUT » tant que la carte n'est pas sélectionnée, et la molette zoome.
 */
function CardLine({
  nodeId,
  line,
  speaker,
  selected,
  readOnly,
  technical,
  onEditingChange,
}: {
  nodeId: string
  line: string
  speaker: string
  selected: boolean
  readOnly: boolean
  /** Lentille Technique : 2 lignes sans mise en forme, sans fondu (story 20.9 lot B). */
  technical: boolean
  onEditingChange: (editing: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const canvasHidden = useContext(TextCardCanvasHiddenContext)
  const [editing, setEditing] = useState(false)
  const [overflowing, setOverflowing] = useState(
    () => estimateTextCardLineCount(line) > TEXT_CARD_MAX_LINES
  )

  useLayoutEffect(() => {
    const read = ref.current?.querySelector<HTMLElement>('[data-testid="dialogue-line-read"]')
    if (!read) return
    // Sans mise en page (tests), l'estimation de la disposition fait foi.
    setOverflowing(
      read.clientHeight > 0
        ? read.scrollHeight > read.clientHeight + 1
        : estimateTextCardLineCount(line) > TEXT_CARD_MAX_LINES
    )
  }, [line, selected, editing])

  const generated = useGeneratedProvenance(nodeId)
  if (readOnly && !line.trim()) {
    return (
      <EmptyLineMark nodeId={nodeId} testId="text-card-empty-line" />
    )
  }
  return (
    <GeneratedTintContext.Provider value={generated !== null && Boolean(line) && generated.line === line}>
    <div ref={ref} data-testid="text-card-line" style={{ position: 'relative' }}>
      <DialogueLineField
        nodeId={nodeId}
        readOnly={readOnly}
        label={`Réplique de ${speaker}`}
        variant={technical ? 'cardTech' : 'card'}
        maxHeight={MAX_FIELD_HEIGHT_PX}
        readScrollable={selected && !technical}
        canStartEditing={atMostOneCardSelected}
        acceptEditRequest={!canvasHidden}
        onEditingChange={(next) => {
          setEditing(next)
          onEditingChange(next)
        }}
      />
      {overflowing && !selected && !editing && !technical && (
        <div
          data-testid="text-card-read-all"
          aria-hidden
          style={{
            position: 'absolute',
            left: -6,
            right: -6,
            bottom: 0,
            height: READ_ALL_FADE_PX,
            display: 'flex',
            alignItems: 'flex-end',
            padding: '0 9px 9px',
            boxSizing: 'border-box',
            background: `linear-gradient(to bottom, transparent, ${redesignSurface.node} 78%)`,
            pointerEvents: 'none',
          }}
        >
          <span style={monoStyle}>▾ LIRE TOUT · CLIC</span>
        </div>
      )}
    </div>
    </GeneratedTintContext.Provider>
  )
}

/** Champ « Consigne » du pied sans options, seul à suivre le graphe pour chiffrer : un lot laisse cent pieds fermés. */
function PendingRedoField({
  nodeId,
  state,
  touch,
  regenerate,
  onEditingChange,
}: {
  nodeId: string
  state: RedoInstructionsState
  touch: boolean
  regenerate: (expectedTokens: number | null) => void
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const estimate = useRedoEstimate(nodeId, sourceOfNode(nodeId), state.value ?? '', true)
  return (
    <RedoInstructionsField
      state={state}
      card
      tall={touch}
      submit={() => regenerate(estimate.result?.completion_tokens ?? null)}
      submitLabel="RÉGÉNÉRER"
      costEur={estimate.result?.estimated_cost_eur}
      onEditingChange={onEditingChange}
    />
  )
}

/**
 * Pied d'une carte à valider (board `Carte`, zone 8 ; board `Gestes` 03 avec des options) : Garder,
 * Régénérer (ou Réessayer et Variante), Rejeter, coût réel. Régénérer fait du texte courant
 * l'option 1 et écrit une variante (story 20.11 lot C) : plus de `nodes/{id}/regenerate` ici.
 * « Consigne » ouvre le champ que Régénérer envoie ; fermé, le pied garde sa hauteur.
 */
function PendingFooter({
  data,
  onEditingChange,
}: {
  data: TextCardData
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const generated = useGeneratedProvenance(data.id)
  const reply = useReplyOptions(data.id)
  const [busy, setBusy] = useState(false)
  const touch = useTouchDensity()
  const buttonStyle = cardActionButton(touch)
  const redo = useRedoInstructions(data.id)

  const perform = async (action: (nodeId: string) => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    try {
      await action(data.id)
    } catch (error) {
      console.error('Action sur la carte à valider :', error)
    } finally {
      setBusy(false)
    }
  }
  const run = (action: (nodeId: string) => Promise<unknown>) => (event: MouseEvent) => {
    event.stopPropagation()
    void perform(action)
  }

  const footerStyle: CSSProperties = {
    padding: '9px 14px',
    borderTop: `1px solid ${redesignHairline.standard}`,
  }
  if (reply) {
    return (
      <div data-testid="text-card-pending-actions" className="nodrag" style={footerStyle}>
        <OptionsActions nodeId={data.id} reply={reply} variant="card" onEditingChange={onEditingChange} />
      </div>
    )
  }
  return (
    <div
      data-testid="text-card-pending-actions"
      className="nodrag"
      style={{ ...footerStyle, display: 'flex', flexDirection: 'column', gap: 9 }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: CARD_ACTIONS_GAP }}>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          onClick={run((nodeId) => useWriteSlotStore.getState().keepOption(nodeId))}
          style={buttonStyle}
        >
          Garder
        </button>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          data-testid="text-card-regenerate"
          onClick={run((nodeId) => useWriteSlotStore.getState().regenerate(nodeId))}
          style={buttonStyle}
        >
          Régénérer
        </button>
        <button
          type="button"
          tabIndex={-1}
          {...chainStopProps}
          disabled={busy}
          onClick={run((nodeId) => useWriteSlotStore.getState().rejectOption(nodeId))}
          style={buttonStyle}
        >
          Rejeter
        </button>
        <RedoInstructionsButton state={redo} card disabled={busy} style={buttonStyle} />
        {generated && (
          <span
            data-testid="text-card-generated-cost"
            style={{ ...monoStyle, marginLeft: 'auto', letterSpacing: '0.05em', whiteSpace: 'nowrap' }}
          >
            {generatedCostLabel(generated)}
          </span>
        )}
      </div>
      {redo.value !== null && (
        <PendingRedoField
          nodeId={data.id}
          state={redo}
          touch={touch}
          onEditingChange={onEditingChange}
          regenerate={(expectedTokens) =>
            void perform((nodeId) => useWriteSlotStore.getState().regenerate(nodeId, { expectedTokens }))
          }
        />
      )}
      <RedoRefusal state={redo} />
    </div>
  )
}

const stopPropagation = (event: SyntheticEvent) => event.stopPropagation()

/**
 * Pied d'écriture de la carte : « + Réponse » et « Pourquoi ? » (story 20.21), une rangée de 30 px,
 * 44 au doigt (story 20.18 lot B).
 */
const footRowStyle = (height: number): CSSProperties => ({ display: 'flex', height })

const footCellStyle: CSSProperties = {
  height: 30,
  boxSizing: 'border-box',
  display: 'flex',
  alignItems: 'center',
  borderTop: `1px solid ${redesignHairline.standard}`,
}

/** « + Réponse » (board `Carte`) : 30 px sous la liste, aligné sur le texte des réponses. */
const addChoiceButtonStyle: CSSProperties = {
  display: 'block',
  flex: 1,
  minWidth: 0,
  height: 30,
  padding: '0 14px 0 45px',
  border: 'none',
  borderTop: `1px solid ${redesignHairline.standard}`,
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  fontSize: '12.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
}

/**
 * Bouton de suppression d'une réponse, à la place du numéro tant qu'il est montré. Au doigt
 * (story 20.18 lot B), toujours montré : 44 px, dans sa colonne après le texte, le numéro reste.
 */
const cardRemoveChoiceButtonStyle = (shown: boolean, touch: boolean): CSSProperties =>
  touch
    ? {
        ...removeChoiceButtonStyle(shown, SCENE_TOUCH_TARGET_PX),
        gridColumn: 3,
        gridRow: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: redesignSurface.node,
      }
    : {
        ...removeChoiceButtonStyle(shown),
        position: 'absolute',
        left: 12,
        top: 7,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: redesignSurface.node,
      }

/** Puce mécanique d'une réponse (board `Carte`, zone 5 ; « ■ FIN » du board `Graphe`). */
const cardChipStyle: CSSProperties = {
  ...monoStyle,
  fontSize: '10.5px',
  height: 24,
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 9px',
  borderRadius: redesignRadius.chip,
  border: `1px solid ${redesignHairline.chip}`,
  background: 'transparent',
  color: redesignText.muted,
  textTransform: 'uppercase',
}

const hiddenPortStyle: CSSProperties = { opacity: 0, pointerEvents: 'none' }

/**
 * « ■ Fin » : au survol, en haut à droite de la réponse, par-dessus son texte ; au doigt (story
 * 20.18 lot B), toujours montré, à 44 px dans la rangée des puces.
 */
function IntendedEndButton({
  nodeId,
  choiceKey,
  num,
  shown,
  touch,
}: {
  nodeId: string
  choiceKey: string
  num: string
  shown: boolean
  touch: boolean
}) {
  const size = rowTargetSize(touch)
  return (
    <button
      type="button"
      className="nodrag nopan"
      data-testid="text-card-intended-end"
      {...chainStopProps}
      tabIndex={-1}
      aria-label={`Terminer la scène sur la réponse ${num}`}
      title={`Terminer la scène sur la réponse ${num}`}
      onClick={() => setIntendedEnd(nodeId, choiceKey, true)}
      onKeyDown={stopPropagation}
      style={
        touch
          ? { ...intendedEndButtonStyle(shown, size), background: 'transparent' }
          : { ...intendedEndButtonStyle(shown, size), position: 'absolute', right: 12, top: 7, background: redesignSurface.node }
      }
    >
      ■ Fin
    </button>
  )
}

/** Le texte d'une réponse s'écrit sur place (story 18.6) ; vide, il porte « ▲ RÉPONSE VIDE ». */
function ChoiceRow({
  nodeId,
  choice,
  index,
  absentTargets,
  readOnly,
  technical,
  outcomeColumn,
  onEditingChange,
  onRemove,
}: {
  nodeId: string
  choice: TextCardChoice
  index: number
  absentTargets: readonly string[] | undefined
  readOnly: boolean
  /** Lentille Technique : une ligne, puces « Cond. » et « Effets » en plus (story 20.9 lot B). */
  technical: boolean
  /**
   * La carte porte une réponse testée : chaque réponse réserve la colonne des issues, pour que tous
   * les textes gardent la même largeur (celle d'une carte de 360 px).
   */
  outcomeColumn: boolean
  onEditingChange: (field: string, editing: boolean) => void
  /** Absent : pas de suppression (lecture seule, multi-sélection). */
  onRemove?: (choiceKey: string) => void
}) {
  const key = choiceKeyOf(choice, index)
  const displayed = displayedChoiceText(choice)
  const tested = choiceHasNonemptyTest(choice)
  const intendedEnd = isIntendedEnd(choice)
  const emptyId = useId()
  const canvasHidden = useContext(TextCardCanvasHiddenContext)
  const removable = onRemove !== undefined
  // « ■ Fin » : réponse sans test et sans suite, mêmes gestes que la suppression.
  const canEnd = removable && !tested && !intendedEnd && !hasWrittenFollowUp(choice, absentTargets)
  const { shown, rowProps } = useRowReveal(removable)
  // Densité tactile (story 20.18 lot B) : × dans sa colonne, « ■ Fin » avec les puces, 44 px.
  const touch = useTouchDensity() && removable
  const chipsEditable = !readOnly && removable
  const chipStyle = touch && chipsEditable ? touchMechanicChipStyle(cardChipStyle) : cardChipStyle
  const num = String(index + 1).padStart(2, '0')
  const generated = useGeneratedProvenance(nodeId)
  const tinted = generated !== null && Boolean(choice.text) && generated.choices[key] === choice.text
  // Diagnostics continus (story 20.14) : la même marque que dans le Script.
  const diagnostic = useChoiceDiagnostics(nodeId)(key)
  return (
    <li
      data-testid="text-card-choice"
      {...rowProps}
      style={{
        position: 'relative',
        display: 'grid',
        // Au doigt, la colonne du × se glisse avant celle des issues : leurs ports restent au bord.
        gridTemplateColumns: `22px minmax(0, 1fr)${touch ? ` ${SCENE_TOUCH_TARGET_PX}px` : ''}${
          outcomeColumn ? ` ${OUTCOME_COLUMN_PX - CHOICE_COLUMN_GAP_PX}px` : ''
        }`,
        columnGap: CHOICE_COLUMN_GAP_PX,
        alignItems: 'start',
        padding: `9px ${CHOICE_PADDING_RIGHT_PX}px 10px 14px`,
        borderTop: `1px solid ${redesignHairline.standard}`,
      }}
    >
      <span style={{ ...monoStyle, fontSize: '11px', lineHeight: '20px', color: redesignText.muted }}>
        {num}
      </span>
      <div style={{ minWidth: 0 }}>
        <div data-testid="text-card-choice-text" style={{ display: 'flex', alignItems: 'flex-start', gap: 9 }}>
          <div style={{ flex: 1, minWidth: 0, color: redesignText.body }}>
            <GeneratedTintContext.Provider value={tinted}>
            <DialogueChoiceField
              nodeId={nodeId}
              choiceKey={key}
              readOnly={readOnly}
              variant={technical ? 'cardTech' : 'card'}
              label={`Réponse ${String(index + 1).padStart(2, '0')}`}
              describedBy={displayed ? undefined : emptyId}
              canStartEditing={atMostOneCardSelected}
              acceptEditRequest={!canvasHidden}
              onEditingChange={(editing) => onEditingChange(`choice:${key}`, editing)}
            />
            </GeneratedTintContext.Provider>
          </div>
          {diagnostic ? (
            <span id={displayed ? undefined : emptyId} style={{ lineHeight: '20px', display: 'inline-flex' }}>
              <DiagnosticMeta diagnostic={diagnostic} />
            </span>
          ) : (
            !displayed && (
              <span
                id={emptyId}
                data-testid="text-card-empty-choice"
                style={{ ...warningMonoStyle, lineHeight: '20px', whiteSpace: 'nowrap' }}
              >
                ▲ RÉPONSE VIDE
              </span>
            )
          )}
        </div>
        {/* Sur la carte, la marque seule : sous-ligne et corrections ajouteraient une hauteur que
            `estimateTextCardHeight` ne compte pas ; elles vivent dans le Script et le popover Santé. */}
        {/* Puces et « + » (story 20.9 lot A) : arrêts de la chaîne après le texte, avant × et ■ Fin. */}
        <MechanicChips
          nodeId={nodeId}
          choiceKey={key}
          num={num}
          items={mechanicChipItems(choice, { technical })}
          readOnly={!chipsEditable}
          canAdd={Boolean(displayed)}
          active={!canvasHidden}
          chipStyle={chipStyle}
          addStyle={touch ? touchAddMechanicChipStyle : addMechanicChipStyle}
          buttonProps={{ tabIndex: -1, className: 'nodrag nopan' }}
          touch={touch}
          extra={
            intendedEnd ? (
              <IntendedEndChip
                key="intended-end"
                nodeId={nodeId}
                choiceKey={key}
                num={num}
                readOnly={!chipsEditable}
                tabIndex={-1}
                className="nodrag nopan"
                style={{ ...chipStyle, cursor: chipsEditable ? 'pointer' : 'default' }}
              />
            ) : touch && canEnd ? (
              <IntendedEndButton key="end" nodeId={nodeId} choiceKey={key} num={num} shown={shown} touch />
            ) : undefined
          }
          style={{ marginTop: touch ? 9 : 5 }}
        />
      </div>
      {tested && (
        <div
          data-testid="text-card-outcome-column"
          style={{
            marginTop: OUTCOME_COLUMN_TOP_PX,
            minWidth: 0,
            ...(touch ? { gridColumn: 4, gridRow: 1 } : null),
          }}
        >
          <OutcomeRows
            nodeId={nodeId}
            choice={choice}
            index={index}
            choiceName={displayed || `Réponse ${index + 1}`}
            absentTargets={absentTargets}
            readOnly={readOnly}
          />
        </div>
      )}
      {/* Après le texte : dans la chaîne de champs, la réponse puis ses boutons (story 18.9). */}
      {removable && (
        <button
          type="button"
          className="nodrag nopan"
          data-testid="text-card-remove-choice"
          {...chainStopProps}
          tabIndex={-1}
          aria-label={`Supprimer la réponse ${num}`}
          title={`Supprimer la réponse ${num}`}
          onClick={() => onRemove(key)}
          style={cardRemoveChoiceButtonStyle(shown, touch)}
        >
          ×
        </button>
      )}
      {canEnd && !touch && (
        <IntendedEndButton nodeId={nodeId} choiceKey={key} num={num} shown={shown} touch={false} />
      )}
      {!tested && (
        <Handle
          type="source"
          position={Position.Right}
          id={choicePortId(key)}
          role="img"
          title={displayed || undefined}
          aria-label={displayed || `Réponse ${index + 1}`}
          isConnectable={!readOnly && !intendedEnd}
          style={{
            ...portStyle(NEUTRAL_PORT, !hasWrittenFollowUp(choice, absentTargets)),
            top: 19,
            right: PORT_RIGHT_PX,
            // Fin voulue : pas de port de suite (board `Graphe`) ; gardé, invisible, pour React Flow.
            ...(intendedEnd ? hiddenPortStyle : {}),
          }}
        />
      )}
    </li>
  )
}

/**
 * Locuteur et titre du palier « écrire », écrits sur place (story 18.7). Trop longs, le titre cède
 * la place avant le nom ; en écriture, un champ qui n'a plus la place passe à la ligne au lieu
 * d'être coupé.
 */
function WriteHeaderText({
  nodeId,
  hasTitle,
  selected,
  readOnly,
  onEditingChange,
}: {
  nodeId: string
  hasTitle: boolean
  selected: boolean
  readOnly: boolean
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const { editing, onFieldEditingChange } = useEditingFields()
  const report = (field: string) => (next: boolean) => {
    onFieldEditingChange(field, next)
    onEditingChange(field, next)
  }
  return (
    <div
      data-testid="text-card-header-text"
      style={{
        flex: 1,
        minWidth: 0,
        display: 'flex',
        flexWrap: editing ? 'wrap' : 'nowrap',
        whiteSpace: 'nowrap',
        color: selected ? redesignAccent.light : undefined,
      }}
    >
      <DialogueSpeakerField
        nodeId={nodeId}
        readOnly={readOnly}
        placeholder="PNJ"
        style={{ flex: '0 1 auto', minWidth: 0 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('speaker')}
      />
      {(hasTitle || !readOnly) && (
        <span aria-hidden style={{ flex: 'none', whiteSpace: 'pre' }}>
          {' · '}
        </span>
      )}
      <DialogueTitleField
        nodeId={nodeId}
        readOnly={readOnly}
        uppercase
        style={{ flex: '0 1000 auto', minWidth: 48 }}
        canStartEditing={atMostOneCardSelected}
        onEditingChange={report('title')}
      />
    </div>
  )
}

function WriteBody({
  nodeId,
  data,
  selected,
  readOnly,
  technical,
  showPendingActions,
  onEditingChange,
}: {
  nodeId: string
  data: TextCardData
  selected: boolean
  readOnly: boolean
  technical: boolean
  showPendingActions: boolean
  onEditingChange: (field: string, editing: boolean) => void
}) {
  const choices = data.choices ?? []
  const outcomeColumn = textCardHasOutcomeColumn({ data })
  // Mêmes gardes que le champ : jamais en lecture seule ni pendant une multi-sélection.
  const multiSelected = useGraphStore((s) => s.selectedNodeIds.length > 1)
  const gestures = !readOnly && !multiSelected
  const lineMechanics = useLineMechanics(nodeId, { editable: gestures, active: technical })
  const condition = formatVisibilityConditionsSummary(data.visibilityConditions)
  const { addChoice, removeChoice } = useChoiceGestures(nodeId)
  const { addButtonRef, afterRemoval } = useFocusAddAfterRemoval()
  const removeAndRefocus = (choiceKey: string) => {
    if (removeChoice(choiceKey)) afterRemoval()
  }
  const canAdd = gestures && choices.length < maxChoicesOf(data)
  const canvasHidden = useContext(TextCardCanvasHiddenContext)
  const whyShown = useWhyState(nodeId).shown && !canvasHidden
  // Au doigt (story 20.18 lot B), « SUITE → » et « + Réponse » ont 44 px de haut.
  const touch = useTouchDensity()
  const footHeight = touch && canAdd ? SCENE_TOUCH_TARGET_PX : 30
  return (
    <>
      {technical && <TechnicalIdRow nodeId={nodeId} data={data} condition={condition} controls={lineMechanics} />}
      {/* La réplique garde la largeur de lecture d'une carte de 360 px, colonne des issues en plus. */}
      <div
        style={{
          padding: technical ? '9px 14px 10px' : '12px 14px 13px',
          ...(outcomeColumn && { paddingRight: 14 + OUTCOME_COLUMN_PX }),
        }}
      >
        <CardLine
          nodeId={nodeId}
          line={data.line ?? ''}
          speaker={data.speaker || 'PNJ'}
          selected={selected}
          readOnly={readOnly}
          technical={technical}
          onEditingChange={(editing) => onEditingChange('line', editing)}
        />
      </div>

      {choices.length > 0 && (
        <ol style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {choices.map((choice, index) => (
            <ChoiceRow
              key={choiceKeyOf(choice, index)}
              nodeId={nodeId}
              choice={choice}
              index={index}
              absentTargets={data.absentTargets}
              readOnly={readOnly}
              technical={technical}
              outcomeColumn={outcomeColumn}
              onEditingChange={onEditingChange}
              onRemove={gestures ? removeAndRefocus : undefined}
            />
          ))}
        </ol>
      )}

      {choices.length === 0 && (
        <div
          data-testid="text-card-next"
          style={{ ...monoStyle, position: 'relative', padding: touch && gestures ? '0 14px' : '0 14px 12px' }}
        >
          {gestures ? (
            <NextLinkButton
              nodeId={nodeId}
              active={!canvasHidden}
              buttonProps={{ tabIndex: -1, className: 'nodrag nopan' }}
              style={touch ? touchNextButtonStyle : nextButtonStyle}
            />
          ) : (
            'SUITE →'
          )}
          <Handle
            type="source"
            position={Position.Right}
            isConnectable={!readOnly}
            style={{ ...portStyle(NEUTRAL_PORT, !isOutcomeWritten(data.nextNode)), right: PORT_RIGHT_PX }}
          />
        </div>
      )}

      {(canAdd || whyShown) && (
        <div style={footRowStyle(footHeight)}>
          {canAdd ? (
            <button
              ref={addButtonRef}
              type="button"
              className="nodrag nopan"
              data-testid="text-card-add-choice"
              {...chainStopProps}
              tabIndex={-1}
              onClick={addChoice}
              style={{ ...addChoiceButtonStyle, height: footHeight }}
            >
              + Réponse
            </button>
          ) : (
            <span style={{ ...footCellStyle, flex: 1 }} />
          )}
          {whyShown && (
            <span style={{ ...footCellStyle, height: footHeight, flex: 'none', paddingRight: 14 }}>
              <WhyButton nodeId={nodeId} className="nodrag nopan" buttonProps={{ ...chainStopProps, tabIndex: -1 }} />
            </span>
          )}
        </div>
      )}

      {technical && <LineMechanicsFooter condition={condition} flag={lineFlagOf(data)} controls={lineMechanics} />}

      {showPendingActions && <PendingFooter data={data} onEditingChange={onEditingChange} />}
      {lineMechanics.popover}
    </>
  )
}

const technicalIdRowStyle: CSSProperties = {
  ...monoStyle,
  letterSpacing: 'normal',
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '7px 14px',
  borderBottom: `1px solid ${redesignHairline.standard}`,
  color: redesignText.muted,
  whiteSpace: 'nowrap',
}

const ellipsisStyle: CSSProperties = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }

/**
 * Rangée mono de la carte technique (board `Graphe`) : id, tag, « GDD↑ » si le contexte GDD de la
 * génération est périmé (contrôle lancé seulement ici, en vue technique), « COND. » si la réplique
 * a une condition d'entrée.
 */
function TechnicalIdRow({
  nodeId,
  data,
  condition,
  controls,
}: {
  nodeId: string
  data: TextCardData
  condition: string
  controls: LineMechanicsControls
}) {
  const { stale, checking } = useGddStaleIndicator({
    id: nodeId,
    contextGddContentFingerprint: data.contextGddContentFingerprint,
    gddContextSelectionsSnapshot: data.gddContextSelectionsSnapshot,
  })
  const tag = typeof data.tag === 'string' ? data.tag.trim() : ''
  return (
    <div data-testid="text-card-tech-ids" style={technicalIdRowStyle}>
      <span data-testid="text-card-node-id" title={nodeId} style={{ ...ellipsisStyle, flex: '0 1 auto' }}>
        {nodeId}
      </span>
      {tag && (
        <span
          data-testid="text-card-tag"
          title={`Tag : ${tag}`}
          style={{ ...ellipsisStyle, flex: '0 1000 auto', color: redesignText.secondary }}
        >
          {tag}
        </span>
      )}
      {stale && !checking && (
        <span
          data-testid="gdd-stale-badge"
          role="status"
          title="GDD mis à jour depuis la génération — régénérer le nœud pour utiliser le lore à jour."
          style={{ flex: 'none', color: redesignState.pending }}
        >
          GDD↑
        </span>
      )}
      <span aria-hidden style={{ flex: 1 }} />
      {condition &&
        controls.anchor(
          LINE_MECHANICS_ANCHOR.condition,
          'COND.',
          `Condition d'entrée : ${condition}`,
          lineConditionChipStyle
        )}
    </div>
  )
}

/** Une suite au moins est-elle écrite sous cette réponse ? */
const hasWrittenFollowUp = (choice: TextCardChoice, absentTargets: readonly string[] | undefined) =>
  choiceHasNonemptyTest(choice)
    ? writtenOutcomesOf(choice, absentTargets).length > 0
    : isOutcomeWritten(choice.targetNode, absentTargets)

/**
 * Port d'une carte réduite : mêmes identifiants qu'au palier « écrire ». Les 4 liens d'un test
 * partent du même point ; un lien qu'on en tire est celui de la réponse entière, l'issue se demande.
 */
function CompactRow({
  choice,
  index,
  readOnly,
  dashed = false,
  children,
}: {
  choice: TextCardChoice
  index: number
  readOnly: boolean
  dashed?: boolean
  children?: ReactNode
}) {
  const key = choiceKeyOf(choice, index)
  return (
    <div style={{ position: 'relative' }}>
      {children}
      {choiceHasNonemptyTest(choice) &&
        TEST_RESULT_EDGE_CONFIG.map(({ handleId }) => (
          <Handle
            key={handleId}
            type="source"
            position={Position.Right}
            id={outcomePortId(key, handleId)}
            isConnectable={false}
            style={{ ...portStyle(NEUTRAL_PORT, false), opacity: 0, pointerEvents: 'none' }}
          />
        ))}
      <Handle
        type="source"
        position={Position.Right}
        id={choicePortId(key)}
        isConnectable={!readOnly && !isIntendedEnd(choice)}
        style={{ ...portStyle(NEUTRAL_PORT, dashed), ...(isIntendedEnd(choice) ? hiddenPortStyle : {}) }}
      />
    </div>
  )
}

function ReadBody({ nodeId, data, readOnly }: { nodeId: string; data: TextCardData; readOnly: boolean }) {
  const choices = data.choices ?? []
  const lines = readTierLineCount({ data })
  const generated = useGeneratedProvenance(nodeId)
  return (
    <>
      <div style={{ padding: '10px 14px' }}>
        {data.line?.trim() ? (
          <div
            data-testid="text-card-read-line"
            data-lines={lines}
            style={{
              ...lineStyle,
              fontSize: '21px',
              lineHeight: `${READ_LINE_PX}px`,
              maxHeight: lines * READ_LINE_PX,
              overflow: 'hidden',
            }}
          >
            <GeneratedTintContext.Provider value={generated !== null && Boolean(data.line) && generated.line === data.line}>
              <DialogueLineText text={data.line} />
            </GeneratedTintContext.Provider>
          </div>
        ) : (
          <EmptyLineMark nodeId={nodeId} style={{ fontSize: '15px' }} />
        )}
      </div>
      {choices.map((choice, index) => {
        const intendedEnd = isIntendedEnd(choice)
        const toWrite = !intendedEnd && !hasWrittenFollowUp(choice, data.absentTargets)
        const toWriteName = choiceHasNonemptyTest(choice) ? 'les 4 issues' : 'la suite'
        return (
          <CompactRow
            key={choiceKeyOf(choice, index)}
            choice={choice}
            index={index}
            readOnly={readOnly}
            dashed={toWrite}
          >
            <div
              data-testid="text-card-choice"
              style={{
                height: READ_CHOICE_ROW_PX,
                boxSizing: 'border-box',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '0 14px',
                borderTop: `1px solid ${redesignHairline.standard}`,
                fontSize: '18px',
                color: redesignText.body,
                whiteSpace: 'nowrap',
              }}
            >
              <span style={{ ...monoStyle, fontSize: '15px' }}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {displayedChoiceText(choice) ? (
                  <Tinted
                    on={
                      generated !== null &&
                      Boolean(choice.text) &&
                      generated.choices[choiceKeyOf(choice, index)] === choice.text
                    }
                  >
                    {displayedChoiceText(choice)}
                  </Tinted>
                ) : (
                  <span style={{ fontStyle: 'italic', color: redesignText.muted }}>Réponse vide</span>
                )}
              </span>
              {!displayedChoiceText(choice) && (
                <span style={{ ...warningMonoStyle, fontSize: '15px' }}>▲</span>
              )}
              {intendedEnd && (
                <span data-testid="text-card-read-intended-end" style={{ ...monoStyle, fontSize: '15px' }}>
                  {INTENDED_END_LABEL}
                </span>
              )}
              {toWrite && (
                <span style={{ ...monoStyle, fontSize: '15px' }}>
                  <ToWrite
                    nodeId={nodeId}
                    choiceIndex={index}
                    readOnly={readOnly}
                    label={`Écrire ${toWriteName} de la réponse ${String(index + 1).padStart(2, '0')}`}
                  />
                </span>
              )}
            </div>
          </CompactRow>
        )
      })}
      {choices.length === 0 && (
        <Handle
          type="source"
          position={Position.Right}
          isConnectable={!readOnly}
          style={portStyle(NEUTRAL_PORT, false)}
        />
      )}
    </>
  )
}

function SituateBody({ data, readOnly }: { data: TextCardData; readOnly: boolean }) {
  const choices = data.choices ?? []
  const sentence = firstSentence(data.line ?? '')
  const title = data.title?.trim()
  const lines = situateTierLineCount({ data }, Boolean(title))
  return (
    <div style={{ padding: '10px 21px 14px' }}>
      {title && (
        <div
          style={{
            fontSize: '35px',
            lineHeight: `${SITUATE_TITLE_ROW_PX}px`,
            color: redesignText.strong,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {title}
        </div>
      )}
      {sentence ? (
        <div
          data-testid="text-card-situate-line"
          data-lines={lines}
          style={{
            fontFamily: redesignFont.serif,
            fontSize: '37px',
            lineHeight: `${SITUATE_LINE_PX}px`,
            color: redesignText.secondary,
            display: '-webkit-box',
            WebkitBoxOrient: 'vertical',
            WebkitLineClamp: lines,
            overflow: 'hidden',
          }}
        >
          {sentence}
        </div>
      ) : (
        <div style={{ ...warningMonoStyle, fontSize: '35px', lineHeight: `${SITUATE_TITLE_ROW_PX}px` }}>
          ▲ Réplique vide
        </div>
      )}
      <div style={{ position: 'absolute', top: 0, right: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly' }}>
        {choices.map((choice, index) => (
          <CompactRow key={choiceKeyOf(choice, index)} choice={choice} index={index} readOnly={readOnly}>
            <div style={{ height: 8, width: 1 }} />
          </CompactRow>
        ))}
      </div>
      {choices.length === 0 && (
        <Handle
          type="source"
          position={Position.Right}
          isConnectable={!readOnly}
          style={portStyle(NEUTRAL_PORT, false)}
        />
      )}
    </div>
  )
}

export const TextCardNode = memo(function TextCardNode({
  id,
  data,
  selected,
}: NodeProps<TextCardData>) {
  // Un sélecteur par carte : seules celles dont le palier change sont rendues à nouveau.
  const zoomTier = useGraphViewStore((s) => s.zoomTier)
  const canvasHidden = useContext(TextCardCanvasHiddenContext)
  /** Demande d'édition en attente pour cette carte : `line`, `choice:<clé>`, ou rien. */
  const editRequest = useGraphViewStore((s) =>
    s.nodeEditRequest === id
      ? 'line'
      : s.choiceEditRequest?.nodeId === id
        ? `choice:${s.choiceEditRequest.choiceKey}`
        : null
  )
  // Téléphone : la carte se lit comme pour un invité (story 20.18 lot A).
  const canvasReadOnly = useContext(TextCardCanvasReadOnlyContext)
  const signedIn = useAuthStore((s) => !!s.user && s.user.role !== 'guest')
  const canWrite = signedIn && !canvasReadOnly
  const canEditDocument = useGraphStore((s) => s.canEditDocument)
  const errors = data.validationErrors ?? []
  const warnings = data.validationWarnings ?? []
  const choiceCount = data.choices?.length ?? 0
  const condition = formatVisibilityConditionsSummary(data.visibilityConditions)
  const pending = data.status === 'pending'
  const readOnly = useSceneReadOnly() || canvasReadOnly
  // Options générées (lot C) : « ‹ n/N › » dans l'en-tête ; invité ou lecture seule, rien.
  const replyOptions = useReplyOptions(id)
  const cardOptions = canWrite && canEditDocument !== false && !readOnly ? replyOptions : null
  // Un seul état « en écriture » par carte, réplique ou réponse.
  const { editing, onFieldEditingChange, resetEditingFields } = useEditingFields()
  // La carte en écriture ne change jamais de palier (board `Paliers`, story 18.9) : un champ ouvert
  // ou une demande d'édition à servir la gardent au palier « écrire », quel que soit le zoom.
  // Le champ sert la demande (elle s'efface) avant de se dire ouvert, par un effet qui peut passer
  // après une image : la carte tient le palier entre les deux. Le délai vaut une fois par demande :
  // une demande qu'aucun champ ne sert (réponse retirée avant le montage) ne fige pas la carte.
  const [heldRequest, setHeldRequest] = useState<string | null>(null)
  const [expiredRequest, setExpiredRequest] = useState<string | null>(null)
  // Pendant le rendu : l'effacement de la demande rend la carte aussitôt, avant tout effet.
  if (expiredRequest !== null && editRequest !== expiredRequest) setExpiredRequest(null)
  const servesEditRequest =
    editRequest !== null && editRequest !== expiredRequest && !canvasHidden && !readOnly
  if (servesEditRequest && heldRequest !== editRequest) setHeldRequest(editRequest)
  useEffect(() => {
    if (heldRequest === null) return
    if (editing) {
      setHeldRequest(null)
      return
    }
    const timer = setTimeout(() => {
      setExpiredRequest(heldRequest)
      setHeldRequest(null)
    }, EDIT_REQUEST_HOLD_MS)
    return () => clearTimeout(timer)
  }, [heldRequest, editing])
  // L'emplacement ouvert par « À ÉCRIRE » se tient à côté de la carte écrite (story 20.11 lot B).
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  const slotOpen = useWriteSlotStore(
    (s) => s.graphSlot?.target.parentNodeId === id && s.graphSlot.dialogueId === dialogueId
  )
  const holdsSlot = slotOpen && !canvasHidden
  const tier: ZoomTier =
    editing || servesEditRequest || heldRequest !== null || holdsSlot ? 'write' : zoomTier
  useEffect(() => {
    if (tier !== 'write') resetEditingFields()
  }, [tier, resetEditingFields])
  const writing = editing && tier === 'write'
  const articleRef = useRef<HTMLElement>(null)
  // Lentille Technique (story 20.9 lot B) : seulement au palier « écrire », jamais canvas masqué.
  // Aux paliers « lire » et « situer », la carte reste en vue texte (décision du 2026-12-11).
  const lens = useGraphViewStore((s) => s.sceneLens)
  const technical = lens === 'technique' && tier === 'write' && !canvasHidden

  // Chaîne de champs (story 18.9) : ÉCHAP et MAJ+TAB au premier arrêt rendent le focus à la carte
  // (le nœud React Flow) ; TAB au dernier va à la carte suivante du flux (lot B), comme TAB sur la carte.
  const focusCard = useCallback(() => {
    const wrapper = articleRef.current?.closest<HTMLElement>('.react-flow__node')
    if (wrapper) placeCardFocus(wrapper)
  }, [])
  // Aucun champ pendant une multi-sélection (lasso, MAJ+clic) : le focus revient à la carte, comme à
  // la sortie d'un champ (story 18.9), et le champ se ferme par son `blur`. Abonnement tenu seulement
  // en écriture : un lasso ne re-rend aucune carte.
  useEffect(() => {
    if (!editing) return
    const leaveIfMultiple = (selectedNodeIds: string[]) => {
      if (selectedNodeIds.length <= 1) return
      const active = document.activeElement
      if (active instanceof HTMLElement && articleRef.current?.contains(active)) focusCard()
    }
    leaveIfMultiple(useGraphStore.getState().selectedNodeIds)
    return useGraphStore.subscribe((state, previous) => {
      if (state.selectedNodeIds !== previous.selectedNodeIds) leaveIfMultiple(state.selectedNodeIds)
    })
  }, [editing, focusCard])
  const chainHost = useMemo<FieldChainHost>(
    () => ({ chain: true, tabbable: false, onExit: focusCard }),
    [focusCard]
  )
  // ENTRÉE ou ESPACE sur un bouton de la carte l'active seulement : le nœud React Flow en ferait
  // aussi une bascule de sélection. RETOUR ARRIÈRE ou SUPPR sur un bouton atteint par la chaîne ne
  // supprime pas la carte (touche de suppression de React Flow, écoutée sur le document).
  const stopActivationKeys = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    if (event.key === 'Enter' || event.key === ' ') event.stopPropagation()
    if ((event.key === 'Backspace' || event.key === 'Delete') && (event.target as HTMLElement).tagName === 'BUTTON') {
      event.stopPropagation()
    }
  }
  const onChainKeyDown = (event: KeyboardEvent<HTMLElement>) =>
    handleFieldChainKeyDown(event, {
      fromReads: true,
      onEscape: focusCard,
      onBoundary: (backwards) => {
        if (!backwards) return moveFocusFromCard(id, false)
        focusCard()
        return true
      },
    })
  // Un test posé ou retiré, une première issue écrite : les ports changent sans que la carte
  // change forcément de hauteur, et React Flow ne les mesure à nouveau que sur demande.
  const updateNodeInternals = useUpdateNodeInternals()
  const ports = (data.choices ?? [])
    .map((choice, index) =>
      choiceHasNonemptyTest(choice)
        ? `${choiceKeyOf(choice, index)}:${hasWrittenFollowUp(choice, data.absentTargets) ? 4 : 1}`
        : `${choiceKeyOf(choice, index)}${isIntendedEnd(choice) ? ':fin' : ''}`
    )
    .join('|')
    // La lentille change la hauteur des réponses, donc la place de leurs ports.
    .concat(technical ? '|tech' : '')
  const measuredPortsRef = useRef(ports)
  useEffect(() => {
    if (measuredPortsRef.current === ports) return
    measuredPortsRef.current = ports
    updateNodeInternals(id)
  }, [ports, id, updateNodeInternals])

  const borderColor = errors.length
    ? theme.state.error.border
    : warnings.length
      ? theme.state.warning.color
      : redesignNodeBorder.strong

  return (
    <FieldChainContext.Provider value={chainHost}>
    <article
      ref={articleRef}
      data-testid="graph-node-content"
      data-node-type="dialogue"
      data-card="text"
      data-tier={tier}
      data-lens={technical ? 'technique' : 'texte'}
      data-status={data.status}
      {...{ [FIELD_CHAIN_ATTR]: '' }}
      onKeyDownCapture={onChainKeyDown}
      onKeyDown={stopActivationKeys}
      onContextMenu={(event) => {
        event.preventDefault()
        event.stopPropagation()
        if (!canvasReadOnly) useGraphViewStore.getState().openContextMenu(id, event.clientX, event.clientY)
      }}
      style={{
        position: 'relative',
        width: textCardWidth({ data }),
        boxSizing: 'border-box',
        background: redesignSurface.node,
        border: `1px solid ${selected ? redesignAccent.base : borderColor}`,
        borderRadius: redesignRadius.node,
        boxShadow: selected ? `0 0 0 3px ${redesignAccent.ring}, ${redesignNodeShadow}` : undefined,
        textAlign: 'left',
      }}
    >
      <EntryPort condition={condition} readOnly={readOnly} />
      <header
        data-testid="text-card-header"
        className={TEXT_CARD_DRAG_HANDLE_CLASS}
        style={{
          ...monoStyle,
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: tier === 'situate' ? '9px 14px' : '7px 11px',
          background: selected ? redesignSurface.nodeHeaderSelected : redesignSurface.nodeHeader,
          borderBottom: `1px solid ${redesignHairline.standard}`,
          borderRadius: `${redesignRadius.node - 1}px ${redesignRadius.node - 1}px 0 0`,
          letterSpacing: '0.09em',
          textTransform: 'uppercase',
          fontSize: tier === 'write' ? '10px' : '15px',
          lineHeight: tier === 'write' ? '16px' : '20px',
          cursor: canWrite ? 'grab' : 'default',
        }}
      >
        {selected && canWrite && (
          <span
            data-testid="text-card-grip"
            aria-hidden
            style={{ fontSize: '12px', lineHeight: 1, color: redesignText.secondary, letterSpacing: '-2px' }}
          >
            ⋮⋮
          </span>
        )}
        {tier === 'write' && <TextCardMedallion speaker={data.speaker} />}
        {tier === 'write' ? (
          <WriteHeaderText
            nodeId={id}
            hasTitle={Boolean(data.title?.trim())}
            selected={selected}
            readOnly={readOnly}
            onEditingChange={onFieldEditingChange}
          />
        ) : (
          <span
            style={{
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: selected ? redesignAccent.light : undefined,
            }}
          >
            {data.speaker || 'PNJ'}
          </span>
        )}
        {writing ? (
          <span data-testid="text-card-writing" style={{ letterSpacing: '0.06em', color: redesignAccent.text }}>
            EN ÉCRITURE
          </span>
        ) : (
          pending && <span style={{ letterSpacing: '0.06em', color: redesignAccent.text }}>À valider</span>
        )}
        {cardOptions && <OptionsNav nodeId={id} reply={cardOptions} variant="card" />}
        {tier === 'read' && <span>{choiceCount} RÉP.</span>}
        {tier === 'read' &&
          TEST_RESULT_EDGE_CONFIG.filter(({ handleId }) => data.incomingOutcomes?.includes(handleId)).map(
            ({ handleId, shortLabel, label }) => (
              <span
                key={handleId}
                data-testid="text-card-incoming-outcome"
                title={`Suite de l'issue : ${label}`}
                style={{
                  whiteSpace: 'nowrap',
                  color: selected ? redesignAccent.light : OUTCOME_TEXT_COLORS[handleId],
                }}
              >
                {shortLabel}
              </span>
            )
          )}
        {errors.length > 0 && (
          <span title={errors.map((e) => e.message).join('\n')} style={{ color: theme.state.error.color }}>
            ▲ {errors.length}
          </span>
        )}
        {errors.length === 0 && warnings.length > 0 && (
          <span title={warnings.map((w) => w.message).join('\n')} style={{ color: theme.state.warning.color }}>
            ▲ {warnings.length}
          </span>
        )}
      </header>

      {tier === 'write' ? (
        <WriteBody
          nodeId={id}
          data={data}
          selected={selected}
          readOnly={readOnly}
          technical={technical}
          showPendingActions={(pending || cardOptions !== null) && canWrite && canEditDocument !== false}
          onEditingChange={onFieldEditingChange}
        />
      ) : tier === 'read' ? (
        <ReadBody nodeId={id} data={data} readOnly={readOnly} />
      ) : (
        <SituateBody data={data} readOnly={readOnly} />
      )}
    </article>
    {!canvasHidden && (
      <CardWriteSlots nodeId={id} speakerColor={redesignText.label} readOnly={readOnly} onClose={focusCard} />
    )}
    </FieldChainContext.Provider>
  )
})
