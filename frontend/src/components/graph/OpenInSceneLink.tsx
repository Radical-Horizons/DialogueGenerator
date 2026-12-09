/**
 * Passerelles des anciennes pages vers la scène (story 20.5, lots A et C) :
 * « OUVRIR DANS LA SCÈNE » sur le même dialogue, « SCÈNES » vers l'Accueil quand aucun
 * dialogue n'est ouvert, « ÉCRIRE DANS LA SCÈNE » sous une réplique verrouillée (18.5b). Table des anciennes routes : `scene/shell/legacyRoutes.ts`.
 */
import type { CSSProperties } from 'react'
import { Link, useInRouterContext } from 'react-router-dom'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { SCENE_HOME_HREF, legacySceneHref } from '../scene/shell/legacyRoutes'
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

function SceneGatewayLink({
  href,
  testId,
  label,
  style = linkStyle,
}: {
  href: string
  testId: string
  label: string
  style?: CSSProperties
}) {
  // Les en-têtes se rendent aussi hors routeur (tests de composant) : lien simple alors.
  const inRouter = useInRouterContext()
  return inRouter ? (
    <Link to={href} data-testid={testId} style={style}>
      {label}
    </Link>
  ) : (
    <a href={href} data-testid={testId} style={style}>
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

/**
 * La réplique ne s'écrit plus dans les formulaires (story 18.5b, A14) : ce lien mène au Script de
 * la même scène, où un clic dans le bloc pose le curseur. Sans dialogue enregistré : l'Accueil.
 */
export function WriteInSceneLink({
  filename,
  testId = 'write-in-scene',
}: {
  filename: string | null | undefined
  testId?: string
}) {
  return (
    <SceneGatewayLink
      href={filename ? buildSceneHref(filename, 'script') : SCENE_HOME_HREF}
      testId={testId}
      label="Écrire dans la scène"
      style={{ ...linkStyle, color: redesignAccent.text, textTransform: 'uppercase' }}
    />
  )
}
