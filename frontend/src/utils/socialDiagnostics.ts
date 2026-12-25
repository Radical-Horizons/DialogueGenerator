export const INFLUENCE_RESPECT_SYSTEM_LABEL = 'Influence & Respect (PJ possédés)'

export interface SocialDiagnostic {
  code: 'social_system_confusion'
  message: string
}

export function formatSocialSystemConfusionMessage(axisId: string): string {
  return `${axisId} appartient au système ${INFLUENCE_RESPECT_SYSTEM_LABEL}, pas à la Réputation.`
}

export function diagnoseReputationAxisConfusion(axisId: string): SocialDiagnostic | null {
  if (axisId !== 'Influence' && axisId !== 'Respect') return null
  return {
    code: 'social_system_confusion',
    message: formatSocialSystemConfusionMessage(axisId),
  }
}
