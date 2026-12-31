/**
 * Colonne gauche d'un écran hors scène (252 px) : titre mono, contenu, puis « Autour des scènes » en pied.
 * Sous 1024 px, elle s'empile en tête et la navigation se replie en une ligne au-dessus.
 */
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import { settingsHairline, settingsMonoLabel } from '../settings/settingsStyles'
import { AppNavFolded, AppNavFooter } from './AppNavFooter'

export interface AppSideColumnProps {
  /** Nom lu de la colonne. */
  label: string
  /** Titre mono en capitales ; absent, la colonne commence par son contenu. */
  title?: string
  titleTestId?: string
  stacked: boolean
  /** Lien de retour, en tête de colonne ; empilé, il prend la place de « ‹ Toutes les scènes ». */
  lead?: ReactNode
  children?: ReactNode
}

export function AppSideColumn({ label, title, titleTestId, stacked, lead, children }: AppSideColumnProps) {
  return (
    <aside
      aria-label={label}
      style={{
        width: stacked ? '100%' : 252,
        flex: 'none',
        boxSizing: 'border-box',
        borderRight: stacked ? 'none' : settingsHairline,
        borderBottom: stacked && children ? settingsHairline : 'none',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflowY: stacked ? 'visible' : 'auto',
      }}
    >
      {stacked ? <AppNavFolded lead={lead} /> : lead}
      {title && (
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', height: 51, boxSizing: 'border-box', padding: '14px 20px 9px' }}>
          <span data-testid={titleTestId} style={settingsMonoLabel}>
            {title}
          </span>
        </div>
      )}
      {children}
      {!stacked && (
        <>
          <span style={{ flex: 1 }} />
          <AppNavFooter />
        </>
      )}
    </aside>
  )
}

export interface AppSectionLink {
  id: string
  label: string
  to: string
  /** Sous-titre mono (nom du modèle, « n VOIX »). */
  sub?: string
}

/** Sections d'un écran, celle qui est ouverte marquée d'un filet à l'accent. */
export function AppSectionLinks({
  label,
  sections,
  currentId,
  testIdPrefix,
  stacked,
}: {
  label: string
  sections: readonly AppSectionLink[]
  /** `null` : les liens mènent à un endroit de la page, aucun n'est « ouvert ». */
  currentId: string | null
  testIdPrefix: string
  stacked: boolean
}) {
  return (
    <nav aria-label={label} style={{ flex: 'none', display: 'flex', flexDirection: 'column', borderBottom: stacked ? 'none' : settingsHairline }}>
      {sections.map((section) => {
        const current = section.id === currentId
        return (
          <Link
            key={section.id}
            to={section.to}
            replace={currentId === null}
            aria-current={current ? 'page' : undefined}
            data-testid={`${testIdPrefix}-${section.id}`}
            className="dg-list-row"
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
              background: current ? redesignAccent.selectedBg : undefined,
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
            {section.sub && (
              <span
                data-testid={`${testIdPrefix}-${section.id}-sub`}
                style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.04em', color: redesignText.muted }}
              >
                {section.sub}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
