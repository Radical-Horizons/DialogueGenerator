import { Link } from 'react-router-dom'
import { redesignAccent, redesignMonoLabelStyle, redesignSpacing, redesignText } from '../../theme/redesignTokens'
import { SCENE_PATH } from '../../utils/sceneRoute'

/** Aucune scène ouverte : dit quoi faire (story 20.18 lot C, board `Gestes` n° 06), sans emoji ni icône. */
export function GraphEmptyState() {
  return (
    <div
      data-testid="graph-empty-state"
      style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: redesignSpacing.sm,
        padding: redesignSpacing.xl,
        textAlign: 'center',
      }}
    >
      <span
        style={{
          ...redesignMonoLabelStyle,
          fontSize: '10px',
          letterSpacing: '0.12em',
          color: redesignText.label,
        }}
      >
        Graphe
      </span>
      <p
        style={{
          margin: 0,
          maxWidth: 420,
          fontSize: '13px',
          lineHeight: 1.55,
          color: redesignText.secondary,
        }}
      >
        Choisissez une scène dans la liste à gauche, ou ouvrez-en une depuis{' '}
        <Link to={SCENE_PATH} style={{ color: redesignAccent.text }}>
          l'Accueil
        </Link>
        {' '}: son graphe s'affichera ici, prêt à lire et à modifier.
      </p>
    </div>
  )
}
