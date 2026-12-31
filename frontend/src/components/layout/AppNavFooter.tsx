/**
 * Navigation « Autour des scènes » : mêmes liens, même ordre et page courante marquée, au pied de chaque
 * colonne (classeur, Réglages, Profils, Fiches, Usage, Administration, Aide), sur le rail du classeur
 * replié et, sous 1024 px, repliée en une ligne en tête d'écran. Rien pour l'invité : ces écrans
 * demandent un compte.
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { HELP_PATH } from '../../utils/helpRoute'
import { readSceneLocation, SCENE_PATH } from '../../utils/sceneRoute'
import { SETTINGS_PATH, settingsHref } from '../../utils/settingsModel'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { HelpLink } from '../help/HelpLink'
import { PROFILES_PATH, profilesHref } from '../profiles/profilesModel'
import { binderIconButtonStyle } from '../scene/shell/binderStyles'
import { settingsHairline } from '../settings/settingsStyles'
import { MenuChevron } from '../shared/MenuChevron'
import { AppNavIcon, type AppNavId } from './AppNavIcon'
import { USAGE_PATH } from './pagePaths'

interface AppNavEntry {
  id: AppNavId
  label: string
  path: string
  /** Adresse du lien quand elle précise une section. */
  to: string
  shortcut?: { keys: string; label: string }
}

const ENTRIES: readonly AppNavEntry[] = [
  { id: 'scenes', label: 'Toutes les scènes', path: SCENE_PATH, to: SCENE_PATH },
  { id: 'fiches', label: 'Fiches du GDD', path: FICHES_PATH, to: FICHES_PATH },
  { id: 'profils', label: "Profils d'auteur", path: PROFILES_PATH, to: profilesHref() },
  { id: 'usage', label: 'Usage et coûts', path: USAGE_PATH, to: USAGE_PATH },
  {
    id: 'reglages',
    label: 'Réglages',
    path: SETTINGS_PATH,
    to: settingsHref(),
    shortcut: { keys: 'Control+,', label: 'CTRL+,' },
  },
  { id: 'aide', label: 'Aide', path: HELP_PATH, to: HELP_PATH },
]

function useCurrentEntry(): AppNavId | null {
  const { pathname, search } = useLocation()
  // Une scène ouverte n'est pas la liste des scènes.
  if (pathname === SCENE_PATH && readSceneLocation(new URLSearchParams(search)).sceneId) return null
  return ENTRIES.find((entry) => entry.path === pathname)?.id ?? null
}

/** L'aide retient l'écran quitté : son lien passe par `HelpLink`. */
function EntryLink({ entry, current, style, children, ...rest }: {
  entry: AppNavEntry
  current: boolean
  style: CSSProperties
  className?: string
  'aria-label'?: string
  children: ReactNode
}) {
  const shared = {
    ...rest,
    'data-testid': `app-nav-${entry.id}`,
    'aria-current': current ? ('page' as const) : undefined,
    'aria-keyshortcuts': entry.shortcut?.keys,
    style,
  }
  return entry.id === 'aide' ? (
    <HelpLink {...shared}>{children}</HelpLink>
  ) : (
    <Link {...shared} to={entry.to}>
      {children}
    </Link>
  )
}

function NavRows({ entries, touch }: { entries: readonly AppNavEntry[]; touch: boolean }) {
  const currentId = useCurrentEntry()
  return entries.map((entry) => {
    const current = entry.id === currentId
    return (
      <EntryLink
        key={entry.id}
        entry={entry}
        current={current}
        className="dg-list-row"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '5px 20px',
          minHeight: touch ? TOUCH_TARGET_MIN_PX : 30,
          boxSizing: 'border-box',
          fontSize: touch ? '14px' : '13px',
          fontWeight: current ? 500 : 400,
          color: current ? redesignText.strong : redesignText.secondary,
          textDecoration: 'none',
        }}
      >
        {entry.id === 'scenes' ? `‹ ${entry.label}` : entry.label}
        {entry.shortcut && !touch && (
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>{entry.shortcut.label}</span>
        )}
      </EntryLink>
    )
  })
}

const NAV_LABEL = 'Autour des scènes'

/** @param touch Lignes de 44 px (tiroir du classeur). */
export function AppNavFooter({ touch = false }: { touch?: boolean }) {
  if (useAuthStore(selectIsGuest)) return null
  return (
    <nav
      aria-label={NAV_LABEL}
      style={{ flex: 'none', display: 'flex', flexDirection: 'column', padding: '9px 0', borderTop: settingsHairline }}
    >
      <NavRows entries={ENTRIES} touch={touch} />
    </nav>
  )
}

/** Classeur replié (48 px) : une icône par écran, nommée au survol et au clavier par `IconNames`. */
export function AppNavRail() {
  const currentId = useCurrentEntry()
  if (useAuthStore(selectIsGuest)) return null
  return (
    <nav
      aria-label={NAV_LABEL}
      style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 5, padding: '9px 0 14px' }}
    >
      {ENTRIES.map((entry) => {
        const current = entry.id === currentId
        return (
          <EntryLink
            key={entry.id}
            entry={entry}
            current={current}
            aria-label={entry.label}
            className="dg-list-row"
            style={{
              ...binderIconButtonStyle(28),
              background: current ? redesignAccent.selectedBg : undefined,
              borderColor: current ? redesignAccent.base : 'transparent',
              color: current ? redesignText.strong : redesignText.secondary,
              textDecoration: 'none',
            }}
          >
            <AppNavIcon id={entry.id} />
          </EntryLink>
        )
      })}
    </nav>
  )
}

/**
 * Sous 1024 px : une ligne de 44 px en tête d'écran, dont « Autres écrans » déplie les liens. À plat, ils
 * repousseraient le contenu sous la ligne de flottaison.
 * @param lead Remplace « ‹ Toutes les scènes » (retour de l'aide) ; le lien passe alors dans la liste.
 */
export function AppNavFolded({ lead }: { lead?: ReactNode }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const { key } = useLocation()
  useEffect(() => setOpen(false), [key])
  if (useAuthStore(selectIsGuest)) return null
  const [home, ...others] = ENTRIES
  return (
    <nav aria-label={NAV_LABEL} style={{ flex: 'none', borderBottom: settingsHairline }}>
      <div style={{ display: 'flex', alignItems: 'stretch', justifyContent: 'space-between' }}>
        <div style={{ flex: 1, minWidth: 0 }}>{lead ?? <NavRows entries={[home]} touch />}</div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen((shown) => !shown)}
          style={{
            flex: 'none',
            minHeight: TOUCH_TARGET_MIN_PX,
            display: 'flex',
            alignItems: 'center',
            gap: 5,
            padding: '0 20px 0 14px',
            border: 'none',
            background: 'transparent',
            fontFamily: 'inherit',
            fontSize: '14px',
            color: open ? redesignText.strong : redesignText.secondary,
            cursor: 'pointer',
          }}
        >
          Autres écrans
          <MenuChevron up={open} />
        </button>
      </div>
      <div id={listId} hidden={!open} style={open ? { borderTop: settingsHairline, padding: '5px 0' } : undefined}>
        {open && <NavRows entries={lead ? ENTRIES : others} touch />}
      </div>
    </nav>
  )
}
