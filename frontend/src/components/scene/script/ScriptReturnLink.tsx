/** « → TITRE » : le chemin repasse par une réplique déjà lue plus haut ; un clic y ramène. */
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { redesignText } from '../../../theme/redesignTokens'
import { stepLink, type ScriptStep } from '../../../utils/scriptPath'
import { monoText } from './scriptModel'

export function ScriptReturnLink({
  title,
  step = null,
  inset,
  onGo,
  testId,
}: {
  title: string
  /** Réponse choisie à ce passage ; `null` quand la lecture s'arrête au renvoi. */
  step?: ScriptStep | null
  /** Marge des pastilles, à gauche du texte. */
  inset: number
  onGo: () => void
  testId: string
}) {
  const minHeight = useSceneTargetHeight(24)
  return (
    <p style={{ margin: 0, padding: `14px 0 14px ${inset}px` }}>
      <button
        type="button"
        data-testid={testId}
        onClick={onGo}
        style={{
          ...monoText(),
          minHeight,
          border: 'none',
          background: 'transparent',
          padding: 0,
          color: redesignText.label,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        {`→ ${title}${step ? ` · ${stepLink(step)}` : ''}`}
      </button>
    </p>
  )
}
