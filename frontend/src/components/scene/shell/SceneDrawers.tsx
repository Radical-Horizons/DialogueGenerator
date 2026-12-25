/**
 * Tiroirs de droite de la scène, dont un seul est ouvert (`store/drawerStore.ts`). Chaque sorte a son
 * droit ; « Demander » a son hôte à elle, commun aux écrans qui portent la palette.
 */
import type { RefObject } from 'react'
import { useDrawerHost } from '../../../hooks/useDrawerHost'
import { useDrawerStore } from '../../../store/drawerStore'
import { DrawerErrorBoundary } from '../../shared/AppErrorBoundary'
import { AskDrawerHost } from '../discussion/AskDrawerHost'
import {
  DiscussionDrawer,
  SceneContextDrawer,
  SceneLotDrawer,
  SceneVersionsDrawer,
  VersionsDrawer,
} from './sceneParts'

const close = {
  context: () => useDrawerStore.getState().closeDrawer('context'),
  lot: () => useDrawerStore.getState().closeDrawer('lot'),
  discussion: () => useDrawerStore.getState().closeDrawer('discussion'),
  versions: () => useDrawerStore.getState().closeDrawer('versions'),
}

export interface SceneDrawersProps {
  /** Discussion et Versions. */
  readingAllowed: boolean
  contextAllowed: boolean
  lotAllowed: boolean
  /** Reste de l'écran, `inert` tant qu'un tiroir est ouvert. */
  inertRootRef: RefObject<HTMLElement>
  contextButtonRef: RefObject<HTMLButtonElement>
  lotButtonRef: RefObject<HTMLButtonElement>
}

export function SceneDrawers({
  readingAllowed,
  contextAllowed,
  lotAllowed,
  inertRootRef,
  contextButtonRef,
  lotButtonRef,
}: SceneDrawersProps) {
  const context = useDrawerHost('context', contextAllowed)
  const lot = useDrawerHost('lot', lotAllowed)
  const discussion = useDrawerHost('discussion', readingAllowed)
  const versions = useDrawerHost('versions', readingAllowed)
  return (
    <>
      {context && (
        <DrawerErrorBoundary onClose={close.context}>
          <SceneContextDrawer onClose={close.context} returnFocusRef={contextButtonRef} inertRootRef={inertRootRef} />
        </DrawerErrorBoundary>
      )}
      {lot && (
        <DrawerErrorBoundary onClose={close.lot}>
          <SceneLotDrawer onClose={close.lot} returnFocusRef={lotButtonRef} inertRootRef={inertRootRef} />
        </DrawerErrorBoundary>
      )}
      {discussion && (
        <DrawerErrorBoundary onClose={close.discussion}>
          <DiscussionDrawer onClose={close.discussion} inertRootRef={inertRootRef} />
        </DrawerErrorBoundary>
      )}
      {versions && (
        <DrawerErrorBoundary onClose={close.versions}>
          {versions.nodeId === null ? (
            <SceneVersionsDrawer onClose={close.versions} inertRootRef={inertRootRef} />
          ) : (
            <VersionsDrawer onClose={close.versions} inertRootRef={inertRootRef} />
          )}
        </DrawerErrorBoundary>
      )}
      <AskDrawerHost inertRootRef={inertRootRef} />
    </>
  )
}
