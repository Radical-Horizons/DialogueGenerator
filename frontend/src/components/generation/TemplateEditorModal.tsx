/**
 * Modal d'édition d'un template custom : métadonnées, instructions, snapshot, timeline.
 *
 * S'enregistre seul (story 20.27 lot B, principe « jamais de bouton Sauvegarder ») : les champs
 * de texte 800 ms après la dernière frappe et au blur, la configuration, les règles et
 * « Restaurer » au changement. « Fermer » (et ÉCHAP) enregistre ce qui reste. Un nom vide est
 * dit en place, sans envoi.
 *
 * Le brouillon et ses envois sont dans `useTemplateEditor`.
 */
import type { CSSProperties } from 'react'
import { redesignAccent, redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import type { Template } from '../../types/template'
import { useSaveStateAnnouncement } from '../../hooks/useSaveStateAnnouncement'
import { settingsSaveLabel } from '../../utils/settingsModel'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { TemplateContextPreview } from './TemplateContextPreview'
import { TemplateHistoryBlock } from './TemplateHistoryBlock'
import { TemplateRulesBlock } from './TemplateRulesBlock'
import { TemplateTextFields } from './TemplateTextFields'
import { TemplateWindow } from './TemplateWindow'
import { useTemplateWindowStyles } from './templateWindowStyles'
import { useTemplateEditor } from './useTemplateEditor'

export interface TemplateEditorModalProps {
  isOpen: boolean
  template: Template | null
  onClose: () => void
  /** Appelé après chaque PUT 200 (ex. reset des filtres). */
  onSaved?: () => void
}

const saveStateStyle: CSSProperties = {
  flex: 1,
  display: 'flex',
  alignItems: 'center',
  gap: 7,
  fontFamily: redesignFont.mono,
  fontSize: '10.5px',
  letterSpacing: '0.05em',
  color: redesignText.muted,
}

export function TemplateEditorModal({ isOpen, template, onClose, onSaved }: TemplateEditorModalProps) {
  const { buttonStyle } = useTemplateWindowStyles()
  const editor = useTemplateEditor({ isOpen, template, onClose, onSaved })
  const { draft, saveState, close } = editor
  useSaveStateAnnouncement(saveState)

  if (!isOpen || !template || !draft) {
    return null
  }

  return (
    <ModalFocusTrap onClose={close}>
      <TemplateWindow
        testId="template-editor-modal"
        title="Éditer le template"
        maxWidth={560}
        onClose={close}
        footer={
          <>
            <span data-testid="template-editor-save-state" style={saveStateStyle}>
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
            <button type="button" data-testid="template-editor-close-btn" onClick={close} style={buttonStyle}>
              Fermer
            </button>
          </>
        }
      >
        <TemplateTextFields draft={draft} editor={editor} />
        <TemplateContextPreview configuration={draft.configuration} />
        <TemplateRulesBlock rules={draft.configuration.contextDroppingRules} editor={editor} />
        <TemplateHistoryBlock editor={editor} />
      </TemplateWindow>
    </ModalFocusTrap>
  )
}
