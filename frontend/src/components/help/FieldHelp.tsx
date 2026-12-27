import type { CSSProperties, ReactNode } from 'react'
import { useFieldHelp, type FieldHelpSource } from './useFieldHelp'

/** Libellé, « ? » et définition l'un sous l'autre, quand rien ne les sépare. */
export function FieldHelp({ help, children, style }: { help: FieldHelpSource; children: ReactNode; style?: CSSProperties }) {
  const { button, note } = useFieldHelp(help)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0, ...style }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
        {children}
        {button}
      </span>
      {note}
    </div>
  )
}
