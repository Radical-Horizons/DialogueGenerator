/**
 * Page d'aide `/aide?guide=…#section` (story 20.22) : un guide d'auteur de la liste blanche
 * (`docs/guides/auteur/`) en lecture, dans la coque des Réglages (en-tête 48 px, colonne 252 px,
 * barre d'état 28 px). C'est là que mènent les puces SOURCES d'une question sur l'outil.
 * Invité compris : la lecture est ouverte à tous.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { getHelpGuide, listHelpGuides, type HelpGuide, type HelpGuideSummary } from '../../api/help'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { redesignAccent, redesignFont, redesignSurface, redesignText } from '../../theme/redesignTokens'
import { AccountMenu } from '../layout/AccountMenu'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { settingsHref } from '../settings/settingsModel'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { HELP_DEFAULT_GUIDE, HELP_GUIDE_PARAM, helpAnchorFromHash, helpHref, parseHelpInline, parseHelpText } from './helpModel'

const HELP_WIDE_QUERY = '(min-width: 1024px)'

type GuideState =
  | { status: 'loading' }
  | { status: 'ready'; guide: HelpGuide }
  | { status: 'missing' }
  | { status: 'error' }

function httpStatus(error: unknown): number | undefined {
  return (error as { response?: { status?: number } } | null)?.response?.status
}

export function HelpPage() {
  const [searchParams] = useSearchParams()
  const guideId = searchParams.get(HELP_GUIDE_PARAM) || HELP_DEFAULT_GUIDE
  const { hash } = useLocation()
  const stacked = !useMediaQuery(HELP_WIDE_QUERY)

  const [guides, setGuides] = useState<HelpGuideSummary[] | null>(null)
  useEffect(() => {
    let alive = true
    listHelpGuides()
      .then((list) => alive && setGuides(list))
      .catch(() => alive && setGuides([]))
    return () => {
      alive = false
    }
  }, [])

  const [state, setState] = useState<GuideState>({ status: 'loading' })
  useEffect(() => {
    let alive = true
    setState({ status: 'loading' })
    getHelpGuide(guideId)
      .then((guide) => alive && setState({ status: 'ready', guide }))
      .catch((error: unknown) => alive && setState({ status: httpStatus(error) === 404 ? 'missing' : 'error' }))
    return () => {
      alive = false
    }
  }, [guideId])

  // L'ancre n'existe qu'une fois le guide rendu : on y va à chaque guide ou ancre nouveaux.
  const anchor = helpAnchorFromHash(hash)
  useEffect(() => {
    if (state.status !== 'ready' || !anchor) return
    document.getElementById(anchor)?.scrollIntoView?.({ block: 'start' })
  }, [state, anchor])

  const title = state.status === 'ready' ? state.guide.title : ''

  return (
    <div
      data-testid="help-page"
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
      <header
        style={{
          height: 48,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          padding: stacked ? '0 16px' : '0 20px',
          borderBottom: settingsHairline,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 20, minWidth: 0, overflow: 'hidden' }}>
          {!stacked && (
            <Link
              to={SCENE_PATH}
              style={{ fontFamily: redesignFont.serif, fontSize: '19px', lineHeight: 1, color: redesignText.strong, whiteSpace: 'nowrap', textDecoration: 'none' }}
            >
              Dialogue<span style={{ fontStyle: 'italic', color: redesignAccent.base }}>Generator</span>
            </Link>
          )}
          <nav aria-label="Fil d'Ariane" style={{ display: 'flex', alignItems: 'baseline', gap: 9, minWidth: 0 }}>
            <Link to={helpHref()} style={{ ...settingsMonoLabel, letterSpacing: '0.1em', whiteSpace: 'nowrap', textDecoration: 'none' }}>
              AIDE
            </Link>
            <span aria-hidden="true" style={{ color: redesignText.label }}>
              /
            </span>
            <span
              aria-current="page"
              data-testid="help-breadcrumb-guide"
              style={{ fontSize: '13px', color: redesignText.strong, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
            >
              {title}
            </span>
          </nav>
        </div>
        <AccountMenu variant="scene" />
      </header>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: stacked ? 'column' : 'row' }}>
        <GuidesColumn guides={guides} currentId={guideId} stacked={stacked} />
        <main
          aria-label={title || 'Aide'}
          style={{ flex: 1, minWidth: 0, minHeight: 0, overflowY: stacked ? 'visible' : 'auto', padding: stacked ? '20px 16px 34px' : '26px 40px 34px' }}
        >
          {state.status === 'loading' && <p style={{ ...settingsMonoLabel, margin: 0 }}>LECTURE DU GUIDE…</p>}
          {state.status === 'missing' && (
            <p data-testid="help-missing" style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: redesignText.secondary }}>
              Ce guide n'existe pas. Les guides d'auteur sont listés à gauche.
            </p>
          )}
          {state.status === 'error' && (
            <p role="alert" style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: redesignText.secondary }}>
              Le guide n'a pas pu être lu. Recharger la page pour réessayer.
            </p>
          )}
          {state.status === 'ready' && <GuideBody guide={state.guide} anchor={anchor} />}
        </main>
      </div>

      <footer
        aria-label="État"
        style={{
          minHeight: 28,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 20,
          padding: '0 20px',
          borderTop: settingsHairline,
          fontFamily: redesignFont.mono,
          fontSize: '10.5px',
          letterSpacing: '0.05em',
          color: redesignText.muted,
        }}
      >
        <span>GUIDES D'AUTEUR · LECTURE</span>
        <span style={{ flex: 1 }} />
        <Link
          to={settingsHref('raccourcis')}
          style={{ color: redesignText.muted, textDecoration: 'none', minHeight: 24, display: 'flex', alignItems: 'center' }}
        >
          ? RACCOURCIS
        </Link>
      </footer>
    </div>
  )
}

function GuidesColumn({ guides, currentId, stacked }: { guides: HelpGuideSummary[] | null; currentId: string; stacked: boolean }) {
  return (
    <aside
      aria-label="Guides d'auteur"
      style={{
        width: stacked ? '100%' : 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: stacked ? 'none' : settingsHairline,
        borderBottom: stacked ? settingsHairline : 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflowY: stacked ? 'visible' : 'auto',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', height: 51, boxSizing: 'border-box', padding: '14px 20px 9px' }}>
        <span style={settingsMonoLabel}>GUIDES D'AUTEUR</span>
      </div>
      <nav aria-label="Guides" style={{ display: 'flex', flexDirection: 'column' }}>
        {(guides ?? []).map((guide) => {
          const current = guide.id === currentId
          return (
            <Link
              key={guide.id}
              to={helpHref(guide.id)}
              aria-current={current ? 'page' : undefined}
              data-testid={`help-nav-${guide.id}`}
              style={{
                display: 'flex',
                alignItems: 'center',
                padding: '7px 20px',
                minHeight: stacked ? TOUCH_TARGET_MIN_PX : 32,
                boxSizing: 'border-box',
                fontSize: '13.5px',
                color: current ? redesignText.strong : redesignText.secondary,
                textDecoration: 'none',
                borderTop: settingsHairline,
                background: current ? redesignAccent.selectedBg : 'transparent',
                boxShadow: current ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
              }}
            >
              {guide.title}
            </Link>
          )
        })}
      </nav>
    </aside>
  )
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseHelpInline(text).map((part, i) =>
        part.strong ? (
          <strong key={i} style={{ fontWeight: 600, color: redesignText.strong }}>
            {part.text}
          </strong>
        ) : part.code ? (
          <code key={i} style={{ fontFamily: redesignFont.mono, fontSize: '12.5px' }}>
            {part.text}
          </code>
        ) : (
          <span key={i}>{part.text}</span>
        ),
      )}
    </>
  )
}

const paragraphStyle: CSSProperties = { margin: '0 0 9px', fontSize: '14px', lineHeight: 1.6, color: redesignText.body, maxWidth: 720 }

function GuideBody({ guide, anchor }: { guide: HelpGuide; anchor: string }) {
  const sections = useMemo(() => guide.sections.map((s) => ({ ...s, blocks: parseHelpText(s.text) })), [guide])
  return (
    <article data-testid="help-guide" data-guide={guide.id}>
      <h1 style={{ margin: '0 0 20px', fontFamily: redesignFont.serif, fontWeight: 400, fontSize: '34px', lineHeight: 1, color: redesignText.strong }}>
        {guide.title}
      </h1>
      {sections.map((section) => (
        <section
          key={section.id}
          id={section.id}
          data-testid={`help-section-${section.id}`}
          aria-current={section.id === anchor ? 'location' : undefined}
          style={{
            scrollMarginTop: 14,
            padding: '14px 0 5px',
            borderTop: settingsHairline,
            boxShadow: section.id === anchor ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
            paddingLeft: section.id === anchor ? 14 : 0,
          }}
        >
          <h2 style={{ margin: '0 0 9px', fontSize: '16px', fontWeight: 500, color: redesignText.strong }}>{section.title}</h2>
          {section.blocks.map((block, i) =>
            block.kind === 'list' ? (
              <ul key={i} style={{ ...paragraphStyle, paddingLeft: 20 }}>
                {block.items.map((item, j) => (
                  <li key={j} style={{ marginBottom: 5 }}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            ) : (
              <p key={i} style={paragraphStyle}>
                <Inline text={block.text} />
              </p>
            ),
          )}
        </section>
      ))}
    </article>
  )
}
