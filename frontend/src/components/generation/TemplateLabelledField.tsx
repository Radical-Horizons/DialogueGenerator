import type { ReactNode } from 'react'
import { theme } from '../../theme'
import { useTemplateEditorChrome } from './templateEditorChrome'

/** Champ d'un template sous son libellé, à la création comme à l'édition. */
export function TemplateLabelledField({
  htmlFor,
  label,
  children,
}: {
  htmlFor: string
  label: string
  children: ReactNode
}) {
  const { chrome, sectionStyle } = useTemplateEditorChrome()
  return (
    <div style={sectionStyle}>
      <label
        htmlFor={htmlFor}
        style={{
          display: 'block',
          marginBottom: '0.5rem',
          color: theme.text.secondary,
          fontSize: `${chrome.labelFontRem}rem`,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  )
}
