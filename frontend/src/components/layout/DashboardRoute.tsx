/**
 * Route `/` (story 20.11, lot D) : l'adresse sans section, celle de l'ancienne page Générer, mène
 * au Script de la scène chargée (celle que nomme `dialogue`, sinon celle du graphe), à défaut à
 * l'Accueil des scènes, sans entrée d'historique. Les sections Éditer et Graphe n'y restent que
 * si le réglage « Ancien éditeur » est affiché (story 20.15) ; sinon Éditer mène au Script de la
 * scène nommée par `dialogue` et Graphe à sa vue Graphe, sans dialogue nommé à l'Accueil. Lu sur
 * le store au premier rendu : aucun aller-retour visible.
 */
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { useGraphStore } from '../../store/graphStore'
import { dashboardSectionFromSearch, useUiLayoutStore } from '../../store/uiLayoutStore'
import { AB_TREE_URL_PARAM, isAbTreeDocument, legacySceneHref } from '../scene/shell/legacyRoutes'

export function DashboardRoute({ children }: { children: ReactNode }) {
  const { search } = useLocation()
  const section = dashboardSectionFromSearch(search)
  const legacyEditor = useUiLayoutStore((s) => s.legacyInspector)
  const loadedDialogue = useGraphStore(
    (s) => s.dialogueMetadata?.filename?.trim() || s.documentId?.trim() || null,
  )
  // Arrivée par un lien (`/?section=graph` depuis Profils…) : le store prend la section de
  // l'adresse avant le premier rendu du Dashboard, qui sinon la réécrirait avec la sienne.
  const [aligned, setAligned] = useState(
    () => section === null || useUiLayoutStore.getState().centerPanelTab === section,
  )
  // L'arbre d'un essai A/B n'est pas une scène : il garde la section Graphe tant qu'il est le
  // document chargé (`AB_TREE_HREF`) ; un autre dialogue ouvert depuis là mène à sa scène.
  const abTree =
    section === 'graph' &&
    new URLSearchParams(search).get(AB_TREE_URL_PARAM) === '1' &&
    isAbTreeDocument(loadedDialogue)
  const redirected = section === null || (!legacyEditor && !abTree)
  useLayoutEffect(() => {
    if (aligned || redirected || section === null) return
    useUiLayoutStore.getState().setCenterPanelTab(section)
    setAligned(true)
  }, [aligned, redirected, section])

  if (redirected) {
    const named = new URLSearchParams(search).get('dialogue')?.trim() || null
    if (section === null) return <Navigate to={legacySceneHref(named ?? loadedDialogue, 'script')} replace />
    // Une section ne mène qu'au dialogue qu'elle nomme : le graphe peut tenir un document qui
    // n'est pas une scène (arbre d'un essai A/B, chargé depuis son JSON).
    return <Navigate to={legacySceneHref(named, section === 'graph' ? 'graphe' : 'script')} replace />
  }
  return aligned ? <>{children}</> : null
}
