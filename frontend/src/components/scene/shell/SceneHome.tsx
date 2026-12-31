/**
 * Accueil de `/scene` sans scène ouverte : board `Bibliotheque`, vue Liste (story 20.26 lot A),
 * et board `Etats` 06 quand il n'y a aucune scène (story 20.5, lot C). Totaux, « REPRENDRE »
 * (dernière scène laissée, `ui.sceneResume`), puis une ligne par scène : titre, extrait,
 * comptes, date et distribution. Barre « Filtrer et trier » (lot B) : filtrage et tri dans le
 * front sur le listing chargé, plus les ids de la recherche plein texte du serveur ; les totaux
 * et « REPRENDRE » portent toujours sur toute la liste. Lot C : fonctions de la liste des
 * dialogues (`useDialogueBatchActions`) — case de sélection dans la marge de chaque ligne, barre
 * « n SÉLECTIONNÉES », « Exports ▾ », actions du menu Collection, menu d'une scène (clic droit
 * ou « ⋯ »). Invité : les scènes ouvertes, la recherche, Personnage et Tri ; rien d'autre.
 *
 * Story 20.20 lot C (board `Ambiance`, écran `accueil`) : vue Couvertures par défaut, Liste
 * gardée sur ce poste (`sceneHomeStore.view`). Une carte par scène avec sa couverture
 * (`sceneCover`), mêmes gestes que la ligne ; carte REPRENDRE teintée du lieu. Au téléphone, la
 * reprise reste la ligne. Ambiance Aucune : cartes sans couverture, page sans lavis.
 *
 * Ici, l'assemblage. Dans `home/` : ce qui est affiché (`useShownScenes`), la reprise
 * (`useSceneToResume`), le menu d'une scène (`useSceneMenu`), les couvertures (`useCoverContext`)
 * et les blocs de l'écran.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { RetryNotice } from '../../shared/RetryNotice'
import { useCopyScene } from '../../../hooks/useCopyScene'
import { useDialogueBatchActions } from '../../../hooks/useDialogueBatchActions'
import { useToast } from '../../../hooks/useToast'
import { BatchExportSummaryBanner } from '../../unityDialogues/BatchExportSummaryBanner'
import { DialogueBatchDialogs } from '../../unityDialogues/DialogueBatchDialogs'
import { DialogueListContextMenu } from '../../unityDialogues/DialogueListContextMenu'
import { useSceneHomeStore } from '../../../store/sceneHomeStore'
import type { SampleSceneListing, UnityDialogueMetadata } from '../../../types/api'
import { dialogueDocumentId, getDialogueDisplayTitle } from '../../../utils/formatDialogueTitle'
import { hasActiveSceneFilters, sceneHomeShownLabel } from '../../../utils/sceneHomeFilters'
import { whenIdle } from '../../../utils/whenIdle'
import type { SceneResume } from '../../../utils/sceneResume'
import { redesignHairline } from '../../../theme/redesignTokens'
import { SceneHomeFilterBar, type SceneHomeCollectionActions } from './SceneHomeFilterBar'
import { SceneHomeExportsMenu, SceneHomeSelectionBar } from './SceneHomeSelectionBar'
import { sceneHomeSummary } from './sceneHomeModel'
import { sceneCover } from './sceneCoverModel'
import { EmptySceneHome } from './home/EmptySceneHome'
import { homeGutter, secondaryText } from './home/homeStyles'
import { preloadHomeWindows } from './home/homeWindows'
import { NoSceneMatches } from './home/NoSceneMatches'
import { ResumeCard } from './home/ResumeCard'
import { ResumeLine } from './home/ResumeLine'
import { SampleScene } from './home/SampleScene'
import { useSampleSceneShown } from '../../../hooks/useSampleSceneShown'
import { SceneGrid } from './home/SceneGrid'
import { SceneHomeHeader } from './home/SceneHomeHeader'
import { SceneHomeViewToggle } from './home/SceneHomeViewToggle'
import { SceneRow } from './home/SceneRow'
import { useCoverContext } from './home/useCoverContext'
import { useSceneMenu } from './home/useSceneMenu'
import { useSceneToResume } from './home/useSceneToResume'
import { useShownScenes } from './home/useShownScenes'

export interface SceneHomeProps {
  scenes: UnityDialogueMetadata[] | null
  /** Scène d'exemple, hors de la liste ; `null` tant qu'elle n'est pas lue. */
  sample?: SampleSceneListing | null
  isLoading: boolean
  loadFailure: string | null
  onRetryLoad: () => void
  retryingLoad?: boolean
  /** Absent pour l'invité : ni bouton, ni création. */
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  onOpenScene: (scene: Pick<UnityDialogueMetadata, 'filename'>) => void
  /** « REPRENDRE » et ↵ : la scène dans la vue où elle a été laissée. */
  onResumeScene?: (resume: SceneResume) => void
  /** Avis en tête (scène demandée introuvable). */
  notice?: string | null
  /** < 768 px : distribution sous le texte, marges réduites. */
  compact?: boolean
  /** Pied de la barre d'état : « TOUTES LES SCÈNES AFFICHÉES » ou « n SUR N AFFICHÉES » ; `null` sans liste. */
  onShownChange?: (label: string | null) => void
  /** Compte : exports, collections, cases, barre de sélection, gestes de lot, menu d'une scène. */
  canWrite?: boolean
  /** Une scène a été supprimée par son menu : le listing se relit. */
  onScenesChanged?: () => unknown
  /** « Ouvrir » d'une erreur du rapport de validation : la scène, son nœud fautif sélectionné. */
  onOpenSceneAt?: (documentId: string, focusNodeId?: string) => void
}

