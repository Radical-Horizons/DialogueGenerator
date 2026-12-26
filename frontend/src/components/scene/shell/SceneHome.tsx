/**
 * Accueil de `/scene` sans scène ouverte : board `Bibliotheque`, vue Liste (story 20.26 lot A),
 * et board `Etats` 06 quand il n'y a aucune scène (story 20.5, lot C). Totaux, « REPRENDRE »
 * (dernière scène laissée, `ui.sceneResume`), puis une ligne par scène : titre, extrait,
 * comptes, date et distribution. Barre « Filtrer et trier » (lot B) : filtrage et tri dans le
 * front sur le listing chargé, plus les ids de la recherche plein texte du serveur ; les totaux
 * et « REPRENDRE » portent toujours sur toute la liste. Lot C : fonctions de la liste des
 * dialogues (`useDialogueBatchActions`) — case de sélection dans la marge de chaque ligne, barre
 * « n SÉLECTIONNÉES », « Exports ▾ », actions du menu Collection, menu d'une scène (clic droit
 * ou « ⋯ »). Invité : ni case, ni barre, ni écriture de collection.
 *
 * Story 20.20 lot C (board `Ambiance`, écran `accueil`) : vue Couvertures par défaut, Liste
 * gardée sur ce poste (`sceneHomeStore.view`). Une carte par scène avec sa couverture
 * (`sceneCover`), mêmes gestes que la ligne ; carte REPRENDRE teintée du lieu. Au téléphone, la
 * reprise reste la ligne. Ambiance Aucune : cartes sans couverture, page sans lavis.
 *
 * Les blocs (ligne et carte d'une scène, reprise, distribution, cases) sont dans `home/`.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { listCollections } from '../../../api/collections'
import { useToast } from '../../shared'
import { toDocumentId } from '../../../hooks/useBatchUnityExport'
import { useDialogueBatchActions } from '../../../hooks/useDialogueBatchActions'
import { BatchExportSummaryBanner } from '../../unityDialogues/BatchExportSummaryBanner'
import { DialogueBatchDialogs } from '../../unityDialogues/DialogueBatchDialogs'
import { DialogueListContextMenu } from '../../unityDialogues/DialogueListContextMenu'
import { searchUnityDialogues } from '../../../api/dialogueSearch'
import { useSceneHomeStore } from '../../../store/sceneHomeStore'
import { effectiveTheme, useAppearanceStore } from '../../../store/appearanceStore'
import { useGddImageIndex } from '../../../store/gddImageStore'
import { useAmbianceLevel } from '../../../hooks/useSceneAmbiance'
import { useNarrowInlineSize } from '../../../hooks/useNarrowInlineSize'
import { homeWashes, type HomeWashes } from '../../../utils/sceneAmbiance'
import type { UnityDialogueMetadata } from '../../../types/api'
import { compareDialogueListEntries, type DialogueSizeAccessor } from '../../../utils/dialogueListSort'
import { getDialogueDisplayTitle, normalizeDialogueFilenameKey } from '../../../utils/formatDialogueTitle'
import { readSceneResume, type SceneResume } from '../../../utils/sceneResume'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { isSameScene } from '../../../utils/sceneRoute'
import { SceneHomeFilterBar, type SceneHomeCollectionActions } from './SceneHomeFilterBar'
import { SceneHomeExportsMenu, SceneHomeSelectionBar } from './SceneHomeSelectionBar'
import {
  filterScenes,
  hasActiveSceneFilters,
  liftVanishedFilters,
  sceneAuthorOptions,
  sceneCharacterOptions,
  sceneHomeShownLabel,
  sceneStateCounts,
} from '../../../utils/sceneHomeFilters'
import { sceneHomeSummary } from './sceneHomeModel'
import { sceneCover, sceneCoverWantsIndex } from './sceneCoverModel'
import { ErrorLine } from './home/ErrorLine'
import { HomeBackupAlert } from './home/HomeBackupAlert'
import { secondaryText } from './home/homeStyles'
import type { CoverContext, SceneMenuRequest } from './home/homeTypes'
import { NewSceneButton } from './home/NewSceneButton'
import { ResumeCard } from './home/ResumeCard'
import { ResumeLine } from './home/ResumeLine'
import { SceneHomeViewToggle } from './home/SceneHomeViewToggle'
import { SceneRow } from './home/SceneRow'

export const SCENE_HOME_EMPTY_TITLE = "Aucune scène pour l'instant."
export const SCENE_HOME_EMPTY_TEXT =
  "Une scène réunit un PNJ, un PJ et ce qui doit se passer ; le dialogue s'écrit ensuite, à la main ou avec le modèle."
export const SCENE_HOME_READ_ONLY = 'Lecture seule : la création de scènes demande un compte.'
export const SCENE_HOME_NO_MATCH_TITLE = 'Aucune scène ne correspond.'
export const SCENE_HOME_NO_MATCH_TEXT =
  "Les scènes qui répondent à la recherche et aux filtres s'affichent ici. Retirer un filtre, ou créer une nouvelle scène."

const SCENE_HOME_COLLECTIONS_QUERY_KEY = ['scene-home', 'collections'] as const
/** Même anti-rebond que la recherche plein texte de la liste des dialogues. */
export const SCENE_HOME_SEARCH_DEBOUNCE_MS = 300
export const SCENE_HOME_SEARCHING = 'Recherche…'
/** Vue Couvertures : trois cartes par rangée, deux sous cette largeur, une au téléphone. */
export const SCENE_HOME_TWO_COLUMNS_BELOW = 1100

