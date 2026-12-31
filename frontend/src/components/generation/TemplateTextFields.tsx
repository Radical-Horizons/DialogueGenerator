import { redesignSpacing, redesignState } from '../../theme/redesignTokens'
import { TemplateLabelledField } from './TemplateLabelledField'
import { useTemplateWindowStyles } from './templateWindowStyles'
import { TEMPLATE_NAME_REQUIRED, type TemplateDraft, type TemplateEditor } from './useTemplateEditor'

type TextKey = 'name' | 'description' | 'category' | 'instructions'

/** Nom, description, catégorie et instructions. L'icône du template, plus affichée nulle part, est gardée. */
export function TemplateTextFields({ draft, editor }: { draft: TemplateDraft; editor: TemplateEditor }) {
  const { nameError, changeText, saveNow } = editor
  const { fieldStyle } = useTemplateWindowStyles()
  const areaStyle = { ...fieldStyle, resize: 'vertical', lineHeight: 1.55 } as const
  const field = (key: TextKey) => ({
    id: `template-edit-${key}`,
    'data-testid': `template-edit-${key}`,
    value: draft[key],
    onChange: (event: { target: { value: string } }) => changeText({ [key]: event.target.value }),
    onBlur: () => void saveNow(),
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
          style={nameError ? { ...fieldStyle, border: `1px solid ${redesignState.error}` } : fieldStyle}
        />
        {nameError && (
          <div
            id="template-edit-name-error"
            data-testid="template-edit-name-error"
            style={{ marginTop: redesignSpacing.xs, fontSize: '12px', color: redesignState.error }}
          >
            {TEMPLATE_NAME_REQUIRED}
          </div>
        )}
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-description" label="Description">
        <textarea {...field('description')} maxLength={2000} rows={2} style={areaStyle} />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-category" label="Catégorie">
        <input {...field('category')} type="text" maxLength={120} style={fieldStyle} />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-edit-instructions" label="Instructions">
        <textarea {...field('instructions')} rows={6} style={areaStyle} />
      </TemplateLabelledField>
    </>
  )
}
