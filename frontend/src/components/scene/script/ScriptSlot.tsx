/**
 * Emplacement pointillé au bout du chemin (boards `Main`, `Etats` 01) : la suite à écrire,
 * son locuteur attendu et le geste qui crée la réplique vide reliée. Sans droit d'écriture,
 * il le dit au lieu de proposer le geste. « Générer » et la consigne arrivent avec 20.11.
 * Atteint par TAB (lot B, board `Gestes` 07) : bandeau « TAB → SUITE VIDE SUIVANTE ··· k / N »
 * et halo.
 */
import type { Ref } from 'react'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignNodeBorder,
  redesignText,
} from '../../../theme/redesignTokens'
import { ScriptLinkLine, ScriptSpeakerHeader } from './ScriptBlock'
import { monoText, writeLabel } from './scriptModel'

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

function TabBanner({ rank, total }: ScriptSlotHighlight) {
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
  label,
  linkText,
  sideLabel,
  speaker,
  speakerColor,
  readOnly,
  onWrite,
  highlight = null,
  sectionRef,
}: {
  /** Nom accessible de la section. */
  label: string
  /** Ligne du haut : « SUITE DE LA RÉPONSE 01 · RÉUSSITE — À ÉCRIRE ». */
  linkText: string
  /** Rappel à droite de la ligne « Connexion requise » : « SUITE DE LA RÉPONSE 01 ». */
  sideLabel: string
  speaker: string
  speakerColor: string
  readOnly: boolean
  onWrite: () => void
  /** Suite atteinte par TAB : rang parmi les suites atteignables. */
  highlight?: ScriptSlotHighlight | null
  sectionRef?: Ref<HTMLElement>
}) {
  return (
    <section
      ref={sectionRef}
      tabIndex={-1}
      aria-label={highlight ? `${label} · ${highlight.rank} sur ${highlight.total}` : label}
      data-testid="script-slot"
      data-tab-target={highlight ? true : undefined}
      onKeyDown={(event) => {
        // Atteint par TAB, l'emplacement a le focus sans être un contrôle : ↵ écrit.
        if (event.key !== 'Enter' || event.target !== event.currentTarget || readOnly) return
        event.preventDefault()
        onWrite()
      }}
      style={{
        outline: 'none',
        boxShadow: highlight ? `0 0 0 3px ${redesignAccent.ring}` : 'none',
        border: `1px dashed ${redesignNodeBorder.strong}`,
        borderRadius: 8,
        padding: '14px 18px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: 11,
      }}
    >
      {highlight && <TabBanner {...highlight} />}
      <ScriptLinkLine text={linkText} />
      <ScriptSpeakerHeader
        speaker={speaker}
        color={speakerColor}
        status={{ label: 'À ÉCRIRE', color: redesignText.label }}
      />
      {readOnly ? (
        <div
          style={{
            height: 38,
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '0 14px',
            border: `1px solid ${redesignHairline.strong}`,
            borderRadius: 8,
          }}
        >
          <LockIcon color={redesignText.muted} />
          <span style={{ fontSize: '13px', color: redesignText.secondary }}>Connexion requise pour écrire la suite.</span>
          <span style={{ flex: 1 }} />
          <span style={{ ...monoText(), color: redesignText.label, whiteSpace: 'nowrap' }}>{sideLabel}</span>
        </div>
      ) : (
        <button
          type="button"
          onClick={onWrite}
          style={{
            alignSelf: 'stretch',
            textAlign: 'left',
            border: 'none',
            background: 'transparent',
            padding: 0,
            margin: 0,
            fontFamily: redesignFont.serif,
            fontSize: '19px',
            lineHeight: 1.6,
            color: redesignText.muted,
            cursor: 'text',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-block',
              width: 1.5,
              height: 19,
              marginRight: 3,
              verticalAlign: -3,
              background: redesignAccent.base,
            }}
          />
          {writeLabel(speaker)}
        </button>
      )}
    </section>
  )
}
