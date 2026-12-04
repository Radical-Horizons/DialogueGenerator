/**
 * Réponses d'un bloc de script (board `Main`) : numéro et état mono suivent la réponse, les
 * marges aussi ; le texte reste sélectionnable et ne suit pas (son champ arrive avec 18.6).
 */
import { DialogueLineText } from '../../shared/DialogueLineText'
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

export function ScriptResponses({
  choices,
  step,
  playerName,
  onFollow,
}: {
  choices: ScriptChoice[]
  step: ScriptStep | null
  playerName: string
  onFollow: (choiceIndex: number, outcome?: ScriptOutcome) => void
}) {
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
                <span style={{ minWidth: 0 }}>
                  <span
                    data-testid="script-response-text"
                    onClick={(event) => event.stopPropagation()}
                    style={{ display: 'block', cursor: 'text' }}
                  >
                    {choiceIsEmpty(choice) ? (
                      <span style={{ fontSize: '14.5px', lineHeight: '23px', fontStyle: 'italic', color: redesignText.muted }}>
                        Réponse vide
                      </span>
                    ) : (
                      <span
                        style={{
                          display: 'block',
                          fontSize: '15px',
                          lineHeight: 1.55,
                          color: selected ? redesignText.strong : redesignText.body,
                        }}
                      >
                        <DialogueLineText text={choice.text ?? ''} />
                      </span>
                    )}
                  </span>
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
                </span>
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
