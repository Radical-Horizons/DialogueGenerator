/**
 * Images des guides (story 11.2), une par thème. C'est cette table, pas le texte d'un guide, qui
 * dit ce qui peut s'afficher : un nom absent d'ici est rendu par son texte. Captures d'une scène
 * inventée, refaites par `e2e/scene-help.spec.ts` puis `scripts/help_images.py`.
 */
import type { EffectiveTheme } from '../../utils/appearance'
import emplacementNuit from './images/emplacement-nuit.webp'
import emplacementPapier from './images/emplacement-papier.webp'
import issuesTestNuit from './images/issues-test-nuit.webp'
import issuesTestPapier from './images/issues-test-papier.webp'
import jouerTestNuit from './images/jouer-test-nuit.webp'
import jouerTestPapier from './images/jouer-test-papier.webp'
import reponsesNuit from './images/reponses-nuit.webp'
import reponsesPapier from './images/reponses-papier.webp'

export interface HelpImage {
  width: number
  height: number
  src: Record<EffectiveTheme, string>
}

export const HELP_IMAGES: Readonly<Record<string, HelpImage>> = {
  emplacement: { width: 664, height: 263, src: { nuit: emplacementNuit, papier: emplacementPapier } },
  'issues-test': { width: 512, height: 329, src: { nuit: issuesTestNuit, papier: issuesTestPapier } },
  'jouer-test': { width: 880, height: 630, src: { nuit: jouerTestNuit, papier: jouerTestPapier } },
  reponses: { width: 728, height: 370, src: { nuit: reponsesNuit, papier: reponsesPapier } },
}

export function helpImage(name: string): HelpImage | null {
  return Object.prototype.hasOwnProperty.call(HELP_IMAGES, name) ? HELP_IMAGES[name]! : null
}
