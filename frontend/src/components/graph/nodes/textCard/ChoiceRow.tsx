import { useContext, useId, type CSSProperties } from 'react'
import { Handle, Position } from 'reactflow'
import { useChoiceDiagnostics } from '../../../../store/sceneDiagnosticsStore'
import { useGeneratedProvenance } from '../../../../store/writeSlotStore'
import { redesignHairline, redesignRadius, redesignSurface, redesignText } from '../../../../theme/redesignTokens'
import { choicePortId } from '../../../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, isIntendedEnd } from '../../../../utils/graphChoiceLabels'
import { choiceKeyOf } from '../../../../utils/stableChoiceId'
import {
  displayedChoiceText,
  mechanicChipItems,
  OUTCOME_COLUMN_PX,
  OUTCOME_COLUMN_TOP_PX,
  type TextCardChoice,
} from '../../../../utils/textCardLayout'
import {
  intendedEndButtonStyle,
  removeChoiceButtonStyle,
  rowTargetSize,
  setIntendedEnd,
  useRowReveal,
  useTouchDensity,
} from '../../../scene/choiceRowGestures'
import { DiagnosticMeta } from '../../../scene/DiagnosticMark'
import { DialogueChoiceField } from '../../../scene/DialogueChoiceField'
import { chainStopProps } from '../../../scene/fieldChain'
import { IntendedEndChip } from '../../../scene/intendedEnd'
import { MechanicChips } from '../../../scene/mechanics/MechanicChips'
import {
  addMechanicChipStyle,
  touchAddMechanicChipStyle,
  touchMechanicChipStyle,
} from '../../../scene/mechanics/mechanicChipsModel'
import { SCENE_TOUCH_TARGET_PX } from '../../../scene/shell/binderStyles'
import { GeneratedTintContext } from '../../../shared/generatedTint'
import { TextCardCanvasHiddenContext } from '../textCardCanvasContext'
import { atMostOneCardSelected, stopPropagation } from './cardGestures'
import { hasWrittenFollowUp } from './cardModel'
import {
  CHOICE_PADDING_RIGHT_PX,
  hiddenPortStyle,
  monoStyle,
  NEUTRAL_PORT,
  PORT_RIGHT_PX,
  portStyle,
  warningMonoStyle,
} from './cardStyles'
import { OutcomeRows } from './OutcomeRows'

/** Écart entre les colonnes d'une réponse (numéro, texte, issues). */
const CHOICE_COLUMN_GAP_PX = 9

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
export function ChoiceRow({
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
