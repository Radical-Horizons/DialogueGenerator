/** Ce que la vue Jouer pose dans la barre de vue : le fil de la partie et ses outils. */
import { createPortal } from 'react-dom'
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { redesignText } from '../../../theme/redesignTokens'
import { monoText } from '../script/scriptModel'
import { keyHintStyle, toolButtonStyle } from './playModel'
import type { PlayActions } from './usePlayActions'

export function PlayCrumb({ slot, crumbs }: { slot: HTMLElement; crumbs: readonly string[] }) {
  return createPortal(
    <span
      data-testid="play-crumb"
      style={{
        ...monoText(10, '0.05em'),
        display: 'block',
        minWidth: 0,
        color: redesignText.label,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {crumbs.join(' › ')}
    </span>,
    slot,
  )
}

export function PlayTools({
  slot,
  canGoBack,
  noHints,
  shortLabels,
  actions: { back, restart, openInScript },
}: {
  slot: HTMLElement
  canGoBack: boolean
  /** Barre étroite : les outils perdent leur touche, puis raccourcissent leur libellé. */
  noHints: boolean
  shortLabels: boolean
  actions: PlayActions
}) {
  const tool = toolButtonStyle(useSceneTargetHeight(28))
  return createPortal(
    <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
      <button
        type="button"
        aria-disabled={!canGoBack || undefined}
        aria-label={shortLabels ? "Revenir à la réponse précédente" : undefined}
        aria-keyshortcuts="Backspace"
        onClick={back}
        style={{ ...tool, color: canGoBack ? redesignText.body : redesignText.label, cursor: canGoBack ? 'pointer' : 'default' }}
      >
        {shortLabels ? '↶ Revenir' : "↶ Revenir à la réponse précédente"}
        {!noHints && <span style={keyHintStyle}>RETOUR ARRIÈRE</span>}
      </button>
      <button
        type="button"
        aria-keyshortcuts="R"
        aria-label={shortLabels ? 'Rejouer depuis le début' : undefined}
        onClick={restart}
        style={tool}
      >
        {shortLabels ? 'Rejouer' : 'Rejouer depuis le début'}
        {!noHints && <span style={keyHintStyle}>R</span>}
      </button>
      <button
        type="button"
        aria-label={shortLabels ? 'Ouvrir dans le script' : undefined}
        onClick={() => openInScript(null)}
        style={tool}
      >
        {shortLabels ? 'Script' : 'Ouvrir dans le script'}
        {!noHints && <span style={keyHintStyle}>CTRL+CLIC</span>}
      </button>
    </span>,
    slot,
  )
}
