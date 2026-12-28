/**
 * Commandes de la scène dans la palette CTRL+K : `commands` pour la scène ouverte, `trailingCommands`
 * pour ce qui vaut aussi depuis l'Accueil. Palette fermée, rien ne se lit ni ne se construit : leur
 * hôte reste monté toute la séance.
 */
import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import type { PaletteCommand } from '../../../store/commandPaletteStore'
import { useDiscussionStore } from '../../../store/discussionStore'
import { useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { useScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { readNodes, resolveScriptPath, scriptNodeTitle } from '../../../utils/scriptPath'
import { parseTestNodeId } from '../../../utils/testNodeSync'
import { FICHES_PATH } from '../../fiches/gddFichesModel'
import { profilesHref } from '../../profiles/profilesModel'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useDiscussionAccess } from '../discussion/discussionAccess'
import { COMPARISON_LABELS } from '../compare/comparisonLabels'
import { DISCUSSION_LABELS } from '../discussion/discussionLabels'
import { LOT_LABELS } from '../../../utils/sceneLotModel'
import { useLotPendingCount, useOpenSceneLot } from '../lot/useSceneLot'
import { VERSIONS_LABELS } from '../versions/versionsLabels'
import type { SceneView } from '../../../utils/sceneRoute'

/**
 * Réplique de « Pourquoi cette réplique ? », de « Versions » et de « Comparer avec… » dans la palette :
 * la carte sélectionnée, sinon la dernière réplique lue du Script.
 */
function useWhyPaletteTarget(sceneId: string | null): { nodeId: string; title: string; label: string } | null {
  const steps = useScriptPath(sceneId)
  const documentNodes = useGraphStore((s) => (sceneId ? (s.document as { nodes?: unknown } | null)?.nodes : undefined))
  const selected = useGraphStore((s) => {
    const id = s.selectedNodeId
    if (!sceneId || !id) return null
    return parseTestNodeId(id, s.nodes)?.dialogueNodeId ?? id
  })
  return useMemo(() => {
    if (!sceneId) return null
    const byId = new Map(readNodes(documentNodes).map((node) => [node.id, node]))
    const titleOf = (nodeId: string) => {
      const node = byId.get(nodeId)
      return node ? scriptNodeTitle(node) : nodeId
    }
    const target = (nodeId: string, state: string) => {
      const title = titleOf(nodeId)
      return { nodeId, title, label: `${title}, ${state}` }
    }
    if (selected && byId.has(selected)) return target(selected, 'réplique sélectionnée')
    const blocks = resolveScriptPath(documentNodes, steps).blocks
    const last = blocks[blocks.length - 1]
    return last ? target(last.node.id, 'dernière réplique lue') : null
  }, [sceneId, documentNodes, selected, steps])
}

const NO_COMMANDS: PaletteCommand[] = []

export interface ScenePaletteCommandsOptions {
  /** Palette ouverte. */
  open: boolean
  sceneId: string | null
  view: SceneView
  /** Scène de l'adresse chargée dans le graphe. */
  sceneOpen: boolean
  switchView: (view: SceneView) => void
  toggleFocus: () => void
  openSettings: () => void
  isGuest: boolean
  canCreateScene: boolean
  createNewScene: () => Promise<void>
  /** Discussion, Versions et comparaison. */
  readingDrawersAllowed: boolean
  contextDrawerAllowed: boolean
  lotDrawerAllowed: boolean
}

export function useScenePaletteCommands({
  open,
  sceneId,
  view,
  sceneOpen,
  switchView,
  toggleFocus,
  openSettings,
  isGuest,
  canCreateScene,
  createNewScene,
  readingDrawersAllowed,
  contextDrawerAllowed,
  lotDrawerAllowed,
}: ScenePaletteCommandsOptions): { commands: PaletteCommand[]; trailingCommands: PaletteCommand[] } {
  const navigate = useNavigate()
  const readOnly = useSceneReadOnly()
  const discussionAccess = useDiscussionAccess()
  const reviewPending = useLotPendingCount(useOpenSceneLot(open))
  const sceneLens = useGraphViewStore((s) => s.sceneLens)
  const whyTarget = useWhyPaletteTarget(open && sceneOpen ? sceneId : null)
  const whyAvailable = useDiscussionStore((s) =>
    whyTarget === null
      ? false
      : discussionAccess !== 'writer' || (Boolean(s.generated?.has(whyTarget.nodeId)) && !s.lost.has(whyTarget.nodeId)),
  )
  const commands = useMemo<PaletteCommand[]>(
    () =>
      open && sceneOpen
        ? [
            { id: 'scene.view-script', label: 'Vue Script', shortcut: 'alt+1', run: () => switchView('script') },
            { id: 'scene.view-graph', label: 'Vue Graphe', shortcut: 'alt+2', run: () => switchView('graphe') },
            { id: 'scene.view-play', label: 'Vue Jouer', shortcut: 'alt+3', run: () => switchView('jouer') },
            ...(view === 'script' && !readOnly
              ? [
                  {
                    id: 'scene.next-slot',
                    label: 'Suite vide suivante',
                    shortcut: 'tab',
                    run: () => useScriptPathStore.getState().requestNextSlot(),
                  },
                ]
              : []),
            ...(view === 'graphe'
              ? [
                  {
                    id: 'scene.lens-technical',
                    // La commande bascule : son libellé dit la lentille où elle mène.
                    label: sceneLens === 'technique' ? 'Lentille Texte' : 'Lentille Technique',
                    shortcut: 'l',
                    run: () => useGraphViewStore.getState().toggleSceneLens(),
                  },
                ]
              : []),
            ...(readingDrawersAllowed && whyTarget && whyAvailable
              ? [
                  {
                    id: 'scene.why',
                    label: `${DISCUSSION_LABELS.paletteCommand} — ${whyTarget.label}`,
                    run: () => void useDiscussionStore.getState().open(whyTarget.nodeId, discussionAccess),
                  },
                ]
              : []),
            ...(readingDrawersAllowed && whyTarget
              ? [
                  {
                    id: 'scene.versions',
                    label: `${VERSIONS_LABELS.paletteCommand} — ${whyTarget.label}`,
                    run: () => useDrawerStore.getState().openDrawer({ kind: 'versions', nodeId: whyTarget.nodeId }),
                  },
                ]
              : []),
            ...(readingDrawersAllowed && whyTarget
              ? [
                  {
                    id: 'scene.compare',
                    label: `${COMPARISON_LABELS.compareWith} — ${whyTarget.title}`,
                    run: () => useReplyComparisonStore.getState().openPicker(whyTarget.nodeId),
                  },
                ]
              : []),
            { id: 'scene.focus', label: 'Mode focus', shortcut: 'ctrl+\\', run: toggleFocus },
          ]
        : NO_COMMANDS,
    [open, sceneOpen, switchView, toggleFocus, view, readOnly, sceneLens, readingDrawersAllowed, whyTarget, whyAvailable, discussionAccess],
  )
  const trailingCommands = useMemo<PaletteCommand[]>(() => {
    if (!open) return NO_COMMANDS
    const list: PaletteCommand[] = []
    if (canCreateScene) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    if (!isGuest) list.push({ id: 'scene.settings', label: 'Réglages', shortcut: 'ctrl+,', run: openSettings })
    const drawers = useDrawerStore.getState()
    if (contextDrawerAllowed) {
      list.push({ id: 'scene.context', label: 'Contexte', run: () => drawers.toggleDrawer({ kind: 'context' }) })
    }
    if (lotDrawerAllowed) {
      list.push({
        id: 'scene.lot',
        label: LOT_LABELS.entry,
        shortcut: 'ctrl+shift+enter',
        run: () => drawers.openDrawer({ kind: 'lot' }),
      })
      if (reviewPending > 0) {
        list.push({
          id: 'scene.lot-review',
          label: LOT_LABELS.reviewPalette,
          run: () => useSceneLotStore.getState().openReview(),
        })
      }
    }
    if (!isGuest) {
      list.push({ id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) })
      list.push({ id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) })
      list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    }
    return list
  }, [open, canCreateScene, createNewScene, isGuest, openSettings, contextDrawerAllowed, lotDrawerAllowed, reviewPending, navigate])

  return { commands, trailingCommands }
}
