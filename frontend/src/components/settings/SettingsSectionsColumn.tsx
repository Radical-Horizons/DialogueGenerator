/**
 * Colonne gauche du board `Reglages` (252 px) : sections avec leur sous-titre mono, puis la
 * navigation « Autour des scènes ». Sous 1024 px, elle s'empile en tête, cibles de 44 px.
 */
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { HelpLink } from '../help/HelpLink'
import { profilesHref } from '../profiles/profilesModel'
import { settingsHref, visibleSettingsSections, type SettingsSectionId } from '../../utils/settingsModel'
import { settingsHairline, settingsMonoLabel } from './settingsStyles'

export interface SettingsSectionsColumnProps {
  currentId: SettingsSectionId
  /** Sous-titre mono par section (nom du modèle, « n FICHES », « REPRISE »). */
  subtitles: Partial<Record<SettingsSectionId, string>>
  stacked: boolean
  isGuest: boolean
}

export function SettingsSectionsColumn({ currentId, subtitles, stacked, isGuest }: SettingsSectionsColumnProps) {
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
      aria-label="Sections des réglages"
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
        <span style={settingsMonoLabel}>RÉGLAGES</span>
      </div>
      <nav aria-label="Réglages" style={{ display: 'flex', flexDirection: 'column', borderBottom: settingsHairline }}>
        {visibleSettingsSections(isGuest).map((section) => {
          const current = section.id === currentId
          const sub = subtitles[section.id]
          return (
            <Link
              key={section.id}
              to={settingsHref(section.id)}
              aria-current={current ? 'page' : undefined}
              data-testid={`settings-nav-${section.id}`}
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
                  data-testid={`settings-nav-${section.id}-sub`}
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
        <Link to={SCENE_PATH} style={navLinkStyle}>
          ‹ Toutes les scènes
        </Link>
        <Link to={FICHES_PATH} style={navLinkStyle}>
          Fiches du GDD
        </Link>
        <Link to={profilesHref()} data-testid="settings-profiles-link" style={navLinkStyle}>
          Profils d'auteur
        </Link>
        {!isGuest && (
          <Link to="/usage" style={navLinkStyle}>
            Usage et coûts
          </Link>
        )}
        <Link
          to={settingsHref()}
          aria-keyshortcuts="Control+,"
          style={{ ...navLinkStyle, color: redesignText.strong }}
        >
          Réglages
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>CTRL+,</span>
        </Link>
        <HelpLink data-testid="settings-help-link" style={navLinkStyle}>
          Aide
        </HelpLink>
      </nav>
    </aside>
  )
}
