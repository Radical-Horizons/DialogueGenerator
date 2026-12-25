import type { CSSProperties } from 'react'
import { Handle, Position } from 'reactflow'
import { useGeneratedProvenance } from '../../../../store/writeSlotStore'
import { redesignFont, redesignHairline, redesignText } from '../../../../theme/redesignTokens'
import { choiceHasNonemptyTest, INTENDED_END_LABEL, isIntendedEnd } from '../../../../utils/graphChoiceLabels'
import { choiceKeyOf } from '../../../../utils/stableChoiceId'
import {
  displayedChoiceText,
  READ_CHOICE_ROW_PX,
  READ_LINE_PX,
  readTierLineCount,
  TEXT_CARD_LINE_PX,
} from '../../../../utils/textCardLayout'
import { DialogueLineText, Tinted } from '../../../shared/DialogueLineText'
import { GeneratedTintContext } from '../../../shared/generatedTint'
import { hasWrittenFollowUp, type TextCardData } from './cardModel'
import { monoStyle, NEUTRAL_PORT, portStyle, warningMonoStyle } from './cardStyles'
import { CompactRow } from './CompactRow'
import { EmptyLineMark } from './EmptyLineMark'
import { ToWrite } from './ToWrite'

const lineStyle: CSSProperties = {
  fontFamily: redesignFont.serif,
  fontSize: '16px',
  lineHeight: `${TEXT_CARD_LINE_PX}px`,
  color: redesignText.dialogue,
  overflowWrap: 'break-word',
}

export function ReadBody({ nodeId, data, readOnly }: { nodeId: string; data: TextCardData; readOnly: boolean }) {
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
