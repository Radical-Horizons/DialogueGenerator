import type { ContextDroppingRules } from '../../types/graph'
import { TemplateOwnRules } from './TemplateOwnRules'
import { templateNote, useTemplateWindowStyles } from './templateWindowStyles'
import type { TemplateEditor } from './useTemplateEditor'

/** Règles anti-context-dropping : héritées des règles globales, ou copiées dans le template. */
export function TemplateRulesBlock({
  rules,
  editor: { rulesLoading, changeRules, customizeRules },
}: {
  rules: ContextDroppingRules | null | undefined
  editor: TemplateEditor
}) {
  const { labelStyle, blockStyle, buttonStyle } = useTemplateWindowStyles()
  if (rules) {
    return <TemplateOwnRules testId="template-edit-context-dropping-rules" rules={rules} onChange={changeRules} />
  }
  return (
    <div data-testid="template-editor-rules-inherit" style={blockStyle}>
      <span style={labelStyle}>Règles des fiches non utilisées</span>
      <p style={{ ...templateNote, marginBottom: 9 }}>
        Ce template suit les règles générales. Personnaliser lui en donne une copie.
      </p>
      <button
        type="button"
        data-testid="template-editor-customize-rules-btn"
        onClick={() => {
          void customizeRules()
        }}
        disabled={rulesLoading}
        style={{ ...buttonStyle, cursor: rulesLoading ? 'progress' : 'pointer' }}
      >
        Personnaliser
      </button>
    </div>
  )
}
