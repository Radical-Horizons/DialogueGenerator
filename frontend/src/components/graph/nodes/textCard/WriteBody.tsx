import { useContext, type CSSProperties } from 'react'
import { Handle, Position } from 'reactflow'
import { useGraphStore } from '../../../../store/graphStore'
import { redesignHairline, redesignText } from '../../../../theme/redesignTokens'
import { choiceKeyOf, maxChoicesOf } from '../../../../utils/stableChoiceId'
import { isOutcomeWritten } from '../../../../utils/textCardGraph'
import { OUTCOME_COLUMN_PX, textCardHasOutcomeColumn } from '../../../../utils/textCardLayout'
import { formatVisibilityConditionsSummary } from '../../../../utils/visibilityConditions'
import { useFocusAddAfterRemoval, useTouchDensity } from '../../../scene/choiceRowGestures'
import { useWhyState } from '../../../scene/discussion/discussionAccess'
import { WhyButton } from '../../../scene/discussion/WhyButton'
import { chainStopProps } from '../../../scene/fieldChain'
import { NextLinkButton } from '../../../scene/links/NextLinkButton'
import { LineMechanicsFooter } from '../../../scene/mechanics/LineMechanics'
import { lineFlagOf } from '../../../scene/mechanics/lineMechanicsModel'
import { useLineMechanics } from '../../../scene/mechanics/useLineMechanics'
import { SCENE_TOUCH_TARGET_PX } from '../../../scene/shell/binderStyles'
import { useChoiceGestures } from '../../../scene/useChoiceGestures'
import { TextCardCanvasHiddenContext } from '../textCardCanvasContext'
import { CardLine } from './CardLine'
import type { TextCardData } from './cardModel'
import { monoStyle, NEUTRAL_PORT, PORT_RIGHT_PX, portStyle } from './cardStyles'
import { ChoiceRow } from './ChoiceRow'
import { PendingFooter } from './PendingFooter'
import { TechnicalIdRow } from './TechnicalIdRow'

/** « SUITE → » cliquable jusqu'au bas de sa rangée, sans changer la hauteur de la carte. */
const nextButtonStyle: CSSProperties = {
  ...monoStyle,
  display: 'block',
  lineHeight: 'inherit',
  padding: '0 0 12px',
  margin: '0 0 -12px',
}
const touchNextButtonStyle: CSSProperties = { ...monoStyle, display: 'block', height: SCENE_TOUCH_TARGET_PX }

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

export function WriteBody({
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
