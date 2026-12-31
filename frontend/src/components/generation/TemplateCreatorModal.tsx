/**
 * Création d'un template depuis une scène : nom, description, catégorie et aperçu figé, en lecture seule.
 */
import { useEffect } from 'react'
import type { TemplateConfiguration } from '../../types/template'
import { TemplateLabelledField } from './TemplateLabelledField'
import { TemplateOwnRules } from './TemplateOwnRules'
import { TemplateSnapshotPreview } from './TemplateSnapshotPreview'
import { TemplateWindow } from './TemplateWindow'
import { useTemplateWindowStyles } from './templateWindowStyles'
import { useTemplateCreation, type TemplateCreationFields } from './useTemplateCreation'

export interface TemplateCreatorModalProps {
  /** Snapshot figé à l'ouverture (instructions, IDs GDD, modèle). */
  snapshot: TemplateConfiguration
  /** Fermeture (Annuler ou overlay). */
  onClose: () => void
}

/** Montée le temps d'une ouverture : la démonter la ferme et la vide. */
export function TemplateCreatorModal({ snapshot, onClose }: TemplateCreatorModalProps) {
  const { isNarrow, fieldStyle, buttonStyle } = useTemplateWindowStyles()
  const { fields, changeFields, rules, changeRules, isCreating, canCreate, create } = useTemplateCreation(
    snapshot,
    onClose,
  )

  useEffect(() => {
    // Pendant la création, ni ÉCHAP ni un clic à côté ne ferment.
    if (isCreating) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isCreating, onClose])

  const grow = isNarrow ? '1 1 auto' : undefined
  const field = (key: keyof TemplateCreationFields) => ({
    id: `template-${key}`,
    'data-testid': `template-form-${key}`,
    value: fields[key],
    onChange: (event: { target: { value: string } }) => changeFields({ [key]: event.target.value }),
  })

  return (
    <TemplateWindow
      testId="template-creator-modal"
      title="Enregistrer comme template"
      maxWidth={560}
      onClose={isCreating ? undefined : onClose}
      footer={
        <>
          <span style={{ flex: isNarrow ? undefined : 1 }} />
          <button type="button" onClick={onClose} disabled={isCreating} style={{ ...buttonStyle, flex: grow }}>
            Annuler
          </button>
          <button
            type="button"
            data-testid="template-modal-create-btn"
            onClick={() => void create()}
            disabled={!canCreate}
            className="dg-btn-primary"
            style={{
              minHeight: buttonStyle.minHeight,
              padding: buttonStyle.padding,
              borderRadius: buttonStyle.borderRadius,
              fontSize: buttonStyle.fontSize,
              flex: grow,
            }}
          >
            {isCreating ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </>
      }
    >
      <TemplateLabelledField htmlFor="template-name" label="Nom">
        <input
          {...field('name')}
          type="text"
          placeholder="Ex : Confrontation première rencontre"
          maxLength={120}
          style={fieldStyle}
        />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-description" label="Description">
        <textarea
          {...field('description')}
          maxLength={2000}
          rows={3}
          style={{ ...fieldStyle, resize: 'vertical', lineHeight: 1.55 }}
        />
      </TemplateLabelledField>
      <TemplateLabelledField htmlFor="template-category" label="Catégorie">
        <input {...field('category')} type="text" placeholder="Ex : Confrontation" maxLength={120} style={fieldStyle} />
      </TemplateLabelledField>

      <TemplateSnapshotPreview snapshot={snapshot} />

      <TemplateOwnRules testId="template-form-context-dropping-rules" rules={rules} onChange={changeRules} />
    </TemplateWindow>
  )
}
