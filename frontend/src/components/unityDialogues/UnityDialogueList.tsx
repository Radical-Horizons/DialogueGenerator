/**
 * Composant pour afficher la liste des dialogues Unity avec recherche.
 *
 * Consomme le hook partagé `useDialogueListData` (Story 17.7) ; conserve
 * la gestion locale du raccourci `/` (focus champ recherche) et de
 * l'exposition du `refresh()` via ref impérative.
 */
import { useCallback, useEffect, useImperativeHandle, forwardRef, useMemo, useRef, useState } from 'react'
import { theme } from '../../theme'
import { remSize } from '../../theme/uiTypography'
import type { UnityDialogueMetadata } from '../../types/api'
import { useAuthStore } from '../../store/authStore'
import { UnityDialogueItem } from './UnityDialogueItem'
import {
  DialogueListContextMenu,
  type DialogueListContextMenuState,
} from './DialogueListContextMenu'
import { SELECT_ARROW_FONT_SIZE, StyledSelect } from '../shared/StyledSelect'
import { useDialogueListData } from '../../hooks/useDialogueListData'
import {
  normalizeDialogueFilenameKey,
  titleToDocumentId,
} from '../../utils/formatDialogueTitle'
import { useToast, Badge } from '../shared'
import { toDocumentId } from '../../hooks/useBatchUnityExport'
import { useDialogueBatchActions } from '../../hooks/useDialogueBatchActions'
import { useRegisterUnityBatchExportMenu } from '../../hooks/useRegisterUnityBatchExportMenu'
import { BatchExportSummaryBanner } from './BatchExportSummaryBanner'
import { CollectionManager } from './CollectionManager'
import { DialogueBatchDialogs } from './DialogueBatchDialogs'
import * as collectionsAPI from '../../api/collections'
import type { DialogueCollection } from '../../api/collections'
import { getErrorMessage } from '../../types/errors'
import {
  DIALOGUE_DATE_PERIOD_LABELS,
  type DialogueDatePeriod,
} from '../../utils/dialogueListFilters'
import * as documentsAPI from '../../api/documents'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignSpacing,
  redesignText,
} from '../../theme/redesignTokens'

interface UnityDialogueListProps {
  onSelectDialogue: (dialogue: UnityDialogueMetadata | null) => void
  selectedFilename: string | null
  /** Ouverture depuis le rapport de validation batch (focus nœud optionnel). */
  onOpenValidatedDialogue?: (documentId: string, focusNodeId?: string) => void
}

export interface UnityDialogueListRef {
  refresh: () => void | Promise<void>
}

