/**
 * Route `/`, sans écran propre : elle mène au Script de la scène que nomme `dialogue`, sinon de la
 * scène chargée, sinon à l'Accueil des scènes, sans entrée d'historique. Les anciens favoris
 * `/?section=edition` et `/?section=graph` mènent au Script ou au Graphe de la scène qu'ils
 * nomment, jamais à celle qui est chargée : sans dialogue nommé, l'Accueil.
 */
import { Navigate, useLocation } from 'react-router-dom'
import { useGraphStore } from '../../../store/graphStore'
import { legacySceneHref } from './legacyRoutes'

export function RootRedirect() {
  const params = new URLSearchParams(useLocation().search)
  const named = params.get('dialogue')?.trim() || null
  const loadedDialogue = useGraphStore(
    (s) => s.dialogueMetadata?.filename?.trim() || s.documentId?.trim() || null,
  )
  const section = params.get('section')
  if (section === 'graph') return <Navigate to={legacySceneHref(named, 'graphe')} replace />
  if (section === 'edition') return <Navigate to={legacySceneHref(named, 'script')} replace />
  return <Navigate to={legacySceneHref(named ?? loadedDialogue, 'script')} replace />
}
