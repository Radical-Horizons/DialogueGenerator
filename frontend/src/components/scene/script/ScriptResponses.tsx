/**
 * Réponses d'un bloc de script (board `Main`) : numéro et état mono suivent la réponse, les
 * marges aussi ; un clic dans le texte ne suit pas, il y monte le champ d'écriture (story 18.6).
 */
import { useId, type CSSProperties } from 'react'
import { DialogueChoiceField } from '../DialogueChoiceField'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import {
  redesignAccent,
  redesignHairline,
  redesignPalette,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  choiceIsEmpty,
  choiceIsTested,
  choiceState,
  pad2,
  SCRIPT_OUTCOME_LABELS,
  scriptChoiceChips,
  type ScriptChoice,
  type ScriptOutcome,
  type ScriptStep,
} from '../../../utils/scriptPath'
import { ScriptOutcomeSelector } from './ScriptOutcomeSelector'
import { monoText } from './scriptModel'

/** Description du champ d'une réponse vide (l'état visible, lui, est un bouton « Suivre… »). */
export const SCRIPT_EMPTY_RESPONSE_DESCRIPTION = '▲ RÉPONSE VIDE'

const visuallyHidden: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}

export function ScriptResponses({
  nodeId,
  readOnly,
  onEditingChange,
  choices,
  step,
  playerName,
  onFollow,
}: {
  nodeId: string
  /** Invité ou sans droit : le texte se lit, rien ne s'y écrit. */
  readOnly: boolean
  onEditingChange: (field: string, editing: boolean) => void
  choices: ScriptChoice[]
  step: ScriptStep | null
  playerName: string
  onFollow: (choiceIndex: number, outcome?: ScriptOutcome) => void
}) {
  const idPrefix = useId()
  return (
    <div style={{ margin: '20px 0 34px' }}>
      <span
        style={{
          ...monoText(10, '0.12em'),
          display: 'block',
          marginBottom: 9,
          color: redesignText.label,
          textTransform: 'uppercase',
        }}
      >
        {`${playerName} — ${choices.length} ${choices.length > 1 ? 'RÉPONSES' : 'RÉPONSE'}`}
      </span>
      <ol
        aria-label="Réponses"
        style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${redesignHairline.standard}` }}
      >
        {choices.map((choice, index) => {
          const selected = step?.choiceIndex === index
          const tested = choiceIsTested(choice)
          const num = pad2(index + 1)
          const state = choiceState(choice)
          const shownState =
            selected && tested && step?.outcome !== undefined && !state.pending
              ? SCRIPT_OUTCOME_LABELS[step.outcome]
              : state.label
          const follow = () => onFollow(index, tested ? (selected ? step?.outcome : undefined) : undefined)
          const chips = scriptChoiceChips(choice)
          const key = choiceKeyOf(choice, index)
          const emptyId = `${idPrefix}-empty-${index}`
          const empty = choiceIsEmpty(choice)
          return (
            <li
              key={index}
              data-testid="script-response"
              data-selected={selected || undefined}
              style={{
                borderBottom: `1px solid ${redesignHairline.standard}`,
                background: selected ? redesignAccent.selectedBg : 'transparent',
                boxShadow: selected ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
              }}
            >
              <div
                onClick={follow}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '28px minmax(0, 1fr) auto',
                  columnGap: 9,
                  alignItems: 'start',
                  padding: '11px 12px 11px 10px',
                  cursor: 'pointer',
                }}
              >
                <button
                  type="button"
                  aria-label={`Suivre la réponse ${num}`}
                  aria-pressed={selected}
                  data-script-response
                  style={{
                    ...monoText(11, '0'),
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    textAlign: 'left',
                    lineHeight: '23px',
                    color: redesignText.muted,
                    cursor: 'pointer',
                  }}
                >
                  {num}
                </button>
                <div style={{ minWidth: 0 }}>
                  <div
                    data-testid="script-response-text"
                    onClick={(event) => event.stopPropagation()}
                    style={{ display: 'block', cursor: 'text' }}
                  >
                    <div style={{ display: 'block', color: selected ? redesignText.strong : redesignText.body }}>
                      <DialogueChoiceField
                        nodeId={nodeId}
                        choiceKey={key}
                        readOnly={readOnly}
                        variant="script"
                        label={`Réponse ${num}`}
                        describedBy={empty ? emptyId : undefined}
                        onEditingChange={(editing) => onEditingChange(`choice:${key}`, editing)}
                      />
                    </div>
                    {empty && (
                      <span id={emptyId} style={visuallyHidden}>
                        {SCRIPT_EMPTY_RESPONSE_DESCRIPTION}
                      </span>
                    )}
                  </div>
                  {chips.length > 0 && (
                    <span style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 7 }}>
                      {chips.map((chip, chipIndex) => (
                        <span
                          key={chipIndex}
                          style={{
                            ...monoText(),
                            height: 20,
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 7px',
                            borderRadius: 99,
                            border: `1px solid ${redesignPalette.border}`,
                            color: redesignText.muted,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {chip}
                        </span>
                      ))}
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  aria-label={`Suivre la réponse ${num} · ${shownState}`}
                  data-script-response-state
                  style={{
                    ...monoText(),
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    lineHeight: '23px',
                    color: state.pending ? redesignState.pending : redesignText.muted,
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  {shownState}
                </button>
              </div>
              {selected && tested && step?.outcome !== undefined && (
                <ScriptOutcomeSelector outcome={step.outcome} onPick={(outcome) => onFollow(index, outcome)} />
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
