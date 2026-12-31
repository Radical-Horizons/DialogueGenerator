/**
 * Champ d'une consigne de génération (emplacement à écrire, régénération) : une ligne au repos, cinq
 * au plus, puis il défile. ↵ va à la ligne ; CTRL+↵, qui génère, se lit chez l'hôte.
 */
import { forwardRef, type CSSProperties, type TextareaHTMLAttributes } from 'react'
import { redesignControl, redesignText } from '../../../theme/redesignTokens'
import { instructionsRowPx } from './slotStyles'

const LINE_PX = 18
const MAX_LINES = 5

type InstructionsFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'style' | 'rows'> & {
  value: string
  /** Au téléphone ou au doigt : 44 px. */
  tall: boolean
}

export const InstructionsField = forwardRef<HTMLTextAreaElement, InstructionsFieldProps>(function InstructionsField(
  { value, tall, ...field },
  ref,
) {
  const rowPx = instructionsRowPx(tall)
  // Partagé par le champ et sa copie : les deux doivent couper les lignes au même endroit.
  const textStyle: CSSProperties = {
    gridArea: '1 / 1',
    boxSizing: 'border-box',
    minWidth: 0,
    minHeight: rowPx,
    maxHeight: rowPx + (MAX_LINES - 1) * LINE_PX,
    margin: 0,
    padding: `${(rowPx - 2 - LINE_PX) / 2}px 9px`,
    border: `1px solid ${redesignControl.inputBorder}`,
    borderRadius: 6,
    fontFamily: 'inherit',
    fontSize: '13px',
    lineHeight: `${LINE_PX}px`,
    letterSpacing: 'normal',
    whiteSpace: 'pre-wrap',
    overflowWrap: 'anywhere',
  }
  return (
    // La copie invisible donne sa hauteur à la case : le champ suit, sans mesure.
    <span style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)' }}>
      <span aria-hidden="true" style={{ ...textStyle, visibility: 'hidden', overflow: 'hidden' }}>
        {`${value} `}
      </span>
      <textarea
        ref={ref}
        rows={1}
        spellCheck={false}
        value={value}
        {...field}
        style={{
          ...textStyle,
          width: '100%',
          resize: 'none',
          overflowY: 'auto',
          background: 'transparent',
          color: redesignText.body,
        }}
      />
    </span>
  )
})
