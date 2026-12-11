/**
 * Rail « ÉTAT DE LA PARTIE » (board `Jouer`), 260 px, replié en 40 px par son bouton ou par D :
 * flags (cocher en impose un à la position courante), scores des tests de la réplique courante
 * (éditables, partagés avec l'aperçu de scénario), trace des choix et aide des touches.
 */
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { useEffect, useState } from 'react'
import { monoText } from '../script/scriptModel'

export interface PlayRailFlag {
  id: string
  on: boolean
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
 * Score éditable : le brouillon reste tel que tapé (vide, « - ») ; seule une valeur finie part dans
 * l'état de la partie, et une saisie invalide reprend la valeur courante en quittant le champ.
 */
function ScoreInput({ score, onScore }: { score: PlayRailScore; onScore: (score: PlayRailScore, value: number) => void }) {
  const [draft, setDraft] = useState(String(score.value))
  useEffect(() => setDraft(String(score.value)), [score.value])
  const parse = (text: string) => (text.trim() === '' ? NaN : Number(text))
  return (
    <input
      type="number"
      aria-label={`${score.kind === 'attribute' ? 'Attribut' : 'Compétence'} ${score.name}`}
      value={draft}
      onChange={(event) => {
        const text = event.target.value
        setDraft(text)
        const value = parse(text)
        if (Number.isFinite(value)) onScore(score, value)
      }}
      onBlur={() => {
        if (!Number.isFinite(parse(draft))) setDraft(String(score.value))
      }}
      style={{ ...numberInputStyle, width: 34 }}
    />
  )
}

export function PlayRail({
  open,
  onToggle,
  flags,
  onFlag,
  scores,
  onScore,
  trace,
}: {
  open: boolean
  onToggle: () => void
  flags: PlayRailFlag[]
  onFlag: (flagId: string, value: boolean) => void
  scores: PlayRailScore[]
  onScore: (score: PlayRailScore, value: number) => void
  trace: PlayRailTraceEntry[]
}) {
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
                  <span style={{ ...monoText(10, '0.06em'), color: redesignText.muted, whiteSpace: 'nowrap' }}>
                    {flag.on ? 'POSÉ' : 'NON POSÉ'}
                  </span>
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
                    <ScoreInput score={score} onScore={onScore} />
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
