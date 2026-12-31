/**
 * Colonne gauche de l'aide (board `Aide`) : retour à l'écran quitté, puis guides. Sous 1024 px, il n'en
 * reste que le retour ; les guides se déplient sous la recherche.
 */
import { Link } from 'react-router-dom'
import type { HelpGuide } from '../../api/help'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignText } from '../../theme/redesignTokens'
import { HELP_HOME_RETURN, helpHref, type HelpLinkState, type HelpOrigin } from '../../utils/helpRoute'
import { AppSideColumn } from '../layout/AppSideColumn'
import { settingsHairline } from '../settings/settingsStyles'

function HelpReturnLink({ origin, stacked }: { origin: HelpOrigin; stacked: boolean }) {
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
        padding: '0 20px',
        borderBottom: stacked ? 'none' : settingsHairline,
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

export function HelpGuidesColumn({ origin, stacked, ...list }: HelpGuideListProps & { origin: HelpOrigin }) {
  return (
    <AppSideColumn
      label="Aide"
      title={stacked ? undefined : 'GUIDES'}
      stacked={stacked}
      // Empilée et sans écran quitté, la navigation a déjà « ‹ Toutes les scènes » en tête.
      lead={stacked && origin.label === HELP_HOME_RETURN.label ? undefined : <HelpReturnLink origin={origin} stacked={stacked} />}
    >
      {!stacked && <HelpGuideList {...list} stacked={false} />}
    </AppSideColumn>
  )
}