/** « Plus longues / plus courtes » : les répliques que montre la ligne. */
const sceneSize: DialogueSizeAccessor = (scene) => scene.reply_count ?? scene.node_count

export interface SceneHomeProps {
  scenes: UnityDialogueMetadata[] | null
  isLoading: boolean
  loadError: boolean
  /** Absent pour l'invité : ni bouton, ni création. */
  onCreateScene?: () => void
  creating: boolean
  createError: string | null
  onOpenScene: (scene: UnityDialogueMetadata) => void
  /** « REPRENDRE » et ↵ : la scène dans la vue où elle a été laissée. */
  onResumeScene?: (resume: SceneResume) => void
  /** Avis en tête (scène demandée introuvable). */
  notice?: string | null
  /** < 768 px : distribution sous le texte, marges réduites. */
  compact?: boolean
  /** Pied de la barre d'état : « TOUTES LES SCÈNES AFFICHÉES » ou « n SUR N AFFICHÉES » ; `null` sans liste. */
  onShownChange?: (label: string | null) => void
  /** Compte écrivain : cases, barre de sélection, gestes de lot, écriture des collections. */
  canWrite?: boolean
  /** Une scène a été supprimée par son menu : le listing se relit. */
  onScenesChanged?: () => unknown
  /** « Ouvrir » d'une erreur du rapport de validation : la scène, son nœud fautif sélectionné. */
  onOpenSceneAt?: (documentId: string, focusNodeId?: string) => void
}

function isInteractive(el: Element): boolean {
  return (
    el.closest(
      'input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [role="combobox"], [role="button"]',
    ) !== null
  )
}

