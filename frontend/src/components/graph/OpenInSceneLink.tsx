/**
 * Lien « OUVRIR DANS LA SCÈNE » de l'en-tête du graphe (story 20.5, lot A) : passerelle
 * de `/` et `/graph-editor` vers l'enveloppe de la scène, sur le même dialogue.
 */
import type { CSSProperties } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import { buildSceneHref } from '../scene/shell/sceneRoute'

const linkStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  color: redesignText.secondary,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  flexShrink: 0,
}

export function OpenInSceneLink({ filename }: { filename: string }) {
  const href = buildSceneHref(filename)
  // L'en-tête se rend aussi hors routeur (tests de composant) : lien simple alors.
  const inRouter = useInRouterContext()
  return inRouter ? (
    <Link to={href} data-testid="graph-open-in-scene" style={linkStyle}>
      OUVRIR DANS LA SCÈNE
    </Link>
  ) : (
    <a href={href} data-testid="graph-open-in-scene" style={linkStyle}>
      OUVRIR DANS LA SCÈNE
    </a>
  )
}
