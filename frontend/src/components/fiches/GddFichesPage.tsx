/**
 * Écran « Fiches du GDD » (story 20.25, lot B ; board `Fiches`) : `/fiches?cat=<dossier>&fiche=<id>`.
 * Lecture seule ; « Synchroniser » relit une fiche depuis Notion (écrivain seulement).
 * Sous 1024 px, les trois colonnes s'empilent.
 */
import { useCallback, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  GDD_FICHES_QUERY_KEY,
  getGddFiche,
  gddFicheQueryKey,
  listGddFiches,
  syncGddEntity,
} from '../../api/gddFiches'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useNewScene } from '../../hooks/useNewScene'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useAuthStore } from '../../store/authStore'
import { getErrorMessage } from '../../types/errors'
import {
  redesignAccent,
  redesignFont,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { AccountMenu } from '../layout/AccountMenu'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { SceneSearchButton } from '../scene/shell/SceneHeader'
import { settingsHref } from '../settings/settingsModel'
import { profilesHref } from '../profiles/profilesModel'
import { ScenePalette } from '../scene/palette/ScenePalette'
import { AskDrawerHost } from '../scene/discussion/AskDrawerHost'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { FicheArticle } from './FicheArticle'
import { FichesCategoryColumn } from './FichesCategoryColumn'
import { FichesListColumn } from './FichesListColumn'
import {
  DEFAULT_FICHES_CATEGORY,
  fichesHref,
  normalizeNotionId,
  resolveSelectedFiche,
} from './gddFichesModel'
import { fichesHairline, fichesMonoLabel } from './fichesStyles'

export const FICHES_WIDE_QUERY = '(min-width: 1024px)'
export const FICHES_COMPACT_QUERY = '(max-width: 767px)'

export function GddFichesPage() {
  const envelopeRef = useRef<HTMLDivElement>(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const stacked = !useMediaQuery(FICHES_WIDE_QUERY)
  const compact = useMediaQuery(FICHES_COMPACT_QUERY)
  const navigate = useNavigate()
  const { canCreate, createNewScene } = useNewScene()
  const isGuest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))

  useKeyboardShortcuts(
    [
      {
        key: 'ctrl+k',
        // Une sélection de texte reste intacte : sa réécriture arrive avec 20.13.
        handler: openScenePaletteUnlessSelection,
        description: 'Ouvrir la palette de commandes',
      },
      {
        key: 'ctrl+,',
        handler: () => navigate(settingsHref()),
        description: 'Ouvrir les réglages',
        enabled: !isGuest,
      },
    ],
    [isGuest, navigate],
  )
  // Pas de scène ici : ni répliques, ni commandes du graphe ou de la scène.
  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = []
    if (canCreate) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    list.push({ id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) })
    if (!isGuest) list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    if (!isGuest) list.push({ id: 'nav.settings', label: 'Réglages', shortcut: 'ctrl+,', run: () => navigate(settingsHref()) })
    return list
  }, [canCreate, createNewScene, navigate, isGuest])
  const queryClient = useQueryClient()

  const listQuery = useQuery({ queryKey: GDD_FICHES_QUERY_KEY, queryFn: listGddFiches })
  const categories = listQuery.data?.categories ?? []
  const categoryKey = searchParams.get('cat') ?? DEFAULT_FICHES_CATEGORY
  const category =
    categories.find((c) => c.key === categoryKey) ??
    categories.find((c) => c.key === DEFAULT_FICHES_CATEGORY) ??
    categories[0] ??
    null
  const selected = category ? resolveSelectedFiche(category, searchParams.get('fiche')) : null

  const detailQuery = useQuery({
    queryKey: category && selected ? gddFicheQueryKey(category.key, selected.id) : [...GDD_FICHES_QUERY_KEY, 'none'],
    queryFn: () => getGddFiche(category!.key, selected!.id),
    enabled: Boolean(category && selected),
  })

  // Le filtre appartient à une catégorie : il repart vide quand on en change.
  const [filter, setFilter] = useState({ category: categoryKey, query: '' })
  const query = filter.category === categoryKey ? filter.query : ''

  const [sync, setSync] = useState<{ ficheId: string | null; running: boolean; error: string | null }>({
    ficheId: null,
    running: false,
    error: null,
  })

  const selectFiche = useCallback(
    (ficheId: string) => {
      if (!category) return
      const next = new URLSearchParams(searchParams)
      next.set('cat', category.key)
      next.set('fiche', ficheId)
      setSearchParams(next)
    },
    [category, searchParams, setSearchParams],
  )

  const runSync = useCallback(async () => {
    if (!category || !selected) return
    const ficheId = selected.id
    // Une synchro plus ancienne qui finit après qu'une autre a démarré ne touche pas à son état.
    const settle = (error: string | null) =>
      setSync((prev) => (prev.ficheId === ficheId ? { ficheId, running: false, error } : prev))
    setSync({ ficheId, running: true, error: null })
    try {
      const result = await syncGddEntity(selected.name, category.category_file)
      if (!result.success) {
        settle(`La synchronisation n'a pas abouti : ${result.message}`)
        return
      }
      await queryClient.invalidateQueries({ queryKey: GDD_FICHES_QUERY_KEY })
      // sync-entity résout le nom au plus proche : il a pu relire une autre fiche.
      if (result.notion_page_id && normalizeNotionId(result.notion_page_id) !== normalizeNotionId(ficheId)) {
        settle(
          `Notion a renvoyé une autre fiche (${result.resolved_name ?? result.notion_page_id}) : celle-ci n'a pas été synchronisée.`,
        )
        return
      }
      settle(null)
    } catch (error) {
      settle(`La synchronisation n'a pas abouti : ${getErrorMessage(error)}`)
    }
  }, [category, queryClient, selected])

  const syncState = sync.ficheId === selected?.id ? sync : { running: false, error: null }
  const total = listQuery.data?.total ?? null

  return (
    <div
      data-testid="gdd-fiches-page"
      style={{
        height: stacked ? 'auto' : '100vh',
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        overflow: stacked ? 'visible' : 'hidden',
        overflowX: 'hidden',
        background: redesignSurface.base,
        color: redesignText.body,
        fontFamily: redesignFont.sans,
      }}
    >
      {/* Tout sauf le tiroir Demander : `inert` tant qu'il est ouvert (`useModalDrawer`). */}
      <div ref={envelopeRef} style={{ display: 'contents' }}>
      <header
        style={{
          height: 48,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'grid',
          gridTemplateColumns: compact
            ? 'minmax(0, 1fr) auto auto'
            : 'minmax(0, 1fr) minmax(0, 380px) minmax(0, 1fr)',
          alignItems: 'center',
          gap: compact ? 9 : 20,
          padding: stacked ? '0 14px' : '0 20px',
          borderBottom: fichesHairline,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, minWidth: 0, overflow: 'hidden' }}>
          {!stacked && (
            <Link
              to={SCENE_PATH}
              style={{
                fontFamily: redesignFont.serif,
                fontSize: '19px',
                lineHeight: 1,
                color: redesignText.strong,
                whiteSpace: 'nowrap',
                textDecoration: 'none',
              }}
            >
              Dialogue<span style={{ fontStyle: 'italic', color: redesignAccent.base }}>Generator</span>
            </Link>
          )}
          <nav aria-label="Fil d'Ariane" style={{ display: 'flex', alignItems: 'baseline', gap: 9, minWidth: 0 }}>
            <Link
              to={category ? fichesHref(category.key) : fichesHref(DEFAULT_FICHES_CATEGORY)}
              style={{ ...fichesMonoLabel, letterSpacing: '0.1em', whiteSpace: 'nowrap', textDecoration: 'none' }}
            >
              FICHES DU GDD
            </Link>
            {selected && (
              <>
                <span aria-hidden="true" style={{ color: redesignText.label }}>
                  /
                </span>
                <span
                  aria-current="page"
                  data-testid="fiches-breadcrumb-name"
                  style={{
                    fontSize: '13px',
                    color: redesignText.strong,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {selected.name}
                </span>
              </>
            )}
          </nav>
        </div>
        <SceneSearchButton compact={compact} />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <AccountMenu />
        </div>
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: stacked ? 'column' : 'row' }}>
        <FichesCategoryColumn
          total={total}
          categories={categories}
          currentKey={category?.key ?? categoryKey}
          stacked={stacked}
          showAccountLinks={!isGuest}
        />
        {listQuery.isLoading && (
          <p style={{ margin: 0, padding: 20, fontSize: '13px', color: redesignText.secondary }}>Lecture des fiches…</p>
        )}
        {listQuery.isError && (
          <p role="alert" style={{ margin: 0, padding: 20, fontSize: '13px', color: redesignText.secondary }}>
            Les fiches du GDD n'ont pas pu être lues.
          </p>
        )}
        {category && (
          <FichesListColumn
            category={category}
            query={query}
            onQueryChange={(value) => setFilter({ category: categoryKey, query: value })}
            selectedId={selected?.id ?? null}
            onSelect={selectFiche}
            stacked={stacked}
          />
        )}
        {category && (
          <main aria-label="Fiche" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 1, minHeight: 0, overflowY: stacked ? 'visible' : 'auto', padding: stacked ? '0 16px' : '0 20px' }}>
              {selected ? (
                <FicheArticle
                  key={selected.id}
                  summary={selected}
                  detail={detailQuery.data ?? null}
                  detailError={detailQuery.isError}
                  categoryKey={category.key}
                  singular={category.singular}
                  onSync={isGuest ? undefined : () => void runSync()}
                  canEditImage={!isGuest}
                  syncing={syncState.running}
                  syncError={syncState.error}
                  compact={stacked}
                />
              ) : (
                <p style={{ margin: '34px auto', maxWidth: 620, fontSize: '13px', lineHeight: 1.55, color: redesignText.secondary }}>
                  Aucune fiche dans cette catégorie. La fiche choisie dans la liste s'affichera ici.
                </p>
              )}
            </div>
          </main>
        )}
      </div>

      <footer
        aria-label="État"
        style={{
          minHeight: 28,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '5px 20px',
          padding: '0 20px',
          borderTop: fichesHairline,
          fontFamily: redesignFont.mono,
          fontSize: '10.5px',
          letterSpacing: '0.05em',
          color: redesignText.muted,
        }}
      >
        <span data-testid="fiches-footer-count">
          {total !== null ? `${total} FICHES · ` : ''}
          {categories.length || 5} CATÉGORIES
        </span>
        <span style={{ flex: 1 }} />
        <span>LECTURE SEULE · LES FICHES SE MODIFIENT DANS NOTION</span>
      </footer>
      </div>
      <ScenePalette openSceneId={null} commands={paletteCommands} askScreen="fiches" />
      <AskDrawerHost inertRootRef={envelopeRef} />
    </div>
  )
}
