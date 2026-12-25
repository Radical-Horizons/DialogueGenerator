import type { CSSProperties } from 'react'
import { Handle, Position } from 'reactflow'
import { redesignGraphEdge, redesignText } from '../../../../theme/redesignTokens'
import { choicePortId, outcomePortId } from '../../../../utils/choiceHandleIndex'
import { TEST_RESULT_EDGE_CONFIG } from '../../../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../../../utils/stableChoiceId'
import { OUTCOME_GAP_PX, OUTCOME_ROW_PX, type TextCardChoice } from '../../../../utils/textCardLayout'
import { OUTCOME_TEXT_COLORS } from '../../outcomeColors'
import { writtenOutcomesOf } from './cardModel'
import { CHOICE_PADDING_RIGHT_PX, monoStyle, PORT_RIGHT_PX, portStyle } from './cardStyles'
import { ToWrite } from './ToWrite'

/** Port d'une issue à écrire (board `Graphe`). */
const OPEN_OUTCOME_PORT = redesignGraphEdge.portOpen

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
export function OutcomeRows({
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
