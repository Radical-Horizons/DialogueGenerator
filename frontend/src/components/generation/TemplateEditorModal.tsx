/**
 * Modal d'édition d'un template custom : métadonnées, instructions, snapshot, timeline.
 *
 * S'enregistre seul (story 20.27 lot B, principe « jamais de bouton Sauvegarder ») : les champs
 * de texte 800 ms après la dernière frappe et au blur, la configuration, les règles et
 * « Restaurer » au changement. « Fermer » (et ÉCHAP) enregistre ce qui reste. Un nom vide est
 * dit en place, sans envoi. Invité : lecture seule, dite dans la fenêtre.
 *
 * Le brouillon et ses envois sont dans `useTemplateEditor`.
 */
import type { CSSProperties } from 'react'
import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import { redesignAccent, redesignBackdrop, redesignFont, redesignRadius, redesignState, redesignText } from '../../theme/redesignTokens'
import type { Template } from '../../types/template'
import { settingsSaveLabel } from '../../utils/settingsModel'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { TemplateContextPreview } from './TemplateContextPreview'
import { useTemplateEditorChrome } from './templateEditorChrome'
import { TemplateHistoryBlock } from './TemplateHistoryBlock'
import { TemplateRulesBlock } from './TemplateRulesBlock'
import { TemplateTextFields } from './TemplateTextFields'
import { TEMPLATE_GUEST_TEXT, useTemplateEditor } from './useTemplateEditor'

export interface TemplateEditorModalProps {
  isOpen: boolean
  template: Template | null
  onClose: () => void
  /** Appelé après chaque PUT 200 (ex. reset des filtres). */
  onSaved?: () => void
}

const saveStateStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  letterSpacing: '0.05em',
  color: redesignText.muted,
}

export function TemplateEditorModal({ isOpen, template, onClose, onSaved }: TemplateEditorModalProps) {
  const { isNarrow, chrome, type } = useTemplateEditorChrome()
  const editor = useTemplateEditor({ isOpen, template, onClose, onSaved })
  const { draft, readOnly, saveState, close } = editor

  if (!isOpen || !template || !draft) {
    return null
  }

  return (
    <ModalFocusTrap onClose={close}>
      <div
        data-testid="template-editor-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Éditer le template"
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
        onClick={close}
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
          <h3
            style={{
              marginTop: 0,
              color: theme.text.primary,
              fontSize: `${type.titleFontRem}rem`,
            }}
          >
            {readOnly ? 'Template' : 'Éditer le template'}
          </h3>
          {readOnly && (
            <p
              data-testid="template-editor-guest"
              style={{ margin: '0 0 0.75rem', fontSize: `${chrome.labelFontRem}rem`, color: theme.text.secondary }}
            >
              {TEMPLATE_GUEST_TEXT}
            </p>
          )}

          <TemplateTextFields draft={draft} editor={editor} />
          <TemplateContextPreview configuration={draft.configuration} />
          <TemplateRulesBlock rules={draft.configuration.contextDroppingRules} editor={editor} />
          <TemplateHistoryBlock editor={editor} />

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: `${chrome.controlGapRem}rem`,
              justifyContent: 'space-between',
            }}
          >
            {readOnly ? (
              <span style={saveStateStyle}>LECTURE SEULE · INVITÉ</span>
            ) : (
              <span role="status" data-testid="template-editor-save-state" style={saveStateStyle}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 99,
                    background:
                      saveState.status === 'error'
                        ? redesignState.error
                        : saveState.status === 'saving'
                          ? redesignAccent.base
                          : redesignState.ok,
                  }}
                />
                {settingsSaveLabel(saveState)}
              </span>
            )}
            <button
              type="button"
              data-testid="template-editor-close-btn"
              onClick={close}
              style={{
                minHeight: isNarrow ? TOUCH_TARGET_MIN_PX : undefined,
                padding: chrome.buttonPadding,
                backgroundColor: 'transparent',
                border: `1px solid ${theme.border.primary}`,
                borderRadius: `${redesignRadius.control}px`,
                color: theme.text.primary,
                cursor: 'pointer',
                fontSize: `${chrome.buttonFontRem}rem`,
                flex: isNarrow ? '1 1 auto' : undefined,
              }}
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
