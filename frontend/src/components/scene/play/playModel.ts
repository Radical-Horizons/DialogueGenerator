/**
 * Vue Jouer (story 20.24, lot A ; board `Jouer`) : libellés, couleurs et styles partagés.
 */
import type { CSSProperties } from 'react'
import type { Node } from 'reactflow'
import {
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSpeaker,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { PlayResolution, ReplayedStep } from '../../../utils/playthroughReplay'
import { SCRIPT_OUTCOME_LABELS, type ScriptChoice } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'

/** Couleur de chaque issue, de É. CRIT à R. CRIT. */
export const OUTCOME_COLORS = [
  redesignState.error,
  redesignState.error,
  redesignState.ok,
  redesignState.criticalSuccess,
] as const

/** « GT » pour Grish T'vok, « U » pour Uresaïr. */
export function speakerInitials(name: string): string {
  // « L’Éthérée » → « É » : l'article élidé (L’, D’…) ne compte pas.
  const words = name
    .trim()
    .split(/[\s-]+/)
    .map((word) => word.replace(/^[ld][’']/i, ''))
    .flatMap((word) => word.split(/[’']/))
    .filter(Boolean)
  // Un sigle court (« PJ ») se garde entier.
  if (words.length === 1 && words[0].length <= 3) return words[0].toLocaleUpperCase('fr-FR')
  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toLocaleUpperCase('fr-FR')
}

/** « TEST ARTISANAT · DD 12 » ; un test incomplet reste brut. */
export function resolutionTestLabel(resolution: PlayResolution): string {
  const detail = resolution.detail
  if (!detail) return `TEST ${resolution.test.toLocaleUpperCase('fr-FR')}`
  return `TEST ${detail.skill.toLocaleUpperCase('fr-FR')} · DD ${detail.dc}`
}

/** « SCORE 14 (RAISON 8 + ARTISANAT 6) » ; `null` sans calcul possible. */
export function resolutionScoreLabel(resolution: PlayResolution): string | null {
  const detail = resolution.detail
  if (!detail) return null
  const upper = (value: string) => value.toLocaleUpperCase('fr-FR')
  return `SCORE ${detail.score} (${upper(detail.attribute)} ${detail.a} + ${upper(detail.skill)} ${detail.b})`
}

/** Sous-ligne de la trace : « RÉPONSE 1 · ARTISANAT 14/12 · RÉUSSITE → É. CRIT FORCÉ ». */
export function traceSub(step: ReplayedStep): string {
  if (step.kind === 'continue') return 'CONTINUER'
  let sub = `RÉPONSE ${(step.choiceIndex ?? 0) + 1}`
  const resolution = step.resolution
  if (!resolution) return sub
  const detail = resolution.detail
  if (detail) sub += ` · ${detail.skill.toLocaleUpperCase('fr-FR')} ${detail.score}/${detail.dc}`
  sub += ` · ${SCRIPT_OUTCOME_LABELS[resolution.calculated]}`
  if (resolution.forced) sub += ` → ${SCRIPT_OUTCOME_LABELS[resolution.outcome]} FORCÉ`
  return sub
}

/** Bouton secondaire de la barre de vue et des blocs de fin (28–30 px, cadre `control.border`). */
export function toolButtonStyle(height = 28): CSSProperties {
  return {
    height,
    flex: 'none',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    padding: '0 9px',
    borderRadius: 6,
    border: `1px solid ${redesignControl.border}`,
    background: 'transparent',
    color: redesignText.body,
    fontFamily: 'inherit',
    fontSize: '12.5px',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
  }
}

export const keyHintStyle: CSSProperties = { ...monoText(10, '0.05em'), color: redesignText.label }

export const avatarStyle = (size: number, background: string): CSSProperties => ({
  width: size,
  height: size,
  flex: 'none',
  borderRadius: 99,
  background,
  color: redesignSpeaker.on,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  ...monoText(size > 30 ? 11.5 : 10, '0.04em'),
})

/** Section du rail « ÉTAT DE LA PARTIE » : filet haut, libellé mono, nombre éditable. */
export const sectionStyle = {
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 5,
  paddingTop: 9,
  borderTop: `1px solid ${redesignHairline.standard}`,
}

export const sectionLabel = { ...monoText(10, '0.1em'), color: redesignText.label }

export const numberInputStyle = {
  width: 40,
  height: 22,
  flex: 'none',
  boxSizing: 'border-box' as const,
  padding: '0 3px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.inputBorder}`,
  background: redesignSurface.panel,
  color: redesignText.strong,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  textAlign: 'right' as const,
}

/** Phrase de fin, dans le ton de la narration : scène vide, suite à écrire, fin de la scène. */
export const endTextStyle: CSSProperties = {
  margin: 0,
  fontFamily: redesignFont.serif,
  fontSize: '19.5px',
  lineHeight: 1.5,
  color: redesignText.muted,
}

export const upper = (value: string) => value.toLocaleUpperCase('fr-FR')

/** Réponses d'un nœud du graphe, liste vide s'il n'en porte pas. */
export function choicesOfNode(node: Node): ScriptChoice[] {
  const raw = (node.data as { choices?: unknown } | undefined)?.choices
  return Array.isArray(raw) ? (raw as ScriptChoice[]) : []
}
