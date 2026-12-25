/**
 * Colonne gauche du board `Fiches` (252 px) : catégories comptées, source, navigation
 * « Autour des scènes ». Réglages (`/reglages`, 20.27 lot A) pour un compte ; Profils d'auteur
 * arrive avec 20.27 lot B.
 */
import { Link } from 'react-router-dom'
import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import type { GddFicheCategory } from '../../types/gddFiches'
import { HelpLink } from '../help/HelpLink'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { settingsHref } from '../settings/settingsModel'
import { profilesHref } from '../profiles/profilesModel'
import { fichesHref } from './gddFichesModel'
import { fichesHairline, fichesMonoLabel } from './fichesStyles'

export interface FichesCategoryColumnProps {
  total: number | null
  categories: GddFicheCategory[]
  currentKey: string
  stacked: boolean
  /** Faux pour l'invité : les réglages sont en écriture. */
  showAccountLinks?: boolean
}

const navLinkStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  padding: '7px 20px',
  fontSize: '13px',
  color: redesignText.secondary,
  textDecoration: 'none',
}

export function FichesCategoryColumn({
  total,
  categories,
  currentKey,
  stacked,
  showAccountLinks = false,
}: FichesCategoryColumnProps) {
  return (
    <aside
      aria-label="Catégories de fiches"
      style={{
        width: stacked ? '100%' : 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: stacked ? 'none' : fichesHairline,
        borderBottom: stacked ? fichesHairline : 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', height: 51, boxSizing: 'border-box', padding: '14px 20px 9px' }}>
        <span data-testid="fiches-total" style={fichesMonoLabel}>
          FICHES DU GDD{total !== null ? ` — ${total}` : ''}
        </span>
      </div>
      <nav aria-label="Catégories" style={{ display: 'flex', flexDirection: 'column' }}>
        {categories.map((category) => {
          const current = category.key === currentKey
          return (
            <Link
              key={category.key}
              to={fichesHref(category.key)}
              aria-current={current ? 'page' : undefined}
              data-testid="fiches-category"
              style={{
                display: 'flex',
                alignItems: 'baseline',
                justifyContent: 'space-between',
                padding: '11px 20px',
                textDecoration: 'none',
                borderTop: fichesHairline,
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
                {category.label}
              </span>
              <span
                style={{
                  fontFamily: redesignFont.mono,
                  fontSize: '10.5px',
                  letterSpacing: '0.04em',
                  color: current ? redesignAccent.text : redesignText.muted,
                }}
              >
                {category.count}
              </span>
            </Link>
          )
        })}
      </nav>
      <div style={{ borderTop: fichesHairline, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span style={{ ...fichesMonoLabel, letterSpacing: '0.1em' }}>SOURCE</span>
        <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          Lu depuis Notion. Les fiches se modifient dans Notion ; ici, elles nourrissent le contexte des générations.
        </span>
      </div>
      {!stacked && <span style={{ flex: 1 }} />}
      <nav
        aria-label="Autour des scènes"
        style={{ display: 'flex', flexDirection: 'column', padding: '9px 0 14px', borderTop: fichesHairline }}
      >
        <Link to={SCENE_PATH} style={navLinkStyle}>
          ‹ Toutes les scènes
        </Link>
        <Link to={fichesHref(currentKey)} aria-current="page" style={{ ...navLinkStyle, color: redesignText.strong }}>
          Fiches du GDD
        </Link>
        <Link to={profilesHref()} data-testid="fiches-profiles-link" style={navLinkStyle}>
          Profils d'auteur
        </Link>
        {showAccountLinks && (
          <Link to="/usage" style={navLinkStyle}>
            Usage et coûts
          </Link>
        )}
        {showAccountLinks && (
          <Link to={settingsHref()} aria-keyshortcuts="Control+," data-testid="fiches-settings-link" style={navLinkStyle}>
            Réglages
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>CTRL+,</span>
          </Link>
        )}
        <HelpLink
          data-testid="fiches-help-link"
          style={stacked ? { ...navLinkStyle, minHeight: TOUCH_TARGET_MIN_PX, boxSizing: 'border-box', alignItems: 'center' } : navLinkStyle}
        >
          Aide
        </HelpLink>
      </nav>
    </aside>
  )
}
