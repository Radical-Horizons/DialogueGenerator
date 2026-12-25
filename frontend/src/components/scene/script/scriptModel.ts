/** Vue Script (story 20.6, lot A) : couleur du locuteur, libellés et styles partagés. */
import type { CSSProperties } from 'react'
import { speakerKey } from '../../../utils/sceneDramatis'
import {
  choiceIsEmpty,
  choiceIsTested,
  type ScriptChoice,
} from '../../../utils/scriptPath'
import { isIntendedEnd, isOpenTarget } from '../../../utils/graphChoiceLabels'
import type { SceneRef } from '../../../utils/sceneSheet'
import { redesignFont, redesignSpeaker, redesignText } from '../../../theme/redesignTokens'

/** 1er PNJ de la fiche, 2e PNJ ; tout autre locuteur prend la couleur des étiquettes. */
export function speakerColor(speaker: string | undefined, npcs: readonly SceneRef[]): string {
  const key = speakerKey(speaker)
  if (key && npcs[0] && speakerKey(npcs[0].name) === key) return redesignSpeaker.first
  if (key && npcs[1] && speakerKey(npcs[1].name) === key) return redesignSpeaker.second
  return redesignText.label
}

/**
 * Scène à deux PNJ (board `Etats` 07, story 20.10) : le locuteur de la suite écrite d'une réponse
 * quand ce n'est pas celui du bloc ; `null` sinon (suite à écrire, test, fin voulue, même locuteur).
 */
export function choiceNextSpeaker(
  choice: ScriptChoice,
  blockSpeaker: string | undefined,
  speakerOf: (nodeId: string) => unknown,
): string | null {
  if (choiceIsEmpty(choice) || isIntendedEnd(choice) || choiceIsTested(choice)) return null
  if (isOpenTarget(choice.targetNode)) return null
  // Données brutes du document : `readNodes` ne vérifie que l'id.
  const raw = speakerOf(choice.targetNode as string)
  const next = typeof raw === 'string' ? raw.trim() : ''
  if (!next || speakerKey(next) === speakerKey(blockSpeaker)) return null
  return next
}

/** « → GRISH T’VOK » : remplace « SUITE ÉCRITE ». */
export function nextSpeakerLabel(name: string): string {
  return `→ ${name.toLocaleUpperCase('fr-FR')}`
}

/** « de Grish T’vok », « d’Uresaïr ». */
export function ofSpeaker(name: string): string {
  return /^[aàâæeéèêëiîïoôœuûüyh]/i.test(name) ? `d’${name}` : `de ${name}`
}

export function writeLabel(speaker: string): string {
  return speaker ? `Écrire la réplique ${ofSpeaker(speaker)}…` : 'Écrire la réplique…'
}

export const monoText = (size = 10, spacing = '0.06em'): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: `${size}px`,
  letterSpacing: spacing,
})

/** « + Réponse » du bloc : 30 px, aligné sur le texte des réponses (10 + 28 + 9 px). */
export const scriptAddChoiceButtonStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  height: 30,
  padding: '0 12px 0 47px',
  border: 'none',
  background: 'transparent',
  textAlign: 'left',
  fontFamily: 'inherit',
  fontSize: '13px',
  color: redesignText.secondary,
  cursor: 'pointer',
}
