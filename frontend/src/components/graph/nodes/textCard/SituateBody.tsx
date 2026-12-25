import { Handle, Position } from 'reactflow'
import { redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { choiceKeyOf } from '../../../../utils/stableChoiceId'
import {
  firstSentence,
  SITUATE_LINE_PX,
  SITUATE_TITLE_ROW_PX,
  situateTierLineCount,
} from '../../../../utils/textCardLayout'
import type { TextCardData } from './cardModel'
import { NEUTRAL_PORT, portStyle, warningMonoStyle } from './cardStyles'
import { CompactRow } from './CompactRow'

export function SituateBody({ data, readOnly }: { data: TextCardData; readOnly: boolean }) {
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
