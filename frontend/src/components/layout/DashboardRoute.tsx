/**
 * Route `/` (story 20.11, lot D) : les sections Éditer et Graphe y restent ; l'adresse sans
 * section, celle de l'ancienne page Générer, mène au Script de la scène chargée (celle que nomme
 * `dialogue`, sinon celle du graphe), à défaut à l'Accueil des scènes, sans entrée d'historique.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useGraphStore } from '../../store/graphStore'
import { dashboardSectionFromSearch, useUiLayoutStore } from '../../store/uiLayoutStore'
import { legacySceneHref } from '../scene/shell/legacyRoutes'

export function DashboardRoute({ children }: { children: ReactNode }) {
  const { search } = useLocation()
  const section = dashboardSectionFromSearch(search)
  const loadedDialogue = useGraphStore(
    (s) => s.dialogueMetadata?.filename?.trim() || s.documentId?.trim() || null,
  )
  // Arrivée par un lien (`/?section=graph` depuis Profils…) : le store prend la section de
  // l'adresse avant le premier rendu du Dashboard, qui sinon la réécrirait avec la sienne.
  const [aligned, setAligned] = useState(
    () => section === null || useUiLayoutStore.getState().centerPanelTab === section,
  )
  useLayoutEffect(() => {
    if (aligned || section === null) return
    useUiLayoutStore.getState().setCenterPanelTab(section)
    setAligned(true)
  }, [aligned, section])

  if (section === null) {
    const named = new URLSearchParams(search).get('dialogue')?.trim() || null
    return <Navigate to={legacySceneHref(named ?? loadedDialogue, 'script')} replace />
  }
  return aligned ? <>{children}</> : null
}
