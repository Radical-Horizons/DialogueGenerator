import { beforeEach, describe, expect, it } from 'vitest'
import type { ContextDroppingRules } from '../types/graph'
import { getAppliedTemplateLogFields, useTemplateSessionStore } from './templateSessionStore'

const rules: ContextDroppingRules = {
  rules_profile: 'light',
  tolerance: null,
  mandatory_info: ['fait'],
  dialogue_type_overrides: {},
  schema_version: '1.0',
}

describe('templateSessionStore', () => {
  beforeEach(() => useTemplateSessionStore.getState().clearTemplateSession())

  it('le template appliqué part au journal des appels, rien sans template', () => {
    expect(getAppliedTemplateLogFields()).toEqual({})
    useTemplateSessionStore.getState().setAppliedTemplate('confrontation', 'Confrontation')
    expect(getAppliedTemplateLogFields()).toEqual({
      template_id: 'confrontation',
      template_name: 'Confrontation',
    })
  })

  it('clearTemplateSession retire règles, avertissement et template', () => {
    const session = useTemplateSessionStore.getState()
    session.setContextDroppingRulesOverlay(rules)
    session.setContextDroppingWarning('2 cas')
    session.setAppliedTemplate('confrontation', 'Confrontation')
    expect(useTemplateSessionStore.getState().contextDroppingRulesOverlay).toEqual(rules)

    session.clearTemplateSession()
    expect(useTemplateSessionStore.getState()).toMatchObject({
      contextDroppingRulesOverlay: null,
      contextDroppingWarning: null,
      appliedTemplateId: null,
      appliedTemplateName: null,
    })
  })
})