export function SceneHome({
  scenes,
  sample = null,
  isLoading,
  loadFailure,
  onRetryLoad,
  retryingLoad = false,
  onCreateScene,
  creating,
  createError,
  onOpenScene,
  onResumeScene,
  notice,
  compact = false,
  onShownChange,
  canWrite = false,
  onScenesChanged,
  onOpenSceneAt,
}: SceneHomeProps) {
  const homeRef = useRef<HTMLElement>(null)
  const toast = useToast()
  const view = useSceneHomeStore((s) => s.view)
  const setView = useSceneHomeStore((s) => s.setView)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const filtered = useSceneHomeStore((s) => hasActiveSceneFilters(s.filters))
  const sampleShown = useSampleSceneShown(canWrite)
  const { copying, copyScene } = useCopyScene()
  const hasList = Boolean(scenes && scenes.length > 0)
  const couvertures = view === 'couvertures'

  const { shown, searchPending, collections, collectionsSettled, refreshCollections, filterOptions } = useShownScenes(scenes, canWrite)
  const covers = useCoverContext(scenes, couvertures, canWrite)
  const { resumeScene, offered } = useSceneToResume(scenes, homeRef, onResumeScene)
  const { menu, openMenu, closeMenu, refocusOnNextList } = useSceneMenu(scenes, homeRef)

  const shownIds = useMemo(() => shown.map((scene) => dialogueDocumentId(scene.filename)), [shown])
  const listedIds = useMemo(() => (scenes ?? []).map((scene) => dialogueDocumentId(scene.filename)), [scenes])
  const liftDeletedCollection = useCallback(
    (collectionId: string) => {
      if (useSceneHomeStore.getState().filters.collectionId === collectionId) setFilters({ collectionId: null })
    },
    [setFilters],
  )
  const titleOf = useCallback(
    (documentId: string) => {
      const scene = scenes?.find(({ filename }) => dialogueDocumentId(filename) === documentId)
      return scene ? getDialogueDisplayTitle(scene) : documentId
    },
    [scenes],
  )
  const openFromReport = useCallback(
    (documentId: string, focusNodeId?: string) => onOpenSceneAt?.(documentId, focusNodeId),
    [onOpenSceneAt],
  )
  const actions = useDialogueBatchActions({
    toast,
    visibleDocumentIds: shownIds,
    listedDocumentIds: listedIds,
    onOpenFromReport: openFromReport,
    refreshCollections,
    onCollectionDeleted: liftDeletedCollection,
  })
  const { createCollection, updateCollection, deleteCollection } = actions
  const collectionActions = useMemo<SceneHomeCollectionActions | undefined>(
    () => (canWrite ? { create: createCollection, update: updateCollection, delete: deleteCollection } : undefined),
    [canWrite, createCollection, updateCollection, deleteCollection],
  )

  const shownLabel = scenes && scenes.length > 0 ? sceneHomeShownLabel(shown.length, scenes.length) : null
  useEffect(() => {
    // Pendant l'attente, le pied garde son compte précédent plutôt qu'un compte trop bas.
    if (searchPending && shownLabel !== null) return
    onShownChange?.(shownLabel)
  }, [onShownChange, shownLabel, searchPending])
  useEffect(() => {
    if (!onShownChange) return
    return () => onShownChange(null)
  }, [onShownChange])

  // L'invité n'a aucune de ces fenêtres.
  useEffect(() => {
    if (canWrite && hasList) return whenIdle(() => void preloadHomeWindows())
  }, [canWrite, hasList])

  const sampleGroup = (alone: boolean) =>
    sample && sampleShown && (
      <SampleScene
        sample={sample}
        alone={alone}
        view={view}
        compact={compact}
        canWrite={canWrite}
        washesOf={covers.washesOf}
        onOpenScene={onOpenScene}
      />
    )

  if (scenes && scenes.length === 0) {
    return (
      <EmptySceneHome
        notice={notice}
        onCreateScene={onCreateScene}
        creating={creating}
        createError={createError}
        compact={compact}
      >
        {sampleGroup(true)}
      </EmptySceneHome>
    )
  }

  const resumeTint = couvertures && resumeScene ? sceneCover(resumeScene, { ...covers, index: null }).tint : null
  // Lavis de page de la vue Couvertures : la teinte de la scène à reprendre, sinon aucun.
  const homeWash = covers.washesOf(resumeTint)?.home

  return (
    <section
      ref={homeRef}
      data-testid="scene-home"
      data-view={view}
      aria-label="Accueil"
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        ...(compact ? { overflowY: 'auto' } : {}),
        ...(homeWash ? { background: homeWash } : {}),
      }}
    >
      <SceneHomeHeader
        summary={scenes && sceneHomeSummary(scenes)}
        tools={
          hasList && (
            <>
              <SceneHomeViewToggle view={view} compact={compact} onChange={setView} />
              {canWrite && (
                <SceneHomeExportsMenu
                  compact={compact}
                  onOpenLogs={() => actions.setShowExportLogsPanel(true)}
                  onOpenDownloadOptions={() => actions.setShowDownloadOptionsPanel(true)}
                />
              )}
            </>
          )
        }
        notice={notice}
        onCreateScene={onCreateScene}
        creating={creating}
        createError={createError}
        compact={compact}
      />

      {hasList ? (
        <SceneHomeFilterBar {...filterOptions} compact={compact} collectionActions={collectionActions} />
      ) : (
        <div aria-hidden="true" style={{ flex: 'none', borderTop: `1px solid ${redesignHairline.standard}` }} />
      )}
      {canWrite && hasList && actions.checkedCount > 0 && (
        <div style={compact ? { flex: 'none', position: 'sticky', top: 0, zIndex: 2 } : { flex: 'none' }}>
          <SceneHomeSelectionBar
            count={actions.checkedCount}
            allSelected={actions.allVisibleChecked}
            collections={collections}
            collectionsSettled={collectionsSettled}
            busy={actions.batchValidation.isValidating || actions.batch.isBatchExporting}
            addingToCollection={actions.isAddingToCollection}
            compact={compact}
            onToggleSelectAll={actions.toggleSelectAll}
            onValidate={actions.startValidate}
            onPreview={() => void actions.startPreview()}
            onExport={actions.startExport}
            onAddToCollection={(collectionId) => void actions.addCheckedToCollection(collectionId)}
            onClear={actions.clearSelection}
          />
        </div>
      )}
      {actions.batch.batchSummary && (
        <BatchExportSummaryBanner
          summary={actions.batch.batchSummary}
          isDownloading={actions.isBatchDownloading}
          onDismiss={actions.batch.dismissSummary}
          onRetryFailed={() => void actions.batch.retryFailedExports()}
          onDownloadAll={() => void actions.downloadAllExported()}
          titleOf={titleOf}
          onOpenDialogue={openFromReport}
        />
      )}
      {/* Titre, filtres et sélection restent en place ; REPRENDRE défile avec la liste. Au téléphone,
          ils prendraient la moitié de l'écran : toute la page défile, seule la sélection reste. */}
      <div
        data-testid="scene-home-scroll"
        style={{
          ...(compact ? { flex: 'none' } : { flex: 1, minHeight: 0, overflowY: 'auto' }),
          padding: `0 ${homeGutter(compact)}px`,
        }}
      >
        {offered && (
          <div style={{ paddingTop: 20 }}>
            {couvertures && !compact ? (
              <ResumeCard resume={offered.resume} scene={offered.scene} cover={covers} onResume={offered.run} />
            ) : (
              <ResumeLine
                resume={offered.resume}
                title={getDialogueDisplayTitle(offered.scene)}
                onResume={offered.run}
                compact={compact}
              />
            )}
          </div>
        )}
        {isLoading && !scenes && <p style={{ ...secondaryText, padding: '20px 0' }}>Chargement des scènes…</p>}
        {loadFailure && !scenes && (
          <RetryNotice message={loadFailure} onRetry={onRetryLoad} busy={retryingLoad} style={{ padding: '20px 0' }} />
        )}
        {hasList && shown.length === 0 && (
          <NoSceneMatches searchPending={searchPending} canCreate={Boolean(onCreateScene)} compact={compact} />
        )}
        {shown.length > 0 && (
          <SceneGrid view={view} compact={compact}>
            {shown.map((scene) => {
              const documentId = dialogueDocumentId(scene.filename)
              return (
                <SceneRow
                  key={scene.filename}
                  scene={scene}
                  compact={compact}
                  onOpen={() => onOpenScene(scene)}
                  selection={
                    canWrite
                      ? {
                          checked: actions.isChecked(documentId),
                          onChange: (checked) => actions.setChecked(documentId, checked),
                        }
                      : undefined
                  }
                  menu={
                    canWrite
                      ? { open: menu?.scene.filename === scene.filename, onOpen: openMenu, onClose: closeMenu }
                      : undefined
                  }
                  cover={couvertures ? covers : undefined}
                />
              )
            })}
          </SceneGrid>
        )}
        {hasList && !filtered && sampleGroup(false)}
      </div>
      {menu && (
        <DialogueListContextMenu
          key={menu.scene.filename}
          state={{ dialogue: menu.scene, clientX: menu.clientX, clientY: menu.clientY }}
          autoFocusFirstItem={menu.returnFocus !== null}
          onClose={closeMenu}
          onSelect={onOpenScene}
          onValidateSchema={actions.validateDocumentSchema}
          onDownload={(scene) => void actions.downloadDialogue(scene)}
          onDuplicate={(scene) => void copyScene(dialogueDocumentId(scene.filename))}
          duplicating={copying}
          onDeleted={async () => {
            refocusOnNextList()
            await onScenesChanged?.()
          }}
          onDeleteError={(message) => toast(`Suppression impossible : ${message}`, 'error')}
        />
      )}
      <DialogueBatchDialogs actions={actions} titleOf={titleOf} />
    </section>
  )
}
