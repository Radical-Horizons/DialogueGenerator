import type { ReactNode } from 'react'
import { redesignSpacing } from '../../theme/redesignTokens'
import { useTemplateWindowStyles } from './templateWindowStyles'

/** Champ d'une fenêtre de templates, sous son libellé. */
export function TemplateLabelledField({
  htmlFor,
  label,
  children,
}: {
  htmlFor: string
  label: string
  children: ReactNode
}) {
  const { labelStyle } = useTemplateWindowStyles()
  return (
    <div style={{ marginBottom: redesignSpacing.md }}>
      <label htmlFor={htmlFor} style={labelStyle}>
        {label}
      </label>
      {children}
    </div>
  )
}
