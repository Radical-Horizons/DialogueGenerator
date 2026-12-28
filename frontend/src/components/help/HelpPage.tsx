/**
 * Page d'aide `/aide?guide=…#section` (stories 20.22 et 11.2, board `Aide`) : guides d'auteur de la
 * liste blanche (`docs/guides/auteur/`), recherche locale dans `?q=`, retour à l'écran quitté gardé
 * dans l'historique. Une seule requête, les guides entiers. Compte requis.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom'
import { listHelpGuides, type HelpGuide } from '../../api/help'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { useNewScene } from '../../hooks/useNewScene'
import { useAskStore } from '../../store/askStore'
import type { PaletteCommand } from '../../store/commandPaletteStore'
import { useDrawerStore } from '../../store/drawerStore'
import { redesignDisclosureArrow, redesignFont, redesignText } from '../../theme/redesignTokens'
import {
  HELP_DEFAULT_GUIDE,
  HELP_GUIDE_PARAM,
  HELP_HOME_RETURN,
  HELP_PATH,
  HELP_QUERY_PARAM,
  helpAnchorFromHash,
  helpHref,
  readHelpOrigin,
} from '../../utils/helpRoute'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { AppPageShell } from '../layout/AppPageShell'
import { profilesHref } from '../profiles/profilesModel'
import { openScenePaletteUnlessSelection } from '../scene/palette/paletteCommands'
import { failureMessage } from '../../types/errors'
import { settingsHref } from '../../utils/settingsModel'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { RetryNotice } from '../shared/RetryNotice'
import { HelpGuideArticle, HelpSummary } from './HelpGuideArticle'
import { HelpGuideList, HelpGuidesColumn, HelpReturnLink } from './HelpGuidesColumn'
import { HelpNoResult, HelpResults, HelpSearchBar } from './HelpSearchView'
import { buildHelpIndex, searchHelp, summarySections } from './helpSearch'
import { useReadingSection } from './useReadingSection'
import { useHeldFailure } from '../../hooks/useHeldFailure'
import { visuallyHidden } from '../../theme/visuallyHidden'

/** Sommaire à droite de l'article ; en dessous, il se déplie au-dessus. */
const HELP_SUMMARY_RAIL_QUERY = '(min-width: 1280px)'

type GuidesState = { status: 'loading' } | { status: 'ready'; guides: HelpGuide[] } | { status: 'error'; message: string }

const NO_GUIDES: HelpGuide[] = []