export function SceneHome({
  scenes,
  isLoading,
  loadError,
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
  const queryClient = useQueryClient()
  const filters = useSceneHomeStore((s) => s.filters)
  const sort = useSceneHomeStore((s) => s.sort)
  const setFilters = useSceneHomeStore((s) => s.setFilters)
  const clearFilters = useSceneHomeStore((s) => s.clearFilters)
  const view = useSceneHomeStore((s) => s.view)
  const setView = useSceneHomeStore((s) => s.setView)
  const hasList = Boolean(scenes && scenes.length > 0)
  const couvertures = view === 'couvertures'

  const { level } = useAmbianceLevel()
  const theme = useAppearanceStore((s) => effectiveTheme(s))
  // Index des images : en Pleine seulement (le hook ne demande rien sinon), et s'il y a une fiche.
  const wantsIndex = useMemo(() => couvertures && sceneCoverWantsIndex(scenes ?? []), [couvertures, scenes])
  const imageIndex = useGddImageIndex(wantsIndex)
  const coverContext = useMemo<CoverContext>(() => {
    const cache = new Map<string, HomeWashes>()
    return {
      level,
      index: imageIndex,
      washesOf: (tint) => {
        if (!tint || level === 'aucune') return null
        let washes = cache.get(tint)
        if (!washes) {
          washes = homeWashes(tint, theme, redesignSurface.base)
          cache.set(tint, washes)
        }
        return washes
      },
    }
  }, [level, imageIndex, theme])
  const { ref: gridRef, isNarrow: gridNarrow } = useNarrowInlineSize(SCENE_HOME_TWO_COLUMNS_BELOW)

  const collectionsQuery = useQuery({
    queryKey: SCENE_HOME_COLLECTIONS_QUERY_KEY,
    queryFn: listCollections,
    enabled: hasList,
    retry: false,
  })
  const collections = collectionsQuery.isError ? null : (collectionsQuery.data ?? null)

  const trimmedQuery = filters.query.trim()
  const [debouncedQuery, setDebouncedQuery] = useState(trimmedQuery)
  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedQuery(trimmedQuery), SCENE_HOME_SEARCH_DEBOUNCE_MS)
    return () => window.clearTimeout(handle)
  }, [trimmedQuery])
  const searchQuery = useQuery({
    queryKey: ['scene-home', 'search', debouncedQuery],
    queryFn: () => searchUnityDialogues(debouncedQuery),
    enabled: hasList && debouncedQuery !== '',
    retry: false,
  })
  // En échec, ou pour une autre requête que celle tapée, le filtre local reste seul juge.
  const searchIds = useMemo(
    () =>
      searchQuery.data && debouncedQuery === trimmedQuery
        ? new Set(searchQuery.data.document_ids.map((id) => normalizeDialogueFilenameKey(id)))
        : null,
    [searchQuery.data, debouncedQuery, trimmedQuery],
  )
  const collectionMembers = useMemo(() => {
    const active = collections?.find((c) => c.id === filters.collectionId)
    return active ? new Set(active.dialogue_ids.map((id) => normalizeDialogueFilenameKey(id))) : null
  }, [collections, filters.collectionId])

  const characters = useMemo(() => (scenes ? sceneCharacterOptions(scenes) : []), [scenes])
  const authors = useMemo(() => (scenes ? sceneAuthorOptions(scenes) : []), [scenes])
  const counts = useMemo(() => sceneStateCounts(scenes ?? []), [scenes])
  const visible = useMemo(
    () =>
      scenes
        ? filterScenes(scenes, filters, { searchIds, collectionMembers }).sort(compareDialogueListEntries(sort, sceneSize))
        : [],
    [scenes, filters, searchIds, collectionMembers, sort],
  )

  // Collection supprimée ailleurs, personnage ou auteur disparu du listing : le filtre est levé.
  const collectionsSettled = collectionsQuery.isSuccess || collectionsQuery.isError
  useEffect(() => {
    if (!scenes) return
    const patch = liftVanishedFilters(useSceneHomeStore.getState().filters, {
      collectionIds: collectionsSettled ? (collections ?? []).map((c) => c.id) : null,
      characters: characters.map((c) => c.value),
      authors: authors.map((a) => a.value),
    })
    if (patch) setFilters(patch)
  }, [scenes, collections, collectionsSettled, characters, authors, setFilters])

  const visibleIds = useMemo(() => visible.map((scene) => toDocumentId(scene.filename)), [visible])
  const listedIds = useMemo(() => (scenes ?? []).map((scene) => toDocumentId(scene.filename)), [scenes])
  const refreshCollections = useCallback(
    () => queryClient.invalidateQueries({ queryKey: SCENE_HOME_COLLECTIONS_QUERY_KEY }),
    [queryClient],
  )
  const liftDeletedCollection = useCallback(
    (collectionId: string) => {
      if (useSceneHomeStore.getState().filters.collectionId === collectionId) setFilters({ collectionId: null })
    },
    [setFilters],
  )
  const openFromReport = useCallback(
    (documentId: string, focusNodeId?: string) => {
      if (onOpenSceneAt) {
        onOpenSceneAt(documentId, focusNodeId)
        return
      }
      const match = scenes?.find((scene) => toDocumentId(scene.filename) === documentId)
      if (match) onOpenScene(match)
    },
    [onOpenSceneAt, onOpenScene, scenes],
  )
  const batchActions = useDialogueBatchActions({
    toast,
    visibleDocumentIds: visibleIds,
    listedDocumentIds: listedIds,
    onOpenFromReport: openFromReport,
    refreshCollections,
    onCollectionDeleted: liftDeletedCollection,
  })
  const collectionActions = useMemo<SceneHomeCollectionActions | undefined>(
    () =>
      canWrite
        ? {
            create: batchActions.createCollection,
            update: batchActions.updateCollection,
            delete: batchActions.deleteCollection,
          }
        : undefined,
    [canWrite, batchActions.createCollection, batchActions.updateCollection, batchActions.deleteCollection],
  )
  const [menu, setMenu] = useState<SceneMenuRequest | null>(null)
  const menuRef = useRef(menu)
  menuRef.current = menu
  const focusFirstScene = useCallback(() => {
    homeRef.current?.querySelector<HTMLElement>('[data-testid="scene-home-item"]')?.focus()
  }, [])
  const closeMenu = useCallback(() => {
    const returnFocus = menuRef.current?.returnFocus
    setMenu(null)
    if (!returnFocus) return
    if (returnFocus.isConnected) returnFocus.focus()
    else focusFirstScene()
  }, [focusFirstScene])
  // Scène supprimée : sa ligne peut disparaître après la fermeture du menu, et le focus avec elle.
  // Le listing relu sans elle rend le focus à la liste plutôt qu'à la page (où ↵ reprendrait une
  // scène) ; le drapeau ne vit que jusqu'à cette relecture.
  const refocusAfterDeleteRef = useRef(false)
  useEffect(() => {
    if (!refocusAfterDeleteRef.current) return
    refocusAfterDeleteRef.current = false
    const el = document.activeElement
    if (el && el !== document.body && el.isConnected) return
    focusFirstScene()
  }, [scenes, focusFirstScene])

  // Recherche serveur en attente : son résultat peut encore ajouter des scènes.
  const searchPending = trimmedQuery !== '' && (debouncedQuery !== trimmedQuery || searchQuery.isFetching)
  const shownLabel = scenes && scenes.length > 0 ? sceneHomeShownLabel(visible.length, scenes.length) : null
  useEffect(() => {
    // Pendant l'attente, le pied garde son compte précédent plutôt qu'un compte trop bas.
    if (searchPending && shownLabel !== null) return
    onShownChange?.(shownLabel)
  }, [onShownChange, shownLabel, searchPending])
  useEffect(() => {
    if (!onShownChange) return
    return () => onShownChange(null)
  }, [onShownChange])
  // Lue après montage : la scène qu'on vient de quitter écrit sa reprise en se démontant.
  const [resume, setResume] = useState<SceneResume | null>(null)
  useEffect(() => {
    setResume(readSceneResume())
  }, [])

  const resumeEntry = resume && scenes ? scenes.find((s) => isSameScene(s.filename, resume.sceneId)) : undefined
  const resumable = resume && resumeEntry && onResumeScene ? resume : null
  // Sous les filtres : dès qu'un filtre agit, les résultats viennent en premier.
  const resumeShown = resumable !== null && !hasActiveSceneFilters(filters)

  // ↵ hors champ et hors bouton : reprendre la dernière scène.
  const resumeRef = useRef<(() => void) | null>(null)
  resumeRef.current = resumeShown && resumable && onResumeScene ? () => onResumeScene(resumable) : null
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || event.repeat || event.isComposing || event.defaultPrevented) return
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      const run = resumeRef.current
      if (!run) return
      if (document.querySelector('[aria-modal="true"], [role="alertdialog"]')) return
      const el = document.activeElement
      const onHome = !el || el === document.body || (homeRef.current?.contains(el) && !isInteractive(el))
      if (!onHome) return
      event.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const noticeLine = notice ? (
    <p role="alert" style={{ ...secondaryText, fontSize: '13px' }}>
      {notice}
    </p>
  ) : null
  const gutter = compact ? 14 : 40

  // Board `Etats` 06 : le premier écran dit ce qu'est une scène et ne propose qu'un geste.
  if (scenes && scenes.length === 0) {
    return (
      <section
        ref={homeRef}
        data-testid="scene-home"
        aria-label="Accueil"
        style={{
          flex: 1,
          minWidth: 0,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          padding: compact ? '20px 14px' : '20px 34px',
        }}
      >
        {noticeLine}
        <HomeBackupAlert compact={compact} />
        <h1
          style={{
            margin: '0 0 9px',
            fontFamily: redesignFont.serif,
            fontWeight: 400,
            fontSize: '26px',
            lineHeight: 1.15,
            color: redesignText.strong,
          }}
        >
          {SCENE_HOME_EMPTY_TITLE}
        </h1>
        <p style={{ ...secondaryText, margin: '0 0 20px', maxWidth: 320 }}>{SCENE_HOME_EMPTY_TEXT}</p>
        {onCreateScene ? (
          <NewSceneButton onClick={onCreateScene} creating={creating} />
        ) : (
          <p style={secondaryText}>{SCENE_HOME_READ_ONLY}</p>
        )}
        {createError && (
          <div style={{ marginTop: 9 }}>
            <ErrorLine message={createError} />
          </div>
        )}
      </section>
    )
  }

  const summary = scenes ? sceneHomeSummary(scenes) : null
  const resumeTint =
    couvertures && resumeEntry ? sceneCover(resumeEntry, { level, index: null }).tint : null
  // Lavis de page de la vue Couvertures : la teinte de la scène à reprendre, sinon aucun.
  const homeWash = coverContext.washesOf(resumeTint)?.home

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
      <div
        style={{
          flex: 'none',
          padding: `26px ${gutter}px 20px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 20,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 20, rowGap: 9, minWidth: 0 }}>
            <h1
              style={{
                margin: 0,
                fontFamily: redesignFont.serif,
                fontWeight: 400,
                fontSize: '34px',
                lineHeight: 1,
                color: redesignText.strong,
              }}
            >
              Scènes
            </h1>
            {summary && (
              <span
                data-testid="scene-home-summary"
                style={{
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  letterSpacing: '0.08em',
                  color: redesignText.label,
                  whiteSpace: 'nowrap',
                }}
              >
                {summary}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
            {hasList && <SceneHomeViewToggle view={view} compact={compact} onChange={setView} />}
            {hasList && (
              <SceneHomeExportsMenu
                compact={compact}
                onOpenLogs={canWrite ? () => batchActions.setShowExportLogsPanel(true) : undefined}
                onOpenExportOptions={() => batchActions.batch.setShowOptionsPanel(true)}
                onOpenDownloadOptions={() => batchActions.setShowDownloadOptionsPanel(true)}
              />
            )}
            {onCreateScene ? (
              <NewSceneButton onClick={onCreateScene} creating={creating} />
            ) : (
              <p style={{ ...secondaryText, fontSize: '12.5px' }}>{SCENE_HOME_READ_ONLY}</p>
            )}
          </div>
        </div>
        {createError && <ErrorLine message={createError} />}
        {noticeLine}
        <HomeBackupAlert compact={compact} />
      </div>

      {hasList ? (
        <SceneHomeFilterBar
          collections={collections}
          characters={characters}
          authors={authors}
          counts={counts}
          compact={compact}
          collectionActions={collectionActions}
        />
      ) : (
        <div aria-hidden="true" style={{ flex: 'none', borderTop: `1px solid ${redesignHairline.standard}` }} />
      )}
      {canWrite && hasList && batchActions.checkedCount > 0 && (
        <div style={compact ? { flex: 'none', position: 'sticky', top: 0, zIndex: 2 } : { flex: 'none' }}>
          <SceneHomeSelectionBar
            count={batchActions.checkedCount}
            allSelected={batchActions.allVisibleChecked}
            collections={collections}
            busy={batchActions.batchValidation.isValidating || batchActions.batch.isBatchExporting}
            addingToCollection={batchActions.isAddingToCollection}
            compact={compact}
            onToggleSelectAll={batchActions.toggleSelectAll}
            onValidate={batchActions.startValidate}
            onPreview={() => void batchActions.startPreview()}
            onExport={batchActions.startExport}
            onAddToCollection={(collectionId) => void batchActions.addCheckedToCollection(collectionId)}
            onClear={batchActions.clearSelection}
          />
        </div>
      )}
      {batchActions.batch.batchSummary && (
        <BatchExportSummaryBanner
          summary={batchActions.batch.batchSummary}
          isDownloading={batchActions.isBatchDownloading}
          onDismiss={batchActions.batch.dismissSummary}
          onRetryFailed={() => void batchActions.batch.retryFailedExports()}
          onDownloadAll={() => void batchActions.downloadAllExported()}
        />
      )}
      {/* Titre, filtres et sélection restent en place ; REPRENDRE défile avec la liste. Au téléphone,
          ils prendraient la moitié de l'écran : toute la page défile, seule la sélection reste. */}
      <div
        data-testid="scene-home-scroll"
        style={{
          ...(compact ? { flex: 'none' } : { flex: 1, minHeight: 0, overflowY: 'auto' }),
          padding: `0 ${gutter}px`,
        }}
      >
        {resumeShown && resumeEntry && resumable && (
          <div style={{ paddingTop: 20 }}>
            {couvertures && !compact ? (
              <ResumeCard
                resume={resumable}
                scene={resumeEntry}
                cover={coverContext}
                onResume={() => onResumeScene?.(resumable)}
              />
            ) : (
              <ResumeLine
                resume={resumable}
                title={getDialogueDisplayTitle(resumeEntry)}
                onResume={() => onResumeScene?.(resumable)}
                compact={compact}
              />
            )}
          </div>
        )}
        {isLoading && !scenes && <p style={{ ...secondaryText, padding: '20px 0' }}>Chargement des scènes…</p>}
        {loadError && !scenes && (
          <p role="alert" style={{ ...secondaryText, padding: '20px 0' }}>
            Les scènes n'ont pas pu être lues.
          </p>
        )}
        {hasList && visible.length === 0 && searchPending && (
          <p data-testid="scene-home-searching" role="status" style={{ ...secondaryText, padding: '34px 0' }}>
            {SCENE_HOME_SEARCHING}
          </p>
        )}
        {hasList && visible.length === 0 && !searchPending && (
          <div
            data-testid="scene-home-no-match"
            style={{ padding: '34px 0', display: 'flex', flexDirection: 'column', gap: 9, maxWidth: 520 }}
          >
            <span style={{ fontFamily: redesignFont.serif, fontSize: '20px', color: redesignText.strong }}>
              {SCENE_HOME_NO_MATCH_TITLE}
            </span>
            <p style={secondaryText}>{SCENE_HOME_NO_MATCH_TEXT}</p>
            <button
              type="button"
              data-testid="scene-home-clear-filters"
              onClick={clearFilters}
              style={{
                alignSelf: 'flex-start',
                marginTop: 5,
                height: compact ? 44 : 30,
                padding: '0 12px',
                borderRadius: 6,
                border: `1px solid ${redesignControl.border}`,
                background: 'transparent',
                color: redesignText.body,
                fontFamily: 'inherit',
                fontSize: '12.5px',
                cursor: 'pointer',
              }}
            >
              Retirer les filtres
            </button>
          </div>
        )}
        {visible.length > 0 && (
          <div ref={gridRef}>
          <ol
            aria-label="Toutes les scènes"
            data-view={view}
            style={
              couvertures
                ? {
                    listStyle: 'none',
                    margin: 0,
                    padding: '20px 0',
                    display: 'grid',
                    gridTemplateColumns: `repeat(${compact ? 1 : gridNarrow ? 2 : 3}, minmax(0, 1fr))`,
                    gap: 18,
                    alignItems: 'start',
                  }
                : { listStyle: 'none', margin: 0, padding: 0 }
            }
          >
            {visible.map((scene) => {
              const documentId = toDocumentId(scene.filename)
              return (
                <SceneRow
                  key={scene.filename}
                  scene={scene}
                  compact={compact}
                  onOpen={() => onOpenScene(scene)}
                  selection={
                    canWrite
                      ? {
                          checked: batchActions.isChecked(documentId),
                          onChange: (checked) => batchActions.setChecked(documentId, checked),
                        }
                      : undefined
                  }
                  menuOpen={menu?.scene.filename === scene.filename}
                  onOpenMenu={setMenu}
                  onCloseMenu={closeMenu}
                  cover={couvertures ? coverContext : undefined}
                />
              )
            })}
          </ol>
          </div>
        )}
      </div>
      {menu && (
        <DialogueListContextMenu
          key={menu.scene.filename}
          state={{ dialogue: menu.scene, clientX: menu.clientX, clientY: menu.clientY }}
          autoFocusFirstItem={menu.returnFocus !== null}
          onClose={closeMenu}
          onSelect={onOpenScene}
          onValidateSchema={batchActions.validateDocumentSchema}
          onDownload={(scene) => void batchActions.downloadDialogue(scene)}
          onDeleted={
            onScenesChanged
              ? async () => {
                  refocusAfterDeleteRef.current = true
                  await onScenesChanged()
                }
              : undefined
          }
          onDeleteError={(message) => toast(`Suppression impossible : ${message}`, 'error')}
        />
      )}
      <DialogueBatchDialogs actions={batchActions} />
    </section>
  )
}
