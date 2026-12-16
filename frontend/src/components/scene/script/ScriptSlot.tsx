/**
 * Emplacement pointillé au bout du chemin (boards `Main`, `Etats` 01) : la suite à écrire,
 * son locuteur attendu et le geste qui crée la réplique vide reliée. Sans droit d'écriture,
 * il le dit au lieu de proposer le geste. Consigne, « Générer la suite » et génération diffusée :
 * `WriteSlot` (story 20.11 lot B), le même corps que l'emplacement du Graphe.
 * Atteint par TAB (lot B, board `Gestes` 07) : bandeau « TAB → SUITE VIDE SUIVANTE ··· k / N »
 * et halo.
 */
import type { Ref } from 'react'
import { redesignNodeBorder, redesignText } from '../../../theme/redesignTokens'
import type { WriteSlotTarget } from '../../../store/writeSlotStore'
import { WriteSlot } from '../slot/WriteSlot'
import { monoText } from './scriptModel'

export function LockIcon({ color }: { color: string }) {
  return (
    <svg aria-hidden="true" width="10" height="12" viewBox="0 0 10 12" fill="none" stroke={color} strokeWidth="1.2">
      <rect x="1" y="5.5" width="8" height="5.5" rx="1" />
      <path d="M3 5.5V3.6a2 2 0 0 1 4 0v1.9" />
    </svg>
  )
}

export interface ScriptSlotHighlight {
  rank: number
  total: number
}

export function TabBanner({ rank, total }: ScriptSlotHighlight) {
  return (
    <div
      data-testid="script-tab-banner"
      aria-hidden="true"
      style={{ ...monoText(10, '0.05em'), display: 'flex', alignItems: 'center', gap: 9, color: redesignText.muted }}
    >
      <span
        style={{
          height: 20,
          boxSizing: 'border-box',
          display: 'inline-flex',
          alignItems: 'center',
          padding: '0 7px',
          borderRadius: 4,
          border: `1px solid ${redesignNodeBorder.strong}`,
          borderBottomWidth: 2,
          color: redesignText.strong,
        }}
      >
        TAB
      </span>
      <span style={{ color: redesignText.label }}>→</span>
      <span>SUITE VIDE SUIVANTE</span>
      <span style={{ flex: 1 }} />
      <span style={{ color: redesignText.body }}>{`${rank} / ${total}`}</span>
    </div>
  )
}

export function ScriptSlot({
  target,
  opening = false,
  onBeforeGenerate,
  label,
  linkText,
  sideLabel,
  speakerColor,
  readOnly,
  onWrite,
  highlight = null,
  sectionRef,
}: {
  /** Suite visée : réplique, réponse, issue et locuteur attendu. */
  target: WriteSlotTarget
  /** Première réplique d'une scène vide : génération par la page Générer (lot C). */
  opening?: boolean
  onBeforeGenerate?: () => void
  /** Nom accessible de la section. */
  label: string
  /** Ligne du haut : « SUITE DE LA RÉPONSE 01 · RÉUSSITE — À ÉCRIRE ». */
  linkText: string
  /** Rappel à droite de la ligne « Connexion requise » : « SUITE DE LA RÉPONSE 01 ». */
  sideLabel: string
  speakerColor: string
  readOnly: boolean
  onWrite: () => void
  /** Suite atteinte par TAB : rang parmi les suites atteignables. */
  highlight?: ScriptSlotHighlight | null
  sectionRef?: Ref<HTMLElement>
}) {
  return (
    <WriteSlot
      variant="script"
      target={target}
      opening={opening}
      onBeforeGenerate={onBeforeGenerate}
      label={label}
      linkText={linkText}
      sideLabel={sideLabel}
      speakerColor={speakerColor}
      readOnly={readOnly}
      onWrite={onWrite}
      highlight={highlight}
      sectionRef={sectionRef}
    />
  )
}