export function HelpPage() {
  const [searchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const { stacked, compact } = useAppPageSize()
  const summaryRail = useMediaQuery(HELP_SUMMARY_RAIL_QUERY)
  const askAllowed = useDrawerStore((s) => s.allowed.ask)
  const { canCreate, createNewScene } = useNewScene()

  const guideId = searchParams.get(HELP_GUIDE_PARAM) || HELP_DEFAULT_GUIDE
  const query = searchParams.get(HELP_QUERY_PARAM) ?? ''
  const anchor = helpAnchorFromHash(location.hash)
  const from = useMemo(() => readHelpOrigin(location.state), [location.state])
  const linkState = useMemo(() => ({ from }), [from])
  const origin = from ?? HELP_HOME_RETURN

  const [state, setState] = useState<GuidesState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    listHelpGuides()
      .then((guides) => alive && setState({ status: 'ready', guides }))
      .catch((error: unknown) => alive && setState({ status: 'error', message: failureMessage('Guides illisibles', error) }))
    return () => {
      alive = false
    }
  }, [attempt])

  const failure = useHeldFailure(state.status === 'error' ? state.message : null, state.status === 'loading')

  const guides = state.status === 'ready' ? state.guides : NO_GUIDES
  const guide = guides.find((candidate) => candidate.id === guideId) ?? null
  const index = useMemo(() => buildHelpIndex(guides), [guides])
  const results = useMemo(() => (state.status === 'ready' ? searchHelp(index, query) : null), [state.status, index, query])
  const searching = results !== null
  const exists = useCallback(
    (id: string, sectionId: string | null) => {
      const target = guides.find((candidate) => candidate.id === id)
      return Boolean(target) && (sectionId === null || target!.sections.some((section) => section.id === sectionId))
    },
    [guides],
  )

  // Le routeur met l'adresse à jour en transition : le champ garde la frappe, sinon le curseur
  // sauterait en fin de texte. Toute autre navigation (résultat ouvert, « précédent ») la remplace.
  const [typed, setTyped] = useState(query)
  useEffect(() => {
    if (navigationType !== 'REPLACE') setTyped(query)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key])
  // La frappe remplace l'adresse : « précédent » rend les résultats, pas chaque lettre.
  const setQuery = (next: string) => {
    setTyped(next)
    const params = new URLSearchParams()
    if (searchParams.has(HELP_GUIDE_PARAM)) params.set(HELP_GUIDE_PARAM, guideId)
    if (next) params.set(HELP_QUERY_PARAM, next)
    const search = params.toString()
    navigate({ pathname: HELP_PATH, search: search ? `?${search}` : '' }, { replace: true, state: location.state })
  }
  const openFirst = () => {
    const first = searchHelp(index, typed)?.[0]
    if (first) navigate(helpHref(first.guideId, first.sectionId), { state: linkState })
  }

  const scrollRef = useRef<HTMLDivElement>(null)
  const shownGuide = searching ? null : guide
  // Guides et résultats défilent dans la même zone : un nouveau contenu part du haut, « précédent »
  // rend la position quittée, une lettre tapée sous un guide n'y change rien.
  const positions = useRef(new Map<string, number>())
  const shownContent = searching ? `q:${query}` : (guide?.id ?? '')
  const lastContent = useRef('')
  useLayoutEffect(() => {
    const box = stacked ? document.scrollingElement : scrollRef.current
    if (!box || !shownContent) return
    const changed = lastContent.current !== shownContent
    lastContent.current = shownContent
    if (changed && !anchor) box.scrollTop = navigationType === 'POP' ? (positions.current.get(location.key) ?? 0) : 0
    const source: Element | Window = stacked ? window : box
    const remember = () => void positions.current.set(location.key, box.scrollTop)
    remember()
    source.addEventListener('scroll', remember, { passive: true })
    return () => source.removeEventListener('scroll', remember)
  }, [shownContent, anchor, location.key, navigationType, stacked])
  const sectionIds = useMemo(() => (shownGuide ? summarySections(shownGuide).map((section) => section.id) : []), [shownGuide])
  const readingId = useReadingSection({
    scrollRef: stacked ? null : scrollRef,
    sectionIds,
    anchor: shownGuide ? anchor : '',
    navigationKey: location.key,
  })

  const [open, setOpen] = useState<'guides' | 'summary' | null>(null)
  // Un guide ou une section choisis replient les listes ; une réponse de l'IA qui y mène s'efface.
  const firstKey = useRef(location.key)
  useEffect(() => {
    if (firstKey.current === location.key) return
    firstKey.current = location.key
    setOpen(null)
    useDrawerStore.getState().closeDrawer('ask')
  }, [location.key])

  useKeyboardShortcuts(
    [
      { key: 'ctrl+k', handler: openScenePaletteUnlessSelection, description: 'Ouvrir la palette de commandes' },
      { key: 'ctrl+,', handler: () => navigate(settingsHref()), description: 'Ouvrir les réglages' },
    ],
    [navigate],
  )
  const commands = useMemo<PaletteCommand[]>(() => {
    const list: PaletteCommand[] = []
    if (canCreate) {
      list.push({ id: 'scene.new', label: 'Nouvelle scène', shortcut: 'alt+n', run: () => void createNewScene() })
    }
    list.push({ id: 'nav.fiches', label: 'Fiches du GDD', run: () => navigate(FICHES_PATH) })
    list.push({ id: 'nav.profiles', label: "Profils d'auteur", run: () => navigate(profilesHref()) })
    list.push({ id: 'nav.usage', label: 'Usage et coûts', run: () => navigate('/usage') })
    list.push({ id: 'nav.settings', label: 'Réglages', shortcut: 'ctrl+,', run: () => navigate(settingsHref()) })
    return list
  }, [canCreate, createNewScene, navigate])

  const askAI = askAllowed ? () => useAskStore.getState().open({ mode: 'ui', text: query.trim(), screen: 'aide' }) : undefined
  const currentId = searching ? null : guideId
  const summary = (layout: 'rail' | 'list') =>
    guide && (
      <HelpSummary
        guide={guide}
        readingId={readingId}
        layout={layout}
        touch={stacked}
        linkState={linkState}
        onPick={() => setOpen(null)}
      />
    )

  let content: ReactNode
  if (failure) {
    content = (
      <RetryNotice
        testId="help-error"
        message={failure}
        onRetry={() => setAttempt((n) => n + 1)}
        busy={state.status === 'loading'}
        style={{ padding: stacked ? '20px 16px' : '26px 40px' }}
      />
    )
  } else if (state.status !== 'ready') {
    content = <p style={{ ...settingsMonoLabel, margin: 0, padding: stacked ? '20px 16px' : '26px 40px' }}>LECTURE DES GUIDES…</p>
  } else if (results) {
    content = results.length ? (
      <HelpResults results={results} linkState={linkState} stacked={stacked} />
    ) : (
      <HelpNoResult query={query} stacked={stacked} onAsk={askAI} />
    )
  } else if (!guide) {
    content = (
      <p data-testid="help-missing" style={{ margin: 0, padding: stacked ? '20px 16px' : '26px 40px', fontSize: '14px', color: redesignText.body }}>
        Guide introuvable. En choisir un dans la liste.
      </p>
    )
  } else {
    const article = (
      <HelpGuideArticle guide={guide} anchor={anchor} compact={compact} linkState={linkState} exists={exists} />
    )
    content = (
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: summaryRail ? 'minmax(0, 1fr) 248px' : 'minmax(0, 1fr)',
          alignItems: 'start',
        }}
      >
        <div style={{ padding: stacked ? '20px 16px 34px' : '26px 40px 34px', minWidth: 0 }}>{article}</div>
        {summaryRail && (
          <div style={{ position: 'sticky', top: 0, maxHeight: 'calc(100vh - 132px)', overflowY: 'auto', boxSizing: 'border-box', padding: '30px 20px 14px 0' }}>
            {summary('rail')}
          </div>
        )}
      </div>
    )
  }

  return (
    <AppPageShell
      testId="help-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'AIDE', to: helpHref(), state: linkState }}
      sectionLabel={searching ? 'Recherche' : (guide?.title ?? 'Guides')}
      sectionTestId="help-breadcrumb-guide"
      column={
        stacked ? (
          <HelpReturnLink origin={origin} stacked />
        ) : (
          <HelpGuidesColumn origin={origin} guides={guides} currentId={currentId} linkState={linkState} />
        )
      }
      status={<span>AIDE</span>}
      commands={commands}
      askScreen="aide"
      bare
      ownSearch
    >
      <HelpSearchBar
        query={typed}
        count={results ? results.length : null}
        stacked={stacked}
        onQuery={setQuery}
        onSubmit={openFirst}
      />
      {stacked && guides.length > 0 && !searching && (
        <HelpDisclosure
          label="Tous les guides"
          count={guides.length}
          open={open === 'guides'}
          onToggle={() => setOpen(open === 'guides' ? null : 'guides')}
          touch
        >
          <HelpGuideList guides={guides} currentId={currentId} linkState={linkState} stacked />
        </HelpDisclosure>
      )}
      {!summaryRail && shownGuide && sectionIds.length > 0 && (
        <HelpDisclosure
          label="Dans ce guide"
          count={sectionIds.length}
          open={open === 'summary'}
          onToggle={() => setOpen(open === 'summary' ? null : 'summary')}
          touch={stacked}
        >
          {summary('list')}
        </HelpDisclosure>
      )}
      <div
        ref={scrollRef}
        data-testid="help-scroll"
        style={stacked ? undefined : { flex: 1, minHeight: 0, overflowY: 'auto' }}
      >
        {!shownGuide && <h1 style={visuallyHidden}>{searching ? "Recherche dans l'aide" : 'Aide'}</h1>}
        {content}
      </div>
    </AppPageShell>
  )
}

function HelpDisclosure({
  label,
  count,
  open,
  onToggle,
  touch,
  children,
}: {
  label: string
  count: number
  open: boolean
  onToggle: () => void
  touch: boolean
  children: ReactNode
}) {
  return (
    <div style={{ flex: 'none', borderBottom: settingsHairline, ...(touch ? {} : { maxHeight: '60%', overflowY: 'auto' }) }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        style={{
          width: '100%',
          minHeight: touch ? TOUCH_TARGET_MIN_PX : 34,
          boxSizing: 'border-box',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: touch ? '0 16px' : '0 40px',
          border: 'none',
          background: 'transparent',
          fontFamily: 'inherit',
          fontSize: touch ? '14px' : '13px',
          color: open ? redesignText.strong : redesignText.body,
          cursor: 'pointer',
        }}
      >
        {label}
        <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.label }}>
          {count}{' '}
          <span aria-hidden="true" style={{ fontSize: redesignDisclosureArrow.small, lineHeight: 1, verticalAlign: '-3px' }}>
            {open ? '▴' : '▾'}
          </span>
        </span>
      </button>
      {open && <div style={touch ? undefined : { padding: '0 26px 9px' }}>{children}</div>}
    </div>
  )
}
