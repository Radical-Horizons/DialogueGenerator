/**
 * Colonne gauche du board `Fiches` : catégories comptées et source.
 */
import { Link } from 'react-router-dom'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'
import type { GddFicheCategory } from '../../types/gddFiches'
import { AppSideColumn } from '../layout/AppSideColumn'
import { fichesHref } from './gddFichesModel'
import { fichesHairline, fichesMonoLabel } from './fichesStyles'

export interface FichesCategoryColumnProps {
  total: number | null
  categories: GddFicheCategory[]
  currentKey: string
  stacked: boolean
}

export function FichesCategoryColumn({ total, categories, currentKey, stacked }: FichesCategoryColumnProps) {
  return (
    <AppSideColumn
      label="Catégories de fiches"
      title={`FICHES DU GDD${total !== null ? ` — ${total}` : ''}`}
      titleTestId="fiches-total"
      stacked={stacked}
    >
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
    </AppSideColumn>
  )
}
