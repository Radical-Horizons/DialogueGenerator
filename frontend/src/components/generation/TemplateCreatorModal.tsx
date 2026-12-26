/**
 * Modal de création d'un template custom : 4 champs + aperçu lecture seule figé.
 */
import { useEffect, type CSSProperties } from 'react'
import { theme } from '../../theme'
import { redesignBackdrop, redesignRadius } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { ContextDroppingRulesEditor } from '../graph/ContextDroppingRulesEditor'
import { useTemplateEditorChrome } from './templateEditorChrome'
import { TemplateLabelledField } from './TemplateLabelledField'
import { TemplateSnapshotPreview } from './TemplateSnapshotPreview'
import { useTemplateCreation } from './useTemplateCreation'
import type { TemplateConfiguration } from '../../types/template'

export interface TemplateCreatorModalProps {
  isOpen: boolean
  /** Snapshot figé à l'ouverture (instructions, IDs GDD, modèle). */
  snapshot: TemplateConfiguration
  /** Fermeture (Annuler ou overlay). */
  onClose: () => void
}

/** Le formulaire vit le temps d'une ouverture : fermé, il est démonté et repart vide. */
export function TemplateCreatorModal({ isOpen, snapshot, onClose }: TemplateCreatorModalProps) {
  return isOpen ? <TemplateCreatorForm snapshot={snapshot} onClose={onClose} /> : null
}

function TemplateCreatorForm({ snapshot, onClose }: Omit<TemplateCreatorModalProps, 'isOpen'>) {
  const { isNarrow, chrome, type, sectionStyle, inputStyle } = useTemplateEditorChrome()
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

  const buttonStyle: CSSProperties = {
    padding: chrome.buttonPadding,
    borderRadius: `${redesignRadius.control}px`,
    fontSize: `${chrome.buttonFontRem}rem`,
    flex: isNarrow ? '1 1 auto' : undefined,
  }
  const field = (key: keyof typeof fields) => ({
    id: `template-${key}`,
    'data-testid': `template-form-${key}`,
    value: fields[key],
    onChange: (event: { target: { value: string } }) => changeFields({ [key]: event.target.value }),
  })

  return (
    <div
      data-testid="template-creator-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Sauvegarder comme template"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: redesignBackdrop.a70,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: layer.modal,
        padding: isNarrow ? '0.6rem' : '1rem',
      }}
      onClick={isCreating ? undefined : onClose}
    >
      <div
        onClick={(event) => event.stopPropagation()}
        style={{
          backgroundColor: theme.background.panel,
          padding: chrome.cardPadding,
          borderRadius: `${redesignRadius.node}px`,
          width: isNarrow ? '100%' : 'min(32rem, 92vw)',
          maxWidth: '500px',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: `1px solid ${theme.border.primary}`,
        }}
      >
        <h3 style={{ marginTop: 0, color: theme.text.primary, fontSize: `${type.titleFontRem}rem` }}>
          Sauvegarder comme template
        </h3>

        <TemplateLabelledField htmlFor="template-name" label="Nom">
          <input
            {...field('name')}
            type="text"
            placeholder="Ex: Confrontation première rencontre"
            maxLength={120}
            style={inputStyle}
          />
        </TemplateLabelledField>
        <TemplateLabelledField htmlFor="template-description" label="Description">
          <textarea {...field('description')} maxLength={2000} rows={3} style={{ ...inputStyle, resize: 'vertical' }} />
        </TemplateLabelledField>
        <TemplateLabelledField htmlFor="template-category" label="Catégorie">
          <input {...field('category')} type="text" placeholder="Ex: Confrontation" maxLength={120} style={inputStyle} />
        </TemplateLabelledField>
        <TemplateLabelledField htmlFor="template-icon" label="Icône (emoji)">
          <input
            {...field('icon')}
            type="text"
            maxLength={16}
            style={{ ...inputStyle, width: '4rem', textAlign: 'center', fontSize: '1.5rem' }}
          />
        </TemplateLabelledField>

        <TemplateSnapshotPreview snapshot={snapshot} />

        <div data-testid="template-form-context-dropping-rules" style={sectionStyle}>
          <div style={{ fontSize: `${type.smallFontRem}rem`, color: theme.text.secondary, marginBottom: '0.5rem' }}>
            Règles anti-context-dropping (copie locale, pas le fichier global)
          </div>
          <ContextDroppingRulesEditor persist={false} value={rules} onChange={changeRules} />
        </div>

        <div
          style={{ display: 'flex', flexWrap: 'wrap', gap: `${chrome.controlGapRem}rem`, justifyContent: 'flex-end' }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isCreating}
            style={{
              ...buttonStyle,
              backgroundColor: theme.background.secondary,
              border: `1px solid ${theme.border.primary}`,
              color: theme.text.primary,
              cursor: isCreating ? 'not-allowed' : 'pointer',
              opacity: isCreating ? 0.6 : 1,
            }}
          >
            Annuler
          </button>
          <button
            type="button"
            data-testid="template-modal-create-btn"
            onClick={() => void create()}
            disabled={!canCreate}
            style={{
              ...buttonStyle,
              backgroundColor: theme.button.primary.background,
              border: 'none',
              color: theme.button.primary.color,
              fontWeight: 600,
              cursor: canCreate ? 'pointer' : 'not-allowed',
              opacity: canCreate ? 1 : 0.6,
            }}
          >
            {isCreating ? 'Sauvegarde…' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  )
}
