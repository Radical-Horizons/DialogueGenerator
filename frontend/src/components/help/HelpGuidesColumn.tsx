/**
 * Colonne gauche de l'aide (board `Aide`, 252 px) : retour à l'écran quitté, guides, « Autour des
 * scènes ». Au téléphone, il n'en reste que le retour ; les guides se déplient sous la recherche.
 */
import type { CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import type { HelpGuide } from '../../api/help'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { helpHref, type HelpLinkState, type HelpOrigin } from '../../utils/helpRoute'
import { FICHES_PATH } from '../fiches/gddFichesModel'
import { profilesHref } from '../profiles/profilesModel'
import { SCENE_PATH } from '../scene/shell/sceneRoute'
import { settingsHref } from '../settings/settingsModel'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'

export function HelpReturnLink({ origin, stacked }: { origin: HelpOrigin; stacked: boolean }) {
  return (
    <Link
      to={origin.path}
      data-testid="help-return"
      style={{
        minHeight: stacked ? TOUCH_TARGET_MIN_PX : 56,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
        gap: 2,
        padding: stacked ? '0 16px' : '0 20px',
        borderBottom: settingsHairline,
        textDecoration: 'none',
      }}
    >
      <span style={{ fontSize: stacked ? '14px' : '13.5px', fontWeight: 500, color: redesignAccent.text }}>‹ {origin.label}</span>
      {!stacked && origin.detail && (
        <span
          style={{ fontSize: '12px', color: redesignText.secondary, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
        >
          {origin.detail}
        </span>
      )}
    </Link>
  )
}

export interface HelpGuideListProps {
  guides: readonly HelpGuide[]
  /** `null` : la recherche est ouverte, aucun guide n'est marqué. */
  currentId: string | null
  linkState: HelpLinkState
  stacked: boolean
}

export function HelpGuideList({ guides, currentId, linkState, stacked }: HelpGuideListProps) {
  return (
    <nav aria-label="Guides" style={{ display: 'flex', flexDirection: 'column', borderBottom: settingsHairline }}>
      {guides.map((guide) => {
        const current = guide.id === currentId
        return (
          <Link
            key={guide.id}
            to={helpHref(guide.id)}
            state={linkState}
            aria-current={current ? 'page' : undefined}
            data-testid={`help-nav-${guide.id}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: stacked ? '7px 16px' : '7px 20px',
              minHeight: stacked ? TOUCH_TARGET_MIN_PX : 32,
              boxSizing: 'border-box',
              fontSize: stacked ? '14px' : '13.5px',
              lineHeight: 1.35,
              fontWeight: current ? 500 : 400,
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
  )
}

const aroundLinkStyle: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '7px 20px',
  fontSize: '13px',
  color: redesignText.secondary,
  textDecoration: 'none',
}

export function HelpGuidesColumn({
  origin,
  isGuest,
  ...list
}: Omit<HelpGuideListProps, 'stacked'> & { origin: HelpOrigin; isGuest: boolean }) {
  return (
    <aside
      aria-label="Aide"
      style={{
        width: 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: settingsHairline,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflowY: 'auto',
      }}
    >
      <HelpReturnLink origin={origin} stacked={false} />
      <span style={{ ...settingsMonoLabel, padding: '14px 20px 9px' }}>GUIDES</span>
      <HelpGuideList {...list} stacked={false} />
      <span style={{ flex: 1 }} />
      <nav
        aria-label="Autour des scènes"
        style={{ display: 'flex', flexDirection: 'column', padding: '9px 0 14px', borderTop: settingsHairline }}
      >
        <Link to={SCENE_PATH} style={aroundLinkStyle}>
          ‹ Toutes les scènes
        </Link>
        <Link to={FICHES_PATH} style={aroundLinkStyle}>
          Fiches du GDD
        </Link>
        <Link to={profilesHref()} style={aroundLinkStyle}>
          Profils d'auteur
        </Link>
        {!isGuest && (
          <Link to="/usage" style={aroundLinkStyle}>
            Usage et coûts
          </Link>
        )}
        {!isGuest && (
          <Link to={settingsHref()} aria-keyshortcuts="Control+," style={aroundLinkStyle}>
            Réglages
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', color: redesignText.label }}>CTRL+,</span>
          </Link>
        )}
        <Link to={helpHref()} state={list.linkState} style={{ ...aroundLinkStyle, color: redesignText.strong }}>
          Aide
        </Link>
      </nav>
    </aside>
  )
}
