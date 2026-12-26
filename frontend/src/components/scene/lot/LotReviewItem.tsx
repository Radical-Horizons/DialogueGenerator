/** Réplique courante de la revue : le contexte de son parent, puis son texte et ses réponses, corrigeables. */
import { redesignDim, redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { clockOf, LOT_LABELS, lotSlotChoiceKey, type LotReviewRow } from '../../../utils/sceneLotModel'
import {
  choiceState,
  pad2,
  scriptChoiceChips,
  SCRIPT_OUTCOME_LABELS,
  type ScriptChoice,
  type ScriptNode,
} from '../../../utils/scriptPath'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { DialogueLineText } from '../../shared/DialogueLineText'
import { DialogueChoiceField } from '../DialogueChoiceField'
import { DialogueLineField } from '../DialogueLineField'
import { OUTCOME_COLORS } from '../play/playModel'
import { monoText } from '../script/scriptModel'
import { chipStyle, statusColor } from './lotReviewStyles'

function statusLabel(status: LotReviewRow['status']): string {
  return status === 'accepted' ? LOT_LABELS.stateKept : status === 'rejected' ? LOT_LABELS.stateRejected : LOT_LABELS.statePending
}

function choicesOf(node: ScriptNode | undefined): ScriptChoice[] {
  return Array.isArray(node?.choices) ? (node.choices as ScriptChoice[]) : []
}

/** Fin de la réplique parente, sans marques de didascalie, sur une ligne. */
function parentTail(line: unknown): string {
  const text = typeof line === 'string' ? line.replace(/\*/g, '').replace(/\s+/g, ' ').trim() : ''
  if (!text) return ''
  return text.length > 140 ? `« …${text.slice(-140).trimStart()} »` : `« ${text} »`
}

export function LotReviewItem({
  row,
  parent,
  node,
  playerName,
}: {
  row: LotReviewRow
  parent: ScriptNode | undefined
  node: ScriptNode | undefined
  playerName: string
}) {
  const parentChoices = choicesOf(parent)
  const key = lotSlotChoiceKey(row.slot)
  const followedIndex = parentChoices.findIndex((choice, i) => choiceKeyOf(choice, i) === key)
  const followed = followedIndex >= 0 ? parentChoices[followedIndex] : undefined
  const followedText = typeof followed?.text === 'string' ? followed.text.trim() : ''
  const outcome = row.slot.outcome_rank ?? null
  const tail = parentTail(parent?.line)
  // Rejetée : le nœud est parti, la file montre le texte reçu du lot, atténué.
  const received = (row.result.response?.node ?? {}) as ScriptNode
  const shown = row.status === 'rejected' ? received : node ?? received
  const speaker = typeof shown.speaker === 'string' ? shown.speaker : ''
  const choices = choicesOf(shown)
  const live = row.status !== 'rejected' && node !== undefined
  const arrival = clockOf(row.result.finished_at)

  return (
    <div data-testid="lot-review-item" data-node-id={row.nodeId} style={{ maxWidth: 680, margin: '0 auto', padding: '9px 0 5px' }}>
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 7,
          paddingBottom: 14,
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <p
          data-testid="lot-review-parent"
          style={{
            margin: 0,
            fontFamily: redesignFont.serif,
            fontSize: '16px',
            lineHeight: 1.5,
            color: redesignText.secondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          <span style={{ ...monoText(10, '0.09em'), color: redesignText.label }}>
            {`${(parent?.speaker ?? '').toLocaleUpperCase('fr-FR')}   `}
          </span>
          {parent ? tail : LOT_LABELS.outsideParent}
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '64px minmax(0, 1fr)', alignItems: 'baseline' }}>
          <span style={{ ...monoText(10, '0.09em'), color: redesignText.label, overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {playerName}
          </span>
          <span
            data-testid="lot-review-followed"
            data-absent={followed ? undefined : 'true'}
            style={{ minWidth: 0, fontSize: '14.5px', lineHeight: 1.6 }}
          >
            {followed && followedText && <span style={{ color: redesignText.body }}>{followedText}</span>}
            {followed && !followedText && (
              <span style={{ fontStyle: 'italic', color: redesignText.muted }}>{LOT_LABELS.emptyResponse}</span>
            )}
            {followed && (scriptChoiceChips(followed).length > 0 || outcome !== null) && (
              <span style={{ display: 'inline-flex', gap: 5, marginLeft: 9, verticalAlign: 1 }}>
                {scriptChoiceChips(followed).map((chip) => (
                  <span key={chip} style={chipStyle(redesignHairline.chip, redesignText.muted)}>
                    {chip}
                  </span>
                ))}
                {outcome !== null && (
                  <span style={chipStyle(OUTCOME_COLORS[outcome], OUTCOME_COLORS[outcome])}>
                    {SCRIPT_OUTCOME_LABELS[outcome as 0 | 1 | 2 | 3]}
                  </span>
                )}
              </span>
            )}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 9, margin: '14px 0 9px' }}>
        <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: redesignText.label }} />
        <span style={{ ...monoText(10.5, '0.09em'), color: redesignText.secondary }}>
          {speaker.toLocaleUpperCase('fr-FR')}
        </span>
        <span data-testid="lot-review-status" data-status={row.status} style={{ ...monoText(10, '0.06em'), color: statusColor(row.status) }}>
          {statusLabel(row.status)}
        </span>
        <span style={{ flex: 1 }} />
        <span data-testid="lot-review-arrival" style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
          {LOT_LABELS.arrivedAt(arrival)}
        </span>
      </div>

      <div style={{ opacity: row.status === 'rejected' ? redesignDim.rejected : 1 }}>
        {live ? (
          <DialogueLineField
            nodeId={row.nodeId}
            readOnly={false}
            variant="script"
            label={`Réplique de ${speaker || 'locuteur à préciser'}`}
          />
        ) : (
          <p style={{ margin: 0, fontFamily: redesignFont.serif, fontSize: 'var(--dg-reading-size, 19px)', lineHeight: 'var(--dg-reading-line, 1.6)', color: redesignText.dialogue }}>
            <DialogueLineText text={typeof shown.line === 'string' ? shown.line : ''} />
          </p>
        )}
        <div style={{ marginTop: 14 }}>
          <span style={{ display: 'block', marginBottom: 7, ...monoText(10, '0.12em'), color: row.status === 'rejected' ? redesignText.secondary : redesignText.label }}>
            {choices.length > 0 ? LOT_LABELS.responsesProposed(playerName, choices.length) : LOT_LABELS.noResponses}
          </span>
          {choices.length > 0 && (
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${redesignHairline.standard}` }}>
              {choices.map((choice, index) => {
                const choiceKey = choiceKeyOf(choice, index)
                const chips = scriptChoiceChips(choice)
                return (
                  <li
                    key={choiceKey}
                    data-testid="lot-review-choice"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '28px minmax(0, 1fr) auto',
                      columnGap: 9,
                      alignItems: 'baseline',
                      padding: '6px 12px 6px 10px',
                      borderBottom: `1px solid ${redesignHairline.standard}`,
                    }}
                  >
                    <span style={{ ...monoText(11, '0'), color: redesignText.muted }}>{pad2(index + 1)}</span>
                    <span style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 9, rowGap: 5 }}>
                      <span style={{ flex: '1 1 auto', minWidth: 0 }}>
                        {live ? (
                          <DialogueChoiceField
                            nodeId={row.nodeId}
                            choiceKey={choiceKey}
                            readOnly={false}
                            variant="script"
                            label={`Réponse ${pad2(index + 1)}`}
                          />
                        ) : (
                          <span style={{ fontSize: '14.5px', lineHeight: 1.45, color: redesignText.body }}>
                            {typeof choice.text === 'string' ? choice.text : ''}
                          </span>
                        )}
                      </span>
                      {chips.map((chip) => (
                        <span key={chip} style={chipStyle(redesignHairline.chip, redesignText.muted, 18)}>
                          {chip}
                        </span>
                      ))}
                    </span>
                    <span style={{ ...monoText(10, '0.06em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
                      {choiceState(choice).label}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}