export const UnityDialogueList = forwardRef<UnityDialogueListRef, UnityDialogueListProps>(
  function UnityDialogueList(
    { onSelectDialogue, selectedFilename, onOpenValidatedDialogue },
    ref
  ) {
  const toast = useToast()
  const isGuest = useAuthStore((s) => s.user?.role === 'guest')
  const {
    filteredDialogues,
    paginatedDialogues,
    total,
    filteredCount,
    searchQuery,
    setSearchQuery,
    datePeriod,
    setDatePeriod,
    authorId,
    setAuthorId,
    availableAuthors,
    hasActiveFilters,
    resetFilters,
    activeCollectionId,
    setActiveCollectionFilter,
    sortType,
    setSortType,
    page,
    totalPages,
    setPage,
    isLoading,
    error,
    refresh,
  } = useDialogueListData()
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [contextMenu, setContextMenu] = useState<DialogueListContextMenuState | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  /** Repli date/auteur (disclosure) : évite que 4 contrôles se battent pour la largeur d'un rail étroit. */
  const [showFilters, setShowFilters] = useState(false)
  const [collections, setCollections] = useState<DialogueCollection[]>([])
  const [collectionsLoading, setCollectionsLoading] = useState(false)
  const [addToCollectionId, setAddToCollectionId] = useState('')

  const filteredDocumentIds = useMemo(
    () => filteredDialogues.map((d) => toDocumentId(d.filename)),
    [filteredDialogues],
  )

  const handleItemContextMenu = useCallback(
    (dialogue: UnityDialogueMetadata, e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      setContextMenu({ dialogue, clientX: e.clientX, clientY: e.clientY })
    },
    [],
  )

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return
      }
      if (e.key === '/') {
        e.preventDefault()
        searchInputRef.current?.focus()
        searchInputRef.current?.select()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  useImperativeHandle(ref, () => ({
    refresh,
  }), [refresh])

  // La réponse peut arriver après le démontage (changement de section, fin de test) :
  // un setState sur un composant démonté, sous jsdom détruit, fait échouer la CI.
  const isMountedRef = useRef(true)
  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  const refreshCollections = useCallback(async () => {
    setCollectionsLoading(true)
    try {
      const next = await collectionsAPI.listCollections()
      if (isMountedRef.current) setCollections(next)
    } catch (err) {
      if (isMountedRef.current) toast(getErrorMessage(err), 'error')
    } finally {
      if (isMountedRef.current) setCollectionsLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void refreshCollections()
  }, [refreshCollections])

  // Resynchroniser les membres du filtre actif après un refresh collections.
  useEffect(() => {
    if (!activeCollectionId) return
    if (collectionsLoading) return
    const current = collections.find((item) => item.id === activeCollectionId)
    if (current) {
      setActiveCollectionFilter(current.id, current.dialogue_ids)
    } else {
      setActiveCollectionFilter(null)
    }
  }, [
    activeCollectionId,
    collections,
    collectionsLoading,
    setActiveCollectionFilter,
  ])

  const collectionsByDocumentId = useMemo(
    () => collectionsAPI.buildDocumentCollectionMap(collections),
    [collections]
  )

  const handleSelectCollection = useCallback(
    (collection: DialogueCollection | null) => {
      if (!collection) {
        setActiveCollectionFilter(null)
        return
      }
      setActiveCollectionFilter(collection.id, collection.dialogue_ids)
    },
    [setActiveCollectionFilter]
  )

  const handleCollectionBadgeClick = useCallback(
    (collectionId: string) => {
      const collection = collections.find((item) => item.id === collectionId)
      if (!collection) return
      setActiveCollectionFilter(collection.id, collection.dialogue_ids)
    },
    [collections, setActiveCollectionFilter]
  )

  const handleCollectionDeleted = useCallback(
    (collectionId: string) => {
      if (activeCollectionId === collectionId) setActiveCollectionFilter(null)
    },
    [activeCollectionId, setActiveCollectionFilter],
  )

  const handleOpenFromValidationReport = useCallback(
    (documentId: string, focusNodeId?: string) => {
      if (onOpenValidatedDialogue) {
        onOpenValidatedDialogue(documentId, focusNodeId)
        return
      }
      const match = filteredDialogues.find(
        (d) => toDocumentId(d.filename) === documentId
      )
      if (match) onSelectDialogue(match)
      else {
        onSelectDialogue({
          filename: `${documentId}.json`,
          file_path: '',
          size_bytes: 0,
          modified_time: new Date().toISOString(),
        })
      }
    },
    [filteredDialogues, onOpenValidatedDialogue, onSelectDialogue]
  )

  const batchActions = useDialogueBatchActions({
    toast,
    visibleDocumentIds: filteredDocumentIds,
    onOpenFromReport: handleOpenFromValidationReport,
    refreshCollections,
    onCollectionDeleted: handleCollectionDeleted,
  })
  const { batch, batchValidation } = batchActions

  const handleAddCheckedToCollection = useCallback(async () => {
    if (await batchActions.addCheckedToCollection(addToCollectionId)) {
      setAddToCollectionId('')
    }
  }, [addToCollectionId, batchActions])

  const handleItemClick = (dialogue: UnityDialogueMetadata) => {
    if (
      selectedFilename &&
      normalizeDialogueFilenameKey(selectedFilename) === normalizeDialogueFilenameKey(dialogue.filename)
    ) {
      onSelectDialogue(null)
    } else {
      onSelectDialogue(dialogue)
    }
  }

  const handleCreateDialogue = useCallback(async () => {
    const requestedTitle = window.prompt('Titre du nouveau dialogue')
    if (requestedTitle === null) return
    const title = requestedTitle.trim()
    const documentId = titleToDocumentId(title)
    if (!documentId) {
      toast('Le titre doit contenir au moins une lettre ou un chiffre.', 'error')
      return
    }
    setIsCreating(true)
    try {
      await documentsAPI.putDocument(documentId, {
        document: { schemaVersion: '1.2.0', title, nodes: [] },
        revision: 1,
        validationMode: 'draft',
        createOnly: true,
      })
      await refresh()
      onSelectDialogue({
        filename: `${documentId}.json`,
        file_path: '',
        size_bytes: 0,
        modified_time: new Date().toISOString(),
        title,
        capabilities: {
          can_read: true,
          can_edit: true,
          can_delete: true,
          is_owner: true,
        },
      })
    } catch (error) {
      toast(`Création impossible : ${getErrorMessage(error)}`, 'error')
    } finally {
      setIsCreating(false)
    }
  }, [onSelectDialogue, refresh, toast])

  const {
    toggleSelectAll,
    startExport,
    startPreview,
    setShowExportLogsPanel,
    setShowDownloadOptionsPanel,
  } = batchActions
  const batchMenuActions = useMemo(
    () => ({
      onToggleSelectAll: toggleSelectAll,
      onStartExport: startExport,
      onStartPreview: () => {
        void startPreview()
      },
      onCancelExport: batch.cancelBatchExport,
      onToggleBatchOptions: () => batch.setShowOptionsPanel(!batch.showOptionsPanel),
      onOpenExportLogs: () => setShowExportLogsPanel(true),
      onToggleDownloadOptions: () => setShowDownloadOptionsPanel((open) => !open),
    }),
    [
      batch,
      toggleSelectAll,
      startExport,
      startPreview,
      setShowExportLogsPanel,
      setShowDownloadOptionsPanel,
    ],
  )

  useRegisterUnityBatchExportMenu({
    filteredCount: filteredCount,
    checkedCount: batchActions.checkedCount,
    isBatchExporting: batch.isBatchExporting,
    batchProgress: batch.batchProgress,
    showBatchOptionsPanel: batch.showOptionsPanel,
    showDownloadOptionsPanel: batchActions.showDownloadOptionsPanel,
    actions: batchMenuActions,
  })

  if (isLoading) {
    return (
      <div style={{ padding: '0.65rem', textAlign: 'center', fontSize: remSize('body'), color: theme.text.secondary }}>
        <div>Chargement des dialogues Unity...</div>
      </div>
    )
  }

  if (error) {
    return (
      <div
        style={{
          padding: '1rem',
          color: theme.state.error.color,
          backgroundColor: theme.state.error.background,
          borderRadius: '4px',
        }}
      >
        {error}
        <button
          onClick={() => void refresh()}
          style={{
            marginTop: '0.5rem',
            padding: '0.5rem 1rem',
            border: `1px solid ${theme.border.primary}`,
            borderRadius: '4px',
            backgroundColor: theme.button.default.background,
            color: theme.button.default.color,
            cursor: 'pointer',
          }}
        >
          Réessayer
        </button>
      </div>
    )
  }

  return (
    <div
      data-testid="unity-dialogue-list"
      style={{ display: 'flex', flexDirection: 'column', height: '100%', minWidth: 0 }}
    >
      {/* Ecran 2e : « DIALOGUES — N ... nouveau », puis une ligne de recherche nue.
          Le seul bouton plein de l'ecran est « Generer la suite » (inspecteur) :
          la creation redevient un lien, sans rien perdre de sa fonction. */}
      <div
        style={{
          padding: `${redesignSpacing.md}px ${redesignSpacing.md}px ${redesignSpacing.sm}px`,
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <div style={{ marginBottom: '0.45rem' }}>
          <CollectionManager
            collections={collections}
            activeCollectionId={activeCollectionId}
            isGuest={isGuest}
            isLoading={collectionsLoading}
            checkedCount={batchActions.checkedCount}
            onSelect={handleSelectCollection}
            onCreate={batchActions.createCollection}
            onUpdate={batchActions.updateCollection}
            onDelete={batchActions.deleteCollection}
          />
        </div>
        <div
          style={{
            display: 'flex',
            gap: '0.6rem',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            marginBottom: `${redesignSpacing.sm}px`,
          }}
        >
          <span
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: redesignText.label,
              whiteSpace: 'nowrap',
            }}
          >
            Dialogues — {filteredCount}
            {searchQuery ? ` / ${total}` : ''}
          </span>
          <button
            type="button"
            data-testid="create-dialogue-button"
            disabled={isCreating || isGuest}
            hidden={isGuest}
            onClick={() => void handleCreateDialogue()}
            style={{
              border: 'none',
              background: 'none',
              padding: 0,
              fontSize: remSize('caption'),
              color: redesignText.label,
              cursor: isCreating || isGuest ? 'not-allowed' : 'pointer',
              flexShrink: 0,
              display: isGuest ? 'none' : undefined,
            }}
          >
            {isCreating ? 'création…' : 'nouveau'}
          </button>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Chercher un dialogue…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: '1 1 auto',
              minWidth: 0,
              padding: 0,
              fontSize: '13.5px',
              border: 'none',
              outline: 'none',
              backgroundColor: 'transparent',
              color: theme.text.primary,
            }}
          />
          <StyledSelect
            value={sortType}
            onChange={(e) => setSortType(e.target.value as typeof sortType)}
            style={{
              padding: 0,
              border: 'none',
              backgroundColor: 'transparent',
              color: redesignText.label,
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              flexShrink: 0,
            }}
            wrapperStyle={{ width: 'auto', flexShrink: 0 }}
            title="Trier les dialogues"
          >
            <option value="date-desc">Date (récent)</option>
            <option value="date-asc">Date (ancien)</option>
            <option value="name-asc">Nom (A-Z)</option>
            <option value="name-desc">Nom (Z-A)</option>
            <option value="size-desc">Taille (grand)</option>
            <option value="size-asc">Taille (petit)</option>
          </StyledSelect>
          <button
            type="button"
            data-testid="unity-dialogue-filters-toggle"
            onClick={() => setShowFilters((v) => !v)}
            title="Filtrer par date de création ou par auteur"
            style={{
              flexShrink: 0,
              border: 'none',
              background: 'none',
              padding: 0,
              cursor: 'pointer',
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color:
                showFilters || datePeriod !== 'all' || authorId
                  ? redesignAccent.base
                  : redesignText.label,
              whiteSpace: 'nowrap',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3em',
            }}
          >
            Filtres
            <span aria-hidden="true" style={{ fontSize: SELECT_ARROW_FONT_SIZE, lineHeight: 1 }}>
              {showFilters ? '▼' : '▶'}
            </span>
          </button>
        </div>

        {showFilters && (
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            <StyledSelect
              data-testid="unity-dialogue-filter-period"
              value={datePeriod}
              onChange={(e) =>
                setDatePeriod(e.target.value as DialogueDatePeriod)
              }
              style={{
                padding: '0.4rem 0.5rem',
                border: `1px solid ${theme.input.border}`,
                borderRadius: '6px',
                backgroundColor: theme.input.background,
                color: theme.input.color,
                fontSize: remSize('small'),
              }}
              wrapperStyle={{ flex: '1 1 0%', minWidth: 0 }}
              title="Filtrer par date de création"
            >
              {(Object.keys(DIALOGUE_DATE_PERIOD_LABELS) as DialogueDatePeriod[]).map(
                (key) => (
                  <option key={key} value={key}>
                    {DIALOGUE_DATE_PERIOD_LABELS[key]}
                  </option>
                )
              )}
            </StyledSelect>
            <StyledSelect
              data-testid="unity-dialogue-filter-author"
              value={authorId ?? ''}
              onChange={(e) => setAuthorId(e.target.value || null)}
              style={{
                padding: '0.4rem 0.5rem',
                border: `1px solid ${theme.input.border}`,
                borderRadius: '6px',
                backgroundColor: theme.input.background,
                color: theme.input.color,
                fontSize: remSize('small'),
              }}
              wrapperStyle={{ flex: '1 1 0%', minWidth: 0 }}
              title="Filtrer par auteur"
            >
              <option value="">Tous les auteurs</option>
              {availableAuthors.map((author) => (
                <option key={author.id} value={author.id}>
                  {author.username}
                </option>
              ))}
            </StyledSelect>
          </div>
        )}

        {(hasActiveFilters || searchQuery.trim()) && (
          <div
            data-testid="unity-dialogue-active-filters"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.35rem',
              alignItems: 'center',
              marginBottom: '0.35rem',
            }}
          >
            {datePeriod !== 'all' && (
              <Badge
                data-testid="unity-dialogue-filter-badge-period"
                variant="info"
                size="sm"
                onClick={() => setDatePeriod('all')}
                title="Retirer le filtre date"
              >
                {DIALOGUE_DATE_PERIOD_LABELS[datePeriod]} ×
              </Badge>
            )}
            {authorId && (
              <Badge
                data-testid="unity-dialogue-filter-badge-author"
                variant="info"
                size="sm"
                onClick={() => setAuthorId(null)}
                title="Retirer le filtre auteur"
              >
                {(
                  availableAuthors.find((a) => a.id === authorId)?.username ??
                  authorId
                )}{' '}
                ×
              </Badge>
            )}
            {activeCollectionId && (
              <Badge
                data-testid="unity-dialogue-filter-badge-collection"
                variant="info"
                size="sm"
                onClick={() => setActiveCollectionFilter(null)}
                title="Retirer le filtre collection"
              >
                {(
                  collections.find((c) => c.id === activeCollectionId)?.name ??
                  'Collection'
                )}{' '}
                ×
              </Badge>
            )}
            {hasActiveFilters && (
              <button
                type="button"
                data-testid="unity-dialogue-filters-reset"
                onClick={resetFilters}
                style={{
                  padding: '0.15rem 0.45rem',
                  border: 'none',
                  background: 'transparent',
                  color: theme.text.secondary,
                  cursor: 'pointer',
                  fontSize: remSize('small'),
                  textDecoration: 'underline',
                }}
              >
                Réinitialiser
              </button>
            )}
          </div>
        )}

        <div style={{ fontSize: remSize('small'), color: theme.text.secondary }}>
          {filteredCount} dialogue{filteredCount !== 1 ? 's' : ''}
          {(searchQuery || hasActiveFilters) && ` (sur ${total} total)`}
        </div>

        {!isGuest && batchActions.checkedCount > 0 && (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.35rem',
              alignItems: 'center',
              marginTop: '0.4rem',
            }}
          >
            <button
              type="button"
              data-testid="batch-validate-start"
              disabled={batchValidation.isValidating || batch.isBatchExporting}
              onClick={batchActions.startValidate}
              style={{
                padding: '0.35rem 0.6rem',
                border: `1px solid ${theme.border.primary}`,
                borderRadius: '6px',
                backgroundColor: theme.button.secondary.background,
                color: theme.button.secondary.color,
                cursor: 'pointer',
                fontSize: remSize('small'),
              }}
            >
              Valider en batch ({batchActions.checkedCount})
            </button>
          </div>
        )}

        {!isGuest && batchActions.checkedCount > 0 && collections.length > 0 && (
          <div
            data-testid="unity-dialogue-add-to-collection"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.35rem',
              alignItems: 'center',
              marginTop: '0.4rem',
            }}
          >
            <StyledSelect
              data-testid="unity-dialogue-add-to-collection-select"
              value={addToCollectionId}
              onChange={(e) => setAddToCollectionId(e.target.value)}
              style={{
                padding: '0.35rem 0.45rem',
                border: `1px solid ${theme.input.border}`,
                borderRadius: '6px',
                backgroundColor: theme.input.background,
                color: theme.input.color,
                fontSize: remSize('small'),
              }}
              wrapperStyle={{ width: 'auto', flex: '1 1 140px' }}
              title="Ajouter la sélection à une collection"
            >
              <option value="">Ajouter à une collection…</option>
              {collections.map((collection) => (
                <option key={collection.id} value={collection.id}>
                  {collection.icon ? `${collection.icon} ` : ''}
                  {collection.name}
                </option>
              ))}
            </StyledSelect>
            <button
              type="button"
              data-testid="unity-dialogue-add-to-collection-submit"
              disabled={!addToCollectionId || batchActions.isAddingToCollection}
              onClick={() => {
                void handleAddCheckedToCollection()
              }}
              style={{
                padding: '0.35rem 0.6rem',
                border: `1px solid ${theme.button.primary.background}`,
                borderRadius: '6px',
                backgroundColor: theme.button.primary.background,
                color: theme.button.primary.color,
                cursor:
                  !addToCollectionId || batchActions.isAddingToCollection
                    ? 'not-allowed'
                    : 'pointer',
                fontSize: remSize('small'),
              }}
            >
              {batchActions.isAddingToCollection ? 'Ajout…' : 'Ajouter'}
            </button>
          </div>
        )}
      </div>

      {batch.batchSummary && (
        <BatchExportSummaryBanner
          summary={batch.batchSummary}
          isDownloading={batchActions.isBatchDownloading}
          onDismiss={batch.dismissSummary}
          onRetryFailed={() => {
            void batch.retryFailedExports()
          }}
          onDownloadAll={() => {
            void batchActions.downloadAllExported()
          }}
        />
      )}

      <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '0.5rem', minHeight: 0 }}>
        {filteredDialogues.length === 0 ? (
          <div style={{ padding: '0.75rem', textAlign: 'center', fontSize: remSize('body'), color: theme.text.secondary }}>
            {searchQuery.trim() || hasActiveFilters
              ? 'Aucun dialogue trouvé'
              : 'Aucun dialogue Unity'}
          </div>
        ) : (
          paginatedDialogues.map((dialogue) => {
            const docId = toDocumentId(dialogue.filename)
            return (
            <UnityDialogueItem
              key={dialogue.filename}
              dialogue={dialogue}
              onClick={() => handleItemClick(dialogue)}
              onContextMenu={(e) => handleItemContextMenu(dialogue, e)}
              isSelected={
                !!selectedFilename &&
                normalizeDialogueFilenameKey(selectedFilename) === normalizeDialogueFilenameKey(dialogue.filename)
              }
              searchQuery={searchQuery}
              batchMode
              isChecked={batchActions.isChecked(docId)}
              onCheckChange={(checked) => batchActions.setChecked(docId, checked)}
              collections={collectionsByDocumentId.get(normalizeDialogueFilenameKey(dialogue.filename))?.map((c) => ({
                id: c.id,
                name: c.name,
                icon: c.icon,
              }))}
              onCollectionClick={handleCollectionBadgeClick}
            />
            )
          })
        )}
      </div>
      {totalPages > 1 && (
        <div
          data-testid="unity-dialogue-pagination"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            padding: '0.5rem',
            borderTop: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.background.panelHeader,
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            data-testid="unity-dialogue-pagination-prev"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            style={{
              padding: '0.35rem 0.6rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: page <= 1 ? 'not-allowed' : 'pointer',
              opacity: page <= 1 ? 0.5 : 1,
            }}
          >
            Précédent
          </button>
          <span
            data-testid="unity-dialogue-pagination-indicator"
            style={{ fontSize: remSize('small'), color: theme.text.secondary }}
          >
            Page {page} sur {totalPages} — Total : {filteredCount}
          </span>
          <button
            type="button"
            data-testid="unity-dialogue-pagination-next"
            disabled={page >= totalPages}
            onClick={() => setPage(page + 1)}
            style={{
              padding: '0.35rem 0.6rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: page >= totalPages ? 'not-allowed' : 'pointer',
              opacity: page >= totalPages ? 0.5 : 1,
            }}
          >
            Suivant
          </button>
        </div>
      )}
      {contextMenu && (
        <DialogueListContextMenu
          state={contextMenu}
          onClose={() => setContextMenu(null)}
          onSelect={(dialogue) => onSelectDialogue(dialogue)}
          onValidateSchema={batchActions.validateDocumentSchema}
          onDownload={(dialogue) => {
            void batchActions.downloadDialogue(dialogue)
          }}
          onDeleted={() => refresh()}
        />
      )}
      <DialogueBatchDialogs actions={batchActions} visibleCount={filteredCount} />
    </div>
  )
})
