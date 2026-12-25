/**
 * Colonne gauche de `/profils` (252 px, coque des Réglages) : sections avec leur sous-titre mono,
 * puis la navigation « Autour des scènes ». Sous 1024 px, elle s'empile en tête, cibles de 44 px.
 */
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { HelpLink } from '../help/HelpLink'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { settingsHref } from '../settings/settingsModel'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { PROFILES_SECTIONS, profilesHref, type ProfilesSectionId } from './profilesModel'

export interface ProfilesSectionsColumnProps {
  currentId: ProfilesSectionId
  /** Sous-titre mono par section (« n VOIX », « n TEMPLATES »). */
  subtitles: Partial<Record<ProfilesSectionId, string>>
  stacked: boolean
  /** Faux pour l'invité : les réglages sont en écriture. */
  showAccountLinks: boolean
}

export function ProfilesSectionsColumn({ currentId, subtitles, stacked, showAccountLinks }: ProfilesSectionsColumnProps) {
  const touchRow: CSSProperties = stacked ? { minHeight: TOUCH_TARGET_MIN_PX, alignItems: 'center' } : {}
  const navLinkStyle: CSSProperties = {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '7px 20px',
    minHeight: 24,
    boxSizing: 'border-box',
    fontSize: '13px',
    color: redesignText.secondary,
    textDecoration: 'none',
    ...touchRow,
  }
  return (
    <aside
      aria-label="Sections des profils d'auteur"
      style={{
        width: stacked ? '100%' : 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: stacked ? 'none' : settingsHairline,
        borderBottom: stacked ? settingsHairline : 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', height: 51, boxSizing: 'border-box', padding: '14px 20px 9px' }}>
        <span style={settingsMonoLabel}>PROFILS D'AUTEUR</span>
      </div>
      <nav aria-label="Profils d'auteur" style={{ display: 'flex', flexDirection: 'column', borderBottom: settingsHairline }}>
        {PROFILES_SECTIONS.map((section) => {
          const current = section.id === currentId
          const sub = subtitles[section.id]
          return (
            <Link
              key={section.id}
              to={profilesHref(section.id)}
              aria-current={current ? 'page' : undefined}
              data-testid={`profiles-nav-${section.id}`}
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 3,
                padding: '9px 20px',
                minHeight: stacked ? TOUCH_TARGET_MIN_PX : 24,
                boxSizing: 'border-box',
                textDecoration: 'none',
                borderTop: settingsHairline,
                background: current ? redesignAccent.selectedBg : 'transparent',
                boxShadow: current ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
              }}
            >
              <span
                style={{
                  fontSize: '13.5px',
                  fontWeight: current ? 500 : 400,
                  color: current ? redesignText.strong : redesignText.row,
                }}
              >
                {section.label}
              </span>
              {sub && (
                <span
                  data-testid={`profiles-nav-${section.id}-sub`}
                  style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.04em', color: redesignText.muted }}
                >
                  {sub}
                </span>
              )}
            </Link>
          )
        })}
      </nav>
      {!stacked && <span style={{ flex: 1 }} />}
      <nav
        aria-label="Autour des scènes"
        style={{ display: 'flex', flexDirection: 'column', padding: '9px 0 14px', borderTop: settingsHairline }}
      >
        <Link to={SCENE_PATH} data-testid="profiles-home-link" style={navLinkStyle}>
          ‹ Toutes les scènes
        </Link>
        <Link to={FICHES_PATH} style={navLinkStyle}>
          Fiches du GDD
        </Link>
        <Link to={profilesHref()} aria-current="page" style={{ ...navLinkStyle, color: redesignText.strong }}>
          Profils d'auteur
        </Link>
        {showAccountLinks && (
          <Link to="/usage" style={navLinkStyle}>
            Usage et coûts
          </Link>
        )}
        {showAccountLinks && (
          <Link to={settingsHref()} aria-keyshortcuts="Control+," style={navLinkStyle}>
            Réglages
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>CTRL+,</span>
          </Link>
        )}
        <HelpLink data-testid="profiles-help-link" style={navLinkStyle}>
          Aide
        </HelpLink>
      </nav>
    </aside>
  )
}
