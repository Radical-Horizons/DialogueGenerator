import { TOUCH_TARGET_MIN_PX } from '../../constants'
import { theme } from '../../theme'
import { redesignRadius } from '../../theme/redesignTokens'
import type { ContextDroppingRules } from '../../types/graph'
import { ContextDroppingRulesEditor } from '../graph/ContextDroppingRulesEditor'
import { useTemplateEditorChrome } from './templateEditorChrome'
import type { TemplateEditor } from './useTemplateEditor'

/** Règles anti-context-dropping : héritées des règles globales, ou copiées dans le template. */
export function TemplateRulesBlock({
  rules,
  editor: { readOnly, rulesLoading, changeRules, customizeRules },
}: {
  rules: ContextDroppingRules | null | undefined
  editor: TemplateEditor
}) {
  const { chrome, type, sectionStyle, cardStyle } = useTemplateEditorChrome()
  if (rules) {
    return (
      <div data-testid="template-edit-context-dropping-rules" style={sectionStyle}>
        <div
          style={{
            fontSize: `${type.smallFontRem}rem`,
            color: theme.text.secondary,
            marginBottom: '0.5rem',
          }}
        >
          Règles anti-context-dropping (copie locale, pas le fichier global)
        </div>
        {readOnly ? (
          <div style={{ fontSize: `${type.bodyFontRem}rem`, color: theme.text.primary }}>
            Profil : {rules.rules_profile}
          </div>
        ) : (
          <ContextDroppingRulesEditor
            persist={false}
            value={rules}
            onChange={changeRules}
          />
        )}
      </div>
    )
  }
  return (
    <div data-testid="template-editor-rules-inherit" style={cardStyle}>
      <div
        style={{
          fontSize: `${type.bodyFontRem}rem`,
          color: theme.text.secondary,
          marginBottom: `${chrome.controlGapRem}rem`,
        }}
      >
        Hérite des règles anti-drop globales (4.10).
        {!readOnly && ' Personnaliser enregistre une copie dans ce template.'}
      </div>
      {!readOnly && (
        <button
          type="button"
          data-testid="template-editor-customize-rules-btn"
          onClick={() => {
            void customizeRules()
          }}
          disabled={rulesLoading}
          style={{
            minHeight: TOUCH_TARGET_MIN_PX,
            padding: chrome.buttonPadding,
            backgroundColor: theme.button.default.background,
            border: `1px solid ${theme.border.secondary}`,
            borderRadius: `${redesignRadius.control}px`,
            color: theme.button.default.color,
            cursor: rulesLoading ? 'progress' : 'pointer',
            fontSize: `${chrome.buttonFontRem}rem`,
            width: '100%',
          }}
        >
          Personnaliser
        </button>
      )}
    </div>
  )
}
