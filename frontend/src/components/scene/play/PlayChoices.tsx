/**
 * Choix de la réplique courante (board `Jouer`) : numérotés de 1 à 9, puces mécaniques, état
 * (SUITE ÉCRITE…) et « ✓ TESTÉ » pour un choix déjà joué dans la session. Un choix verrouillé est
 * grisé, cadenas et raison en clair ; une réponse vide renvoie au Script. Une puce de trait
 * satisfaite devient « EMPATHIQUE ≥ 5 ✓ » (lot B, vue Jouer seulement).
 *
 * Lot C : au téléphone (`compact`, board `Mobile`), « RÉPONDRE — n CHOIX », rangées de 52 px au
 * moins, mécaniques sur une ligne mono ; la raison d'un verrou est liée à sa rangée.
 */
import { useId } from 'react'
import {
  redesignAccent,
  redesignControl,
  redesignHairline,
  redesignPalette,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import { DialogueLineText } from '../../shared/DialogueLineText'
import type { PlayChoiceView } from '../../../utils/playthroughReplay'
import { traitBlockReason } from '../../../utils/scenarioPlaythroughEngine'
import { choiceState, scriptChoiceChipItems, type ScriptChoice } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'

const keyBox = (dashed: boolean) => ({
  ...monoText(11, '0'),
  width: 24,
  height: 24,
  boxSizing: 'border-box' as const,
  borderRadius: 6,
  border: dashed ? `1px dashed ${redesignPalette.border}` : `1px solid ${redesignHairline.keycap}`,
  borderBottomWidth: dashed ? 1 : 2,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  color: dashed ? redesignText.label : redesignText.strong,
})

const rowGrid = {
  width: '100%',
  boxSizing: 'border-box' as const,
  display: 'grid',
  gridTemplateColumns: '26px minmax(0, 1fr)',
  columnGap: 14,
  alignItems: 'start',
  padding: '10px 14px',
  borderRadius: 8,
  textAlign: 'left' as const,
  fontFamily: 'inherit',
}

/** Rangée du téléphone (board `Mobile`) : 52 px au moins, numéro dans une colonne de 18 px. */
const compactRow = {
  ...rowGrid,
  minHeight: 52,
  gridTemplateColumns: '18px minmax(0, 1fr)',
  columnGap: 9,
  alignItems: 'center',
  padding: '9px 12px',
}

const compactKey = { ...monoText(11, '0'), color: redesignText.label }

/** Puce de trait (`trait-<index>`) satisfaite par les traits du PJ. */
function traitChipSatisfied(choice: ScriptChoice, anchor: string, traits: Record<string, number>): boolean {
  const match = /^trait-(\d+)$/.exec(anchor)
  if (!match) return false
  const requirement = choice.traitRequirements?.[Number(match[1])]
  if (!requirement?.trait?.trim()) return false
  return traitBlockReason([requirement], traits) === undefined
}

function LockIcon() {
  return (
    <svg aria-hidden="true" width="10" height="11" viewBox="0 0 10 11" fill="none" stroke="currentColor" strokeWidth="1.2">
      <rect x="1" y="4.6" width="8" height="5.6" rx="1" />
      <path d="M3 4.6V3.2a2 2 0 0 1 4 0v1.4" />
    </svg>
  )
}

export function PlayChoices({
  playerName,
  choices,
  tested,
  traits,
  onChoose,
  onOpenEmpty,
  compact = false,
}: {
  playerName: string
  choices: PlayChoiceView[]
  tested: Record<string, true>
  /** Traits du PJ de la partie : une puce de trait satisfaite prend « ✓ ». */
  traits: Record<string, number>
  onChoose: (choice: PlayChoiceView) => void
  /** Réponse vide : l'écrire dans le Script. */
  onOpenEmpty: () => void
  /** Téléphone (< 768 px, board `Mobile`). */
  compact?: boolean
}) {
  const keyed = Math.min(choices.length, 9)
  const reasonBase = useId()
  const row = compact ? compactRow : rowGrid
  return (
    <div style={compact ? undefined : { marginTop: 14 }}>
      {compact ? (
        <div style={{ ...monoText(10, '0.12em'), color: redesignText.label, marginBottom: 5 }}>
          {`CHOISIR UNE RÉPONSE · ${choices.length}`}
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 9 }}>
          <span style={{ ...monoText(10, '0.12em'), color: redesignText.label, textTransform: 'uppercase' }}>
            {`${playerName} — CHOISIR UNE RÉPONSE`}
          </span>
          <span style={{ ...monoText(10, '0.06em'), color: redesignText.label }}>
            {keyed > 1 ? `1–${keyed} AU CLAVIER` : '1 AU CLAVIER'}
          </span>
        </div>
      )}
      <ol
        aria-label="Réponses"
        style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: compact ? 5 : 9 }}
      >
        {choices.map((choice) => {
          const key = choice.index < 9 ? String(choice.index + 1) : ''
          const reasonId = `${reasonBase}-${choice.index}`
          if (choice.status === 'empty') {
            return (
              <li key={choice.key} data-testid="play-choice" data-status="empty">
                <button
                  type="button"
                  onClick={onOpenEmpty}
                  style={{
                    ...row,
                    gridTemplateColumns: compact ? '18px minmax(0, 1fr) auto' : '26px minmax(0, 1fr) auto',
                    alignItems: 'center',
                    padding: compact ? '9px 12px' : '9px 14px',
                    border: `1px dashed ${redesignPalette.border}`,
                    background: 'transparent',
                    cursor: 'pointer',
                  }}
                >
                  <span aria-hidden="true" style={compact ? compactKey : keyBox(true)}>{key}</span>
                  <span style={{ fontSize: '14.5px', fontStyle: 'italic', color: redesignText.muted }}>
                    Réponse vide — rien à jouer ici, l'écrire dans le script ›
                  </span>
                  <span style={{ ...monoText(10, '0.06em'), color: redesignState.pending, whiteSpace: 'nowrap' }}>
                    ▲ RÉPONSE VIDE
                  </span>
                </button>
              </li>
            )
          }
          if (choice.status === 'locked') {
            return (
              <li key={choice.key} data-testid="play-choice" data-status="locked">
                <div
                  role="button"
                  tabIndex={0}
                  aria-disabled="true"
                  aria-describedby={reasonId}
                  title="Réponse verrouillée"
                  style={{ ...row, border: `1px solid ${redesignHairline.strong}`, cursor: 'not-allowed' }}
                >
                  <span aria-hidden="true" style={compact ? compactKey : keyBox(true)}>{key}</span>
                  <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 9 }}>
                    <span style={{ fontSize: '15px', lineHeight: 1.5, color: redesignText.label }}>
                      <DialogueLineText text={choice.text} narrationColor={redesignText.label} />
                    </span>
                    <span
                      style={{
                        ...monoText(10, '0.06em'),
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        color: redesignText.secondary,
                      }}
                    >
                      <LockIcon />
                      <span id={reasonId} data-testid="play-choice-reason">
                        {choice.reason ?? 'Condition non satisfaite'}
                      </span>
                      <span style={{ flex: 1 }} />
                      <span style={{ color: redesignText.label, whiteSpace: 'nowrap' }}>VERROUILLÉE</span>
                    </span>
                  </span>
                </div>
              </li>
            )
          }
          const chips = scriptChoiceChipItems(choice.choice)
          const state = choiceState(choice.choice)
          return (
            <li key={choice.key} data-testid="play-choice" data-status="playable">
              <button
                type="button"
                onClick={() => onChoose(choice)}
                style={{
                  ...row,
                  border: `1px solid ${redesignControl.border}`,
                  background: 'transparent',
                  color: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <span aria-hidden="true" style={compact ? compactKey : keyBox(false)}>{key}</span>
                <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: compact ? 3 : 9 }}>
                  <span style={{ fontSize: '15px', lineHeight: compact ? 1.45 : 1.5, color: redesignText.body }}>
                    <DialogueLineText text={choice.text} />
                  </span>
                  {compact ? (
                    (chips.length > 0 || tested[choice.key]) && (
                      <span style={{ ...monoText(10, '0.04em'), color: redesignText.muted }}>
                        {[...chips.map((chip) => chip.label), ...(tested[choice.key] ? ['✓ TESTÉ'] : [])].join(' · ')}
                      </span>
                    )
                  ) : (
                  <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
                    {chips.map((chip) => {
                      const ok = traitChipSatisfied(choice.choice, chip.anchor, traits)
                      return (
                        <span
                          key={chip.anchor}
                          data-testid={ok ? 'play-chip-ok' : undefined}
                          style={{
                            ...monoText(10, '0.06em'),
                            height: 20,
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '0 7px',
                            borderRadius: 99,
                            border: `1px solid ${ok ? redesignState.okBorder : redesignPalette.border}`,
                            color: ok ? redesignState.ok : redesignText.muted,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {ok ? `${chip.label} ✓` : chip.label}
                        </span>
                      )
                    })}
                    <span style={{ flex: 1 }} />
                    {tested[choice.key] && (
                      <span style={{ ...monoText(10, '0.06em'), color: redesignAccent.text, whiteSpace: 'nowrap' }}>✓ TESTÉ</span>
                    )}
                    <span style={{ ...monoText(10, '0.06em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
                      {state.label}
                    </span>
                  </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
