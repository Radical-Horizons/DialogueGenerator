/**
 * Rail « ÉTAT DE LA PARTIE » (board `Jouer`), 260 px, replié en 40 px par son bouton ou par D :
 * flags (cocher en impose un à la position courante ; « POSÉ · TITRE » quand une réplique l'a
 * posé), respect et influence du PJ possédé envers l'Éthérée, traits du PJ, scores des tests de
 * la réplique courante (éditables), trace des choix et aide.
 *
 * Lot C : les sections de simulation (`PlaySimulation`) s'insèrent sous les scores ; l'aide gagne
 * J et G, cliquables.
 */
import {
  redesignAccent,
  redesignControl,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import { useId, type ReactNode } from 'react'
import { useSceneTargetHeight } from '../../../hooks/useSceneBinderLayout'
import { monoText } from '../script/scriptModel'
import { sectionLabel, sectionStyle } from './playModel'
import { CenteredBar, RailNumberInput } from './playRailParts'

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
  /** « URESAÏR — ENVERS L'ÉTHÉRÉE ». */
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

/** « RETOUR ARRIÈRE » tient dans la première colonne : les actions s'alignent d'une ligne à l'autre. */
const helpRowStyle = {
  display: 'grid',
  gridTemplateColumns: '92px minmax(0, 1fr)',
  columnGap: 9,
  alignItems: 'center',
  fontSize: '12px',
  lineHeight: '16px',
  color: redesignText.secondary,
}

const helpButtonStyle = {
  ...helpRowStyle,
  padding: 0,
  border: 'none',
  background: 'transparent',
  fontFamily: 'inherit',
  textAlign: 'left' as const,
  cursor: 'pointer',
}

const HELP_KEYS = [
  ['1–9', 'Choisir'],
  ['ENTRÉE', 'Continuer'],
  ['RETOUR ARRIÈRE', 'Revenir'],
  ['R', 'Rejouer'],
  ['D', 'Replier ce panneau'],
] as const

const helpKey = { ...monoText(10, '0.05em'), color: redesignText.strong }

/** Échelle des traits : celle des données (`traitRequirements[].minValue`, −100 à +100). */
export const TRAIT_MIN = -100
export const TRAIT_MAX = 100
/** Respect et influence : barre bornée à ±5 (board `Jouer`). */
const RELATION_BAR_LIMIT = 5

/** Touches de la partie, une par ligne ; J et G se cliquent aussi. */
function RailHelp({ minHeight, onJump, onOpenGraph }: { minHeight: number; onJump: () => void; onOpenGraph: () => void }) {
  return (
    <div data-testid="play-rail-help" style={{ ...sectionStyle, gap: 0, flex: 'none' }}>
      {HELP_KEYS.map(([key, action]) => (
        <span key={key} style={helpRowStyle}>
          <span style={helpKey}>{key}</span> <span>{action}</span>
        </span>
      ))}
      <button type="button" onClick={onJump} aria-keyshortcuts="J" style={{ ...helpButtonStyle, minHeight }}>
        <span aria-hidden="true" style={helpKey}>J</span>
        <span>Aller à une réplique</span>
      </button>
      <button type="button" onClick={onOpenGraph} aria-keyshortcuts="G" style={{ ...helpButtonStyle, minHeight }}>
        <span aria-hidden="true" style={helpKey}>G</span>
        <span>Ouvrir dans le graphe</span>
      </button>
    </div>
  )
}

/** Respect et influence du PJ, ou pourquoi ils ne sont pas suivis. */
function RelationSection({
  relation,
  untracked,
  onRelation,
}: {
  relation: PlayRailRelation | null
  untracked: boolean
  onRelation: (field: PlayRailRelationRow['field'], value: number) => void
}) {
  const relationLabelId = useId()
  if (untracked) {
    return (
      <div data-testid="play-relation-untracked" style={sectionStyle}>
        <span style={sectionLabel}>RESPECT ET INFLUENCE</span>
        <span style={{ fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
          Aucun PJ possédé dans cette scène : respect et influence non suivis.
        </span>
      </div>
    )
  }
  return (
    relation && (
      <div data-testid="play-relation" role="group" aria-labelledby={relationLabelId} style={sectionStyle}>
        <span id={relationLabelId} style={sectionLabel}>
          {relation.label}
        </span>
        {relation.rows.map((row) => (
          <div
            key={row.field}
            style={{ display: 'grid', gridTemplateColumns: '74px minmax(0, 1fr) auto', alignItems: 'center', columnGap: 9 }}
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
    )
  )
}

export function PlayRail({
  open,
  onToggle,
  flags,
  onFlag,
  relation,
  relationUntracked,
  onRelation,
  playerName,
  traits,
  onTrait,
  scores,
  onScore,
  trace,
  simulation,
  onJump,
  onOpenGraph,
}: {
  open: boolean
  onToggle: () => void
  flags: PlayRailFlag[]
  onFlag: (flagId: string, value: boolean) => void
  /** `null` : aucun PJ possédé dans la scène. */
  relation: PlayRailRelation | null
  /** Aucun PJ possédé, mais la scène porte un delta : le dire. */
  relationUntracked: boolean
  onRelation: (field: PlayRailRelationRow['field'], value: number) => void
  /** Nom du PJ en capitales (titre de la section des traits). */
  playerName: string
  traits: PlayRailTrait[]
  onTrait: (trait: string, value: number) => void
  scores: PlayRailScore[]
  onScore: (score: PlayRailScore, value: number) => void
  trace: PlayRailTraceEntry[]
  /** Sections de simulation (lot C), sous les scores. */
  simulation?: ReactNode
  /** J : aller à une réplique. */
  onJump: () => void
  /** G : la réplique courante dans le graphe. */
  onOpenGraph: () => void
}) {
  const target = useSceneTargetHeight(24)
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
                width: target,
                height: target,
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
                  <label style={{ display: 'flex', alignItems: 'center', gap: 9, minHeight: target, minWidth: 0, cursor: 'pointer' }}>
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

          <RelationSection relation={relation} untracked={relationUntracked} onRelation={onRelation} />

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
                    style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 60px auto', alignItems: 'center', columnGap: 9 }}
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

          {simulation}

          <div style={{ ...sectionStyle, flex: 'none' }}>
            <span style={sectionLabel}>RÉPONSES CHOISIES</span>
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

          <RailHelp minHeight={target} onJump={onJump} onOpenGraph={onOpenGraph} />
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
