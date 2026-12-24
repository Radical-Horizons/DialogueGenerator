/**
 * Pourquoi une fiche part ainsi (board `Contexte`, story 15.4) : raison d'une fiche choisie par la
 * recherche, ou sections ajoutées à une fiche de l'auteur ; dépliée, le passage cité et les
 * sections envoyées, celles hors de l'extrait habituel en couleur d'accent.
 */
import { useId, useState, type ReactNode } from 'react'
import type { SelectedElement } from '../../../types/sceneSearch'
import { redesignAccent, redesignFont, redesignRadius, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { drawerLinkStyle, monoCaps } from './contextDrawerStyles'

function quoted(proof: string): string {
  return `« ${proof.trim().replace(/^[«"“]\s*|\s*[»"”]$/g, '')} »`
}

export function ChosenFicheReason({
  element,
  label,
  onExcerpt = false,
  children,
}: {
  element: SelectedElement
  label: string
  /** L'extrait habituel part, avec les sections choisies s'il en reste ; la recherche ne le liste pas. */
  onExcerpt?: boolean
  /** Gestes de l'auteur sur la fiche, au bout de la ligne. */
  children?: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const usual = onExcerpt
    ? ['Extrait habituel']
    : element.sections.filter((section) => !section.added).map((section) => section.title)
  const added = element.sections.filter((section) => section.added).map((section) => section.title)
  const proof = element.justification.reason === 'hint_explicit' ? '' : (element.justification.proof ?? '').trim()
  return (
    <>
      <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'baseline', gap: 9, margin: children ? '-2px 0 1px 25px' : '-2px 0 5px 25px' }}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((value) => !value)}
          style={{ ...drawerLinkStyle, flex: 1, minWidth: 0, display: 'flex', gap: 6, textAlign: 'left' }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
          <span aria-hidden="true" style={{ color: redesignText.muted }}>
            {open ? '▾' : '▸'}
          </span>
        </button>
        {children}
      </div>
      {open && (
        <div
          id={panelId}
          data-testid="context-search-reason-panel"
          style={{
            gridColumn: '1 / -1',
            margin: '0 0 9px 25px',
            padding: '9px 12px',
            borderRadius: redesignRadius.control,
            background: redesignSurface.panel,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
          }}
        >
          {proof && (
            <>
              <span style={monoCaps(10, '0.08em')}>PASSAGE CITÉ</span>
              <span style={{ fontFamily: redesignFont.serif, fontSize: '15px', lineHeight: 1.4, color: redesignText.dialogue }}>
                {quoted(proof)}
              </span>
            </>
          )}
          <span style={{ ...monoCaps(10, '0.08em'), marginTop: proof ? 4 : 0 }}>SECTIONS ENVOYÉES</span>
          <span style={{ fontSize: '12.5px', lineHeight: 1.45, color: redesignText.body }}>
            {element.sections.length === 0 && !onExcerpt ? 'Toute la fiche' : usual.join(', ')}
            {usual.length > 0 && added.length > 0 && ', '}
            {added.length > 0 && <span style={{ color: redesignAccent.text }}>{added.join(', ')}</span>}
          </span>
        </div>
      )}
    </>
  )
}
