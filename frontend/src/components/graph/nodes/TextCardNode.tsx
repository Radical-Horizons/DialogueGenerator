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
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { useUpdateNodeInternals, type NodeProps } from 'reactflow'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useAuthStore } from '../../../store/authStore'
import { theme } from '../../../theme'
import {
  redesignAccent,
  redesignHairline,
  redesignNodeBorder,
  redesignNodeShadow,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { CardWriteSlots } from '../../scene/slot/CardWriteSlots'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { useReplyOptions, useWriteSlotStore } from '../../../store/writeSlotStore'
import { OptionsNav } from '../../scene/slot/OptionsBar'
import { choiceHasNonemptyTest, isIntendedEnd } from '../../../utils/graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from '../../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { OUTCOME_TEXT_COLORS } from '../outcomeColors'
import { useEditingFields } from '../../scene/useEditingFields'
import {
  FIELD_CHAIN_ATTR,
  FieldChainContext,
  handleFieldChainKeyDown,
  type FieldChainHost,
} from '../../scene/fieldChain'
import type { ZoomTier } from '../../../utils/zoomTiers'
import { TextCardCanvasHiddenContext, TextCardCanvasReadOnlyContext } from './textCardCanvasContext'
import { TextCardMedallion } from './textCardAmbiance'
import { moveFocusFromCard, placeCardFocus } from '../cardTabOrder'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import { TEXT_CARD_DRAG_HANDLE_CLASS, textCardWidth } from '../../../utils/textCardLayout'
import { WriteHeaderText } from './textCard/CardHeader'
import { hasWrittenFollowUp, type TextCardData } from './textCard/cardModel'
import { monoStyle } from './textCard/cardStyles'
import { EntryPort } from './textCard/EntryPort'
import { ReadBody } from './textCard/ReadBody'
import { SituateBody } from './textCard/SituateBody'
import { WriteBody } from './textCard/WriteBody'

/** Délai au-delà duquel une carte lâche le palier « écrire » d'une demande qu'aucun champ n'a servie. */
const EDIT_REQUEST_HOLD_MS = 1000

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
