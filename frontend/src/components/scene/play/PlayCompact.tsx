/** Vue Jouer au téléphone (board `Mobile`) : puces d'état en haut, choix épinglés au bas de l'écran. */
import type { CSSProperties } from 'react'
import { redesignFont, redesignHairline, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { PlayChoices } from './PlayChoices'
import { toolButtonStyle } from './playModel'
import type { PlayActions } from './usePlayActions'
import type { PlaySession } from './usePlaySession'

const chipStyle: CSSProperties = {
  height: 22,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  padding: '0 8px',
  borderRadius: 99,
  border: `1px solid ${redesignHairline.chip}`,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.secondary,
  whiteSpace: 'nowrap',
}

const squareButtonStyle: CSSProperties = {
  width: 44,
  height: 44,
  flex: 'none',
  border: 'none',
  borderRadius: 6,
  background: 'transparent',
  color: redesignText.body,
  fontSize: '18px',
  cursor: 'pointer',
}

const pinnedStyle: CSSProperties = {
  flex: 'none',
  maxHeight: '55%',
  overflowY: 'auto',
  boxSizing: 'border-box',
  padding: '9px 14px 14px',
  borderTop: `1px solid ${redesignHairline.standard}`,
  background: redesignSurface.base,
}

export function PlayCompactState({
  chips,
  canGoBack,
  actions: { back, restart },
}: {
  chips: readonly string[]
  canGoBack: boolean
  actions: PlayActions
}) {
  return (
    <div
      data-testid="play-chips"
      style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 5, padding: '0 9px 0 14px' }}
    >
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: 5, padding: '9px 0' }}>
        {chips.map((chip) => (
          <span key={chip} style={chipStyle}>
            {chip}
          </span>
        ))}
      </div>
      <button
        type="button"
        aria-label="Revenir à la réponse précédente"
        aria-disabled={!canGoBack || undefined}
        onClick={back}
        style={{ ...squareButtonStyle, color: canGoBack ? redesignText.body : redesignText.label }}
      >
        ↶
      </button>
      <button type="button" aria-label="Rejouer la partie" aria-keyshortcuts="R" onClick={restart} style={squareButtonStyle}>
        ↺
      </button>
    </div>
  )
}

export function PlayPinnedChoices({
  session: { replay, game, playerName, traitValues },
  actions: { choose, continueLinear, openInScript },
}: {
  session: PlaySession
  actions: PlayActions
}) {
  const { tail } = replay
  if (tail.kind !== 'choices' && tail.kind !== 'continue') return null
  return (
    <div data-testid="play-pinned" style={pinnedStyle}>
      {tail.kind === 'choices' ? (
        <PlayChoices
          compact
          playerName={playerName}
          choices={tail.choices}
          tested={game.tested}
          traits={traitValues}
          onChoose={choose}
          onOpenEmpty={() => openInScript(tail.node.id)}
        />
      ) : (
        <button
          type="button"
          aria-keyshortcuts="Enter"
          onClick={continueLinear}
          style={{ ...toolButtonStyle(44), width: '100%', justifyContent: 'center' }}
        >
          Continuer
        </button>
      )}
    </div>
  )
}
