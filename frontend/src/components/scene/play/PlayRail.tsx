/**
 * Rail « ÉTAT DE LA PARTIE » (board `Jouer`), 260 px, replié en 40 px par son bouton ou par D :
 * flags (cocher en impose un à la position courante ; « POSÉ · TITRE » quand une réplique l'a
 * posé), respect et influence du locuteur courant envers le PJ, traits du PJ, scores des tests de
 * la réplique courante (éditables, partagés avec l'aperçu de scénario), trace des choix et aide.
 */
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { useId, useState } from 'react'
import { monoText } from '../script/scriptModel'

export interface PlayRailFlag {
  id: string
  on: boolean
  /** « POSÉ · OUVERTURE », « POSÉ », « NON POSÉ ». */
  state: string
}

export interface PlayRailRelationRow {
  field: 'respect' | 'influence'
  name: string
  value: number
}

export interface PlayRailRelation {
  /** « GRISH T'VOK — ENVERS URESAÏR ». */
  label: string
  rows: PlayRailRelationRow[]
}

export interface PlayRailTrait {
  name: string
  value: number
  /** Réponses non vides de la réplique courante que ce trait verrouille. */
  blocked: number
}

export interface PlayRailScore {
  kind: 'attribute' | 'skill'
  name: string
  value: number
}

export interface PlayRailTraceEntry {
  key: string
  n: string
  name: string
  sub: string
  current: boolean
  forced: boolean
}

const sectionStyle = {
  display: 'flex',
  flexDirection: 'column' as const,
  gap: 5,
  paddingTop: 9,
  borderTop: `1px solid ${redesignHairline.standard}`,
}

const sectionLabel = { ...monoText(10, '0.1em'), color: redesignText.label }

const numberInputStyle = {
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

/**
 * Nombre éditable du rail : le brouillon reste tel que tapé (vide, « - ») ; seule une valeur finie
 * part dans l'état de la partie (ramenée dans `[min, max]`), et une saisie invalide reprend la
 * valeur courante en quittant le champ. Hors saisie, le champ montre la valeur du rendu même :
 * recopiée par un effet, elle avait une image de retard après un choix.
 */
function RailNumberInput({
  label,
  value,
  onValue,
  width = 40,
  min,
  max,
}: {
  label: string
  value: number
  onValue: (value: number) => void
  width?: number
  min?: number
  max?: number
}) {
  const [draft, setDraft] = useState<string | null>(null)
  const parse = (text: string) => (text.trim() === '' ? NaN : Number(text))
  const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n))
  return (
    <input
      type="number"
      className="dg-rail-number"
      aria-label={label}
      min={min}
      max={max}
      value={draft ?? String(value)}
      onChange={(event) => {
        const text = event.target.value
        setDraft(text)
        const parsed = parse(text)
        if (Number.isFinite(parsed)) onValue(clamp(parsed))
      }}
      onBlur={() => setDraft(null)}
      style={{ ...numberInputStyle, width }}
    />
  )
}

/**
 * Barre centrée sur 0 (board `Jouer`) : graduation au milieu, remplissage vers la droite pour une
 * valeur positive, vers la gauche pour une négative, borné à `limit`.
 */
function CenteredBar({ value, limit, color }: { value: number; limit: number; color: string }) {
  const span = (Math.min(limit, Math.abs(value)) / limit) * 50
  return (
    <span aria-hidden="true" style={{ position: 'relative', height: 4, borderRadius: 99, background: redesignHairline.strong }}>
      <span style={{ position: 'absolute', left: '50%', top: -3, width: 1, height: 10, background: redesignHairline.keycap }} />
      <span
        style={{
          position: 'absolute',
          top: 0,
          height: 4,
          borderRadius: 99,
          left: `${value >= 0 ? 50 : 50 - span}%`,
          width: `${span}%`,
          background: color,
        }}
      />
    </span>
  )
}

