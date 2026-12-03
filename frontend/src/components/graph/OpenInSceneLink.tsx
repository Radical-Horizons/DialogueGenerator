/**
 * Passerelles des anciennes pages vers la scène (story 20.5, lots A et C) :
 * « OUVRIR DANS LA SCÈNE » sur le même dialogue, « SCÈNES » vers l'Accueil quand aucun
 * dialogue n'est ouvert. Table des anciennes routes : `scene/shell/legacyRoutes.ts`.
 */
import type { CSSProperties } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { redesignFont, redesignText } from '../../theme/redesignTokens'
import { SCENE_HOME_HREF, legacySceneHref } from '../scene/shell/legacyRoutes'

const linkStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  color: redesignText.secondary,
  textDecoration: 'none',
  whiteSpace: 'nowrap',
  flexShrink: 0,
}

function SceneGatewayLink({ href, testId, label }: { href: string; testId: string; label: string }) {
  // Les en-têtes se rendent aussi hors routeur (tests de composant) : lien simple alors.
  const inRouter = useInRouterContext()
  return inRouter ? (
    <Link to={href} data-testid={testId} style={linkStyle}>
      {label}
    </Link>
  ) : (
    <a href={href} data-testid={testId} style={linkStyle}>
      {label}
    </a>
  )
}

export function OpenInSceneLink({
  filename,
  testId = 'graph-open-in-scene',
}: {
  filename: string
  testId?: string
}) {
  return <SceneGatewayLink href={legacySceneHref(filename)} testId={testId} label="OUVRIR DANS LA SCÈNE" />
}

export function ScenesHomeLink({ testId = 'scenes-home-link' }: { testId?: string }) {
  return <SceneGatewayLink href={SCENE_HOME_HREF} testId={testId} label="SCÈNES" />
}
