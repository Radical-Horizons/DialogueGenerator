/**
 * Aide d'un champ (story 11.3, board `Comprendre`), seule façon d'expliquer un terme sur place : « ? »
 * à côté du libellé, définition dépliée sous le champ. Pas de bulle : en portail, elle fermerait le
 * popover (clic au-dehors) ; dans un tiroir qui défile, elle serait coupée.
 *
 * Ouverte au clic, à ENTRÉE ou au doigt, jamais au survol ; une seule à la fois. ÉCHAP ferme l'aide
 * avant le popover ou le tiroir qui la porte. Le lien ouvre l'aide dans un nouvel onglet : la saisie
 * en cours reste en place.
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useEscapeLayer } from '../../hooks/useEscapeLayer'
import { useCoarsePointerMatch } from '../../hooks/useGraphContextMenuLongPress'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { HELP_TERMS, type HelpTerm, type HelpTermId } from '../../utils/helpTerms'
import { HelpLink } from './HelpLink'

const TARGET_PX = 24
const TOUCH_TARGET_PX = 44

/** Un terme des guides, ou une explication qui ne vaut que pour cet écran (sans lien). */
export type FieldHelpSource = HelpTermId | { name: string; content: ReactNode }

let closeOpenHelp: (() => void) | null = null

/** Une fenêtre modale ouverte par-dessus l'aide garde son ÉCHAP. */
function behindModal(noteId: string): boolean {
  const modal = document.activeElement?.closest('[aria-modal="true"]')
  return Boolean(modal && !modal.contains(document.getElementById(noteId)))
}

const glyphStyle = (open: boolean): CSSProperties => ({
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 16,
  height: 16,
  boxSizing: 'border-box',
  borderRadius: 99,
  border: `1px solid ${open ? redesignAccent.text : redesignControl.inputBorder}`,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  lineHeight: 1,
  letterSpacing: 0,
  color: open ? redesignAccent.text : redesignText.secondary,
})

const noteStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 5,
  minWidth: 0,
  boxSizing: 'border-box',
  padding: '9px 11px',
  border: `1px solid ${redesignHairline.strong}`,
  borderRadius: 6,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  fontWeight: 400,
  lineHeight: 1.5,
  letterSpacing: 0,
  textAlign: 'left',
  textTransform: 'none',
  whiteSpace: 'normal',
}

/** « ? » à poser à côté du libellé, et définition à poser sous le champ ; `null` : ni l'un ni l'autre. */
export function useFieldHelp(source: FieldHelpSource | null): { button: ReactNode; note: ReactNode } {
  const noteId = useId()
  const [open, setOpen] = useState(false)
  const target = useCoarsePointerMatch() ? TOUCH_TARGET_PX : TARGET_PX
  useEscapeLayer(open, () => {
    if (behindModal(noteId)) return false
    setOpen(false)
  })
  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    closeOpenHelp?.()
    closeOpenHelp = close
    return () => {
      if (closeOpenHelp === close) closeOpenHelp = null
    }
  }, [open])

  if (source === null) return { button: null, note: null }
  const term: HelpTerm | null = typeof source === 'string' ? HELP_TERMS[source] : null
  const name = typeof source === 'string' ? HELP_TERMS[source].name : source.name
  return {
    button: (
      <button
        type="button"
        className="dg-field-help"
        aria-label={`Aide : ${name}`}
        aria-expanded={open}
        aria-controls={open ? noteId : undefined}
        onClick={() => setOpen((value) => !value)}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flex: 'none',
          width: target,
          height: target,
          // À la souris, la cible déborde de la ligne de texte sans l'agrandir.
          margin: target === TARGET_PX ? '-4px 0' : 0,
          padding: 0,
          border: 'none',
          background: 'transparent',
          cursor: 'pointer',
          verticalAlign: 'middle',
        }}
      >
        <span aria-hidden="true" style={glyphStyle(open)}>
          ?
        </span>
      </button>
    ),
    note: open ? (
      <div id={noteId} role="note" aria-label={name} data-testid="field-help" style={noteStyle}>
        {term ? <span>{term.definition}</span> : (source as { content: ReactNode }).content}
        {term && (
          <HelpLink
            newTab
            guideId={term.guide}
            sectionId={term.section}
            style={{ color: redesignText.secondary, fontSize: '12px' }}
          >
            Aide : {term.sectionTitle}
          </HelpLink>
        )}
      </div>
    ) : null,
  }
}
