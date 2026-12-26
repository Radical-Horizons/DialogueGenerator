import { theme } from '../../theme'
import { useTemplateEditorChrome } from './templateEditorChrome'
import { TemplateLabelledField } from './TemplateLabelledField'
import { TEMPLATE_NAME_REQUIRED, type TemplateDraft, type TemplateEditor } from './useTemplateEditor'

type TextKey = 'name' | 'description' | 'category' | 'icon' | 'instructions'

/** Nom, description, catégorie, icône et instructions du template. */
export function TemplateTextFields({ draft, editor }: { draft: TemplateDraft; editor: TemplateEditor }) {
  const { nameError, readOnly, changeText, saveNow } = editor
  const { chrome, inputStyle } = useTemplateEditorChrome()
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
      <TemplateLabelledField htmlFor="template-edit-name" label="Nom">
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
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-description" label="Description">
        <textarea {...field('description')} maxLength={2000} rows={2} style={{ ...inputStyle, resize: 'vertical' }} />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-category" label="Catégorie">
        <input {...field('category')} type="text" maxLength={120} style={inputStyle} />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-icon" label="Icône (emoji)">
        <input
          {...field('icon')}
          type="text"
          maxLength={16}
          style={{ ...inputStyle, width: '4rem', textAlign: 'center', fontSize: '1.5rem' }}
        />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-instructions" label="Instructions">
        <textarea {...field('instructions')} rows={4} style={{ ...inputStyle, resize: 'vertical' }} />
      </TemplateLabelledField>
    </>
  )
}
