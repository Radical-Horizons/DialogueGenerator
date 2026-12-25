import type { ReactNode } from 'react'
import { Handle, Position } from 'reactflow'
import { choicePortId, outcomePortId } from '../../../../utils/choiceHandleIndex'
import { choiceHasNonemptyTest, isIntendedEnd } from '../../../../utils/graphChoiceLabels'
import { TEST_RESULT_EDGE_CONFIG } from '../../../../utils/graphEdgeBuilders'
import { choiceKeyOf } from '../../../../utils/stableChoiceId'
import type { TextCardChoice } from '../../../../utils/textCardLayout'
import { hiddenPortStyle, NEUTRAL_PORT, portStyle } from './cardStyles'

/**
 * Port d'une carte réduite : mêmes identifiants qu'au palier « écrire ». Les 4 liens d'un test
 * partent du même point ; un lien qu'on en tire est celui de la réponse entière, l'issue se demande.
 */
export function CompactRow({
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
