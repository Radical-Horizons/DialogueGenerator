import type { ContextDroppingRules } from '../../types/graph'
import { ContextDroppingRulesEditor } from '../graph/ContextDroppingRulesEditor'
import { templateNote, useTemplateWindowStyles } from './templateWindowStyles'

/** Règles des fiches non utilisées portées par le template. */
export function TemplateOwnRules({
  testId,
  rules,
  onChange,
}: {
  testId: string
  rules: ContextDroppingRules
  onChange: (rules: ContextDroppingRules) => void
}) {
  const { labelStyle, blockStyle } = useTemplateWindowStyles()
  return (
    <div data-testid={testId} style={blockStyle}>
      <span style={labelStyle}>Règles des fiches non utilisées</span>
      <p style={{ ...templateNote, marginBottom: 14 }}>Propres à ce template, sans effet sur les règles générales.</p>
      <ContextDroppingRulesEditor persist={false} value={rules} onChange={onChange} />
    </div>
  )
}
