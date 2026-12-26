import type { CSSProperties, ReactNode } from 'react'
import { theme } from '../../theme'
import { redesignRadius } from '../../theme/redesignTokens'
import { useTemplateEditorChrome } from './templateEditorChrome'
import { TEMPLATE_NAME_REQUIRED, type TemplateDraft, type TemplateEditor } from './useTemplateEditor'

type TextKey = 'name' | 'description' | 'category' | 'icon' | 'instructions'

/** Nom, description, catégorie, icône et instructions du template. */
export function TemplateTextFields({ draft, editor }: { draft: TemplateDraft; editor: TemplateEditor }) {
  const { nameError, readOnly, changeText, saveNow } = editor
  const { chrome } = useTemplateEditorChrome()
  const inputStyle: CSSProperties = {
    width: '100%',
    padding: chrome.selectTriggerPadding,
    backgroundColor: theme.background.secondary,
    border: `1px solid ${theme.input.border}`,
    borderRadius: `${redesignRadius.control}px`,
    color: theme.text.primary,
    fontSize: `${chrome.buttonFontRem}rem`,
    boxSizing: 'border-box',
  }
  const field = (key: TextKey) => ({
    id: `template-edit-${key}`,
    'data-testid': `template-edit-${key}`,
    value: draft[key],
    onChange: (event: { target: { value: string } }) => changeText({ [key]: event.target.value }),
    onBlur: () => void saveNow(),
    readOnly,
  })

  return (
    <>
      <LabelledField htmlFor="template-edit-name" label="Nom">
        <input
          {...field('name')}
          type="text"
          aria-invalid={nameError || undefined}
          aria-describedby={nameError ? 'template-edit-name-error' : undefined}
          maxLength={120}
          style={{ ...inputStyle, ...(nameError ? { borderColor: theme.state.error.color } : {}) }}
        />
        {nameError && (
          <div
            id="template-edit-name-error"
            data-testid="template-edit-name-error"
            role="alert"
            style={{ marginTop: '0.35rem', fontSize: `${chrome.labelFontRem}rem`, color: theme.state.error.color }}
          >
            {TEMPLATE_NAME_REQUIRED}
          </div>
        )}
      </LabelledField>
      <LabelledField htmlFor="template-edit-description" label="Description">
        <textarea {...field('description')} maxLength={2000} rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      </LabelledField>
      <LabelledField htmlFor="template-edit-category" label="Catégorie">
        <input {...field('category')} type="text" maxLength={120} style={inputStyle} />
      </LabelledField>
      <LabelledField htmlFor="template-edit-icon" label="Icône (emoji)">
        <input
          {...field('icon')}
          type="text"
          maxLength={16}
          style={{ ...inputStyle, width: '4rem', textAlign: 'center', fontSize: '1.5rem' }}
        />
      </LabelledField>
      <LabelledField htmlFor="template-edit-instructions" label="Instructions">
        <textarea {...field('instructions')} rows={4} style={{ ...inputStyle, resize: 'vertical' }} />
      </LabelledField>
    </>
  )
}

function LabelledField({ htmlFor, label, children }: { htmlFor: string; label: string; children: ReactNode }) {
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