/** Échelle des traits : celle des données (`traitRequirements[].minValue`, −100 à +100). */
export const TRAIT_MIN = -100
export const TRAIT_MAX = 100
/** Respect et influence : barre bornée à ±5 (board `Jouer`). */
const RELATION_BAR_LIMIT = 5

export function PlayRail({
  open,
  onToggle,
  flags,
  onFlag,
  relation,
  onRelation,
  playerName,
  traits,
  onTrait,
  scores,
  onScore,
  trace,
}: {
  open: boolean
  onToggle: () => void
  flags: PlayRailFlag[]
  onFlag: (flagId: string, value: boolean) => void
  /** `null` : réplique courante sans locuteur, section absente. */
  relation: PlayRailRelation | null
  onRelation: (field: PlayRailRelationRow['field'], value: number) => void
  /** Nom du PJ en capitales (titre de la section des traits). */
  playerName: string
  traits: PlayRailTrait[]
  onTrait: (trait: string, value: number) => void
  scores: PlayRailScore[]
  onScore: (score: PlayRailScore, value: number) => void
  trace: PlayRailTraceEntry[]
}) {
  const relationLabelId = useId()
  return (
    <aside
      aria-label="État de la partie"
      data-testid="play-rail"
      style={{
        width: open ? 260 : 40,
        flex: 'none',
        boxSizing: 'border-box',
        borderLeft: `1px solid ${redesignHairline.standard}`,
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      {open ? (
        <div
          style={{
            width: 260,
            height: '100%',
            boxSizing: 'border-box',
            padding: '14px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            overflowY: 'auto',
            scrollbarWidth: 'thin',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ ...monoText(10, '0.12em'), color: redesignText.label }}>ÉTAT DE LA PARTIE</span>
            <button
              type="button"
              onClick={onToggle}
              aria-label="Replier l'état de la partie"
              aria-expanded="true"
              aria-keyshortcuts="D"
              style={{
                width: 24,
                height: 24,
                borderRadius: 6,
                border: `1px solid ${redesignControl.border}`,
                background: 'transparent',
                color: redesignText.secondary,
                fontSize: '13px',
                lineHeight: 1,
                cursor: 'pointer',
              }}
            >
              ›
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={sectionLabel}>FLAGS</span>
            {flags.length === 0 ? (
              <span style={{ fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
                Aucun flag dans cette scène.
              </span>
            ) : (
              flags.map((flag) => (
                <div key={flag.id} style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 9, minHeight: 24, minWidth: 0, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={flag.on}
                      onChange={() => onFlag(flag.id, !flag.on)}
                      style={{ width: 13, height: 13, margin: 0, flex: 'none', accentColor: redesignAccent.base }}
                    />
                    <span
                      style={{
                        ...monoText(11.5, '0'),
                        color: redesignText.strong,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {flag.id}
                    </span>
                  </label>
                  <span style={{ flex: 1 }} />
                  <span
                    data-testid="play-flag-state"
                    style={{
                      ...monoText(10, '0.06em'),
                      minWidth: 0,
                      color: redesignText.muted,
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {flag.state}
                  </span>
                </div>
              ))
            )}
          </div>

          {relation && (
            <div data-testid="play-relation" role="group" aria-labelledby={relationLabelId} style={sectionStyle}>
              <span id={relationLabelId} style={sectionLabel}>
                {relation.label}
              </span>
              {relation.rows.map((row) => (
                <div
                  key={row.field}
                  style={{ display: 'grid', gridTemplateColumns: '74px minmax(0, 1fr) 40px', alignItems: 'center', columnGap: 9 }}
                >
                  <span style={{ fontSize: '12.5px', color: redesignText.body }}>{row.name}</span>
                  <CenteredBar
                    value={row.value}
                    limit={RELATION_BAR_LIMIT}
                    color={row.value >= 0 ? redesignState.ok : redesignState.error}
                  />
                  <RailNumberInput label={row.name} value={row.value} onValue={(value) => onRelation(row.field, value)} />
                </div>
              ))}
            </div>
          )}

          <div data-testid="play-traits" style={sectionStyle}>
            <span style={sectionLabel}>{`${playerName} — TRAITS DU PJ`}</span>
            {traits.length === 0 ? (
              <span style={{ fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
                Aucune réponse de cette scène n'exige de trait.
              </span>
            ) : (
              traits.map((trait) => (
                <div key={trait.name} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <div
                    style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 60px 40px', alignItems: 'center', columnGap: 9 }}
                  >
                    <span
                      style={{
                        fontSize: '12.5px',
                        color: redesignText.body,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {trait.name}
                    </span>
                    <CenteredBar
                      value={trait.value}
                      limit={TRAIT_MAX}
                      color={trait.blocked > 0 ? redesignState.pending : redesignText.secondary}
                    />
                    <RailNumberInput
                      label={`Trait ${trait.name}`}
                      value={trait.value}
                      min={TRAIT_MIN}
                      max={TRAIT_MAX}
                      onValue={(value) => onTrait(trait.name, value)}
                    />
                  </div>
                  {trait.blocked > 0 && (
                    <span
                      data-testid="play-trait-note"
                      style={{ ...monoText(10, '0.05em'), color: redesignState.pending }}
                    >
                      {`VERROUILLE ${trait.blocked} ${trait.blocked > 1 ? 'RÉPONSES' : 'RÉPONSE'} ICI`}
                    </span>
                  )}
                </div>
              ))
            )}
          </div>

          {scores.length > 0 && (
            <div style={sectionStyle}>
              <span style={sectionLabel}>SCORES DES TESTS D'ICI</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '5px 9px' }}>
                {scores.map((score) => (
                  <label
                    key={`${score.kind}:${score.name}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 3,
                      minWidth: 0,
                      fontSize: '11px',
                      color: redesignText.body,
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{score.name}</span>
                    <RailNumberInput
                      label={`${score.kind === 'attribute' ? 'Attribut' : 'Compétence'} ${score.name}`}
                      value={score.value}
                      width={34}
                      onValue={(value) => onScore(score, value)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          <div style={{ ...sectionStyle, flex: 'none' }}>
            <span style={sectionLabel}>TRACE DES CHOIX</span>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column' }}>
              {trace.map((entry) => (
                <li
                  key={entry.key}
                  data-testid="play-trace-entry"
                  style={{ display: 'grid', gridTemplateColumns: '20px minmax(0, 1fr)', columnGap: 9, paddingBottom: 9 }}
                >
                  <span style={{ ...monoText(10, '0'), lineHeight: '18px', color: redesignText.label }}>{entry.n}</span>
                  <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: '12.5px',
                        lineHeight: '18px',
                        color: entry.current ? redesignText.strong : redesignText.body,
                      }}
                    >
                      {entry.name}
                    </span>
                    <span
                      style={{
                        ...monoText(10, '0.04em'),
                        lineHeight: 1.5,
                        color: entry.current || entry.forced ? redesignAccent.text : redesignText.muted,
                      }}
                    >
                      {entry.sub}
                    </span>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          <div style={sectionStyle}>
            <span style={{ ...monoText(10, '0.05em'), lineHeight: 1.6, color: redesignText.label }}>
              1–9 · CHOISIR · ENTRÉE · CONTINUER
              <br />
              RETOUR ARRIÈRE · REVENIR · R · REJOUER
              <br />D · REPLIER CE PANNEAU
            </span>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          aria-label="Déplier l'état de la partie"
          aria-expanded="false"
          aria-keyshortcuts="D"
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
            padding: '20px 0',
            border: 'none',
            background: 'transparent',
            color: redesignText.secondary,
            cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: '13px', lineHeight: 1 }}>‹</span>
          <span style={{ ...monoText(10, '0.12em'), writingMode: 'vertical-rl', color: redesignText.label }}>
            ÉTAT DE LA PARTIE
          </span>
        </button>
      )}
    </aside>
  )
}
