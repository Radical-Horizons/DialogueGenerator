/**
 * Sections de simulation du rail de Jouer (story 20.24, lot C) : ce que réglait le tiroir de
 * l'ancien aperçu de scénario. Chaque section est absente quand elle n'a rien à montrer, pour
 * qu'une scène simple garde le rail du board `Jouer`. Tout est réglage de la partie : rien n'est
 * écrit dans le document.
 */
import { useId, type CSSProperties, type ReactNode } from 'react'
import { redesignControl, redesignText } from '../../../theme/redesignTokens'
import { SCRIPT_OUTCOME_LABELS, type ScriptOutcome } from '../../../utils/scriptPath'
import { monoText } from '../script/scriptModel'
import { numberInputStyle, sectionLabel, sectionStyle } from './playModel'
import { RailNumberInput } from './playRailParts'
import { drawerSelectStyle } from '../shell/contextDrawerStyles'

export interface PlaySimReputation {
  key: string
  axis: string
  faction: string
  value: number
}

export interface PlaySimFlag {
  id: string
  kind: 'compteur' | 'enum' | 'texte'
  value: number | string | boolean
  min?: number
  max?: number
  /** Énumération : valeurs du catalogue. */
  options?: string[]
}

export interface PlaySimVisibility {
  nodesAccessible: number
  nodesMasked: number
  choicesAccessible: number
  choicesMasked: number
}

export interface PlaySimUntested {
  key: string
  nodeId: string
  /** « LA PROPOSITION · RÉPONSE 02 ». */
  label: string
}

export interface PlaySimCoverage {
  seen: number
  total: number
  tested: number
  testable: number
  untested: PlaySimUntested[]
}

export interface PlaySimulationProps {
  /** `null` : la scène n'utilise pas l'effort. */
  effort: number | null
  onEffort: (value: number) => void
  reputation: PlaySimReputation[]
  onReputation: (key: string, value: number) => void
  otherFlags: PlaySimFlag[]
  onFlag: (flagId: string, value: number | string) => void
  /** La scène a-t-elle un test ? */
  hasTests: boolean
  forcedIssue: ScriptOutcome | null
  onForcedIssue: (outcome: ScriptOutcome | null) => void
  /** `null` : aucune condition dans la scène. */
  visibility: PlaySimVisibility | null
  limits: string[]
  /** `null` : aucun effet joué ni effacé. */
  history: { lines: string[]; cleared: boolean } | null
  onClearHistory: () => void
  coverage: PlaySimCoverage | null
  onUntested: (item: PlaySimUntested) => void
}

/** Réponses non testées montrées au plus ; au-delà, « + n AUTRES ». */
export const UNTESTED_SHOWN = 8

const bodyText: CSSProperties = { fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, 1fr) auto',
  alignItems: 'center',
  columnGap: 9,
  minHeight: 24,
}

const rowName: CSSProperties = {
  fontSize: '12.5px',
  color: redesignText.body,
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const linkButton: CSSProperties = {
  ...monoText(10, '0.04em'),
  minHeight: 24,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: redesignText.secondary,
  textAlign: 'left',
  cursor: 'pointer',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
}

const fieldStyle: CSSProperties = {
  ...numberInputStyle,
  height: 24,
  width: 'auto',
  textAlign: 'left',
}

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0)

function Section({ testId, label, children }: { testId: string; label: string; children: ReactNode }) {
  const id = useId()
  return (
    <div data-testid={testId} role="group" aria-labelledby={id} style={sectionStyle}>
      <span id={id} style={sectionLabel}>
        {label}
      </span>
      {children}
    </div>
  )
}

export function PlaySimulation(props: PlaySimulationProps) {
  const { coverage, history, visibility } = props
  const hiddenUntested = coverage ? Math.max(0, coverage.untested.length - UNTESTED_SHOWN) : 0
  return (
    <>
      {props.effort !== null && (
        <Section testId="play-sim-effort" label="EFFORT">
          <div style={rowStyle}>
            <span style={rowName}>Points d'effort</span>
            <RailNumberInput label="Points d'effort" value={props.effort} min={0} onValue={props.onEffort} />
          </div>
        </Section>
      )}

      {props.reputation.length > 0 && (
        <Section testId="play-sim-reputation" label="RÉPUTATION">
          {props.reputation.map((row) => (
            <div key={row.key} style={rowStyle}>
              <span style={rowName} title={row.key}>{`${row.axis} · ${row.faction}`}</span>
              <RailNumberInput
                label={`Réputation ${row.axis} ${row.faction}`}
                value={row.value}
                onValue={(value) => props.onReputation(row.key, value)}
              />
            </div>
          ))}
        </Section>
      )}

      {props.otherFlags.length > 0 && (
        <Section testId="play-sim-flags" label="AUTRES FLAGS">
          {props.otherFlags.map((flag) => (
            <div key={flag.id} style={rowStyle}>
              <span style={{ ...monoText(11.5, '0'), color: redesignText.strong, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {flag.id}
              </span>
              {flag.kind === 'compteur' ? (
                <RailNumberInput
                  label={`Compteur ${flag.id}`}
                  value={typeof flag.value === 'number' ? flag.value : Number(flag.value) || 0}
                  min={flag.min}
                  max={flag.max}
                  onValue={(value) => props.onFlag(flag.id, value)}
                />
              ) : flag.kind === 'enum' && flag.options && flag.options.length > 0 ? (
                <select
                  aria-label={`Valeur ${flag.id}`}
                  value={String(flag.value)}
                  onChange={(event) => {
                    props.onFlag(flag.id, event.target.value)
                    event.currentTarget.blur()
                  }}
                  style={{ ...drawerSelectStyle(24, true), border: `1px solid ${redesignControl.inputBorder}`, maxWidth: 120 }}
                >
                  {!flag.options.includes(String(flag.value)) && <option value={String(flag.value)}>{String(flag.value) || '—'}</option>}
                  {flag.options.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  aria-label={`Valeur ${flag.id}`}
                  value={String(flag.value)}
                  onChange={(event) => props.onFlag(flag.id, event.target.value)}
                  style={{ ...fieldStyle, width: 90 }}
                />
              )}
            </div>
          ))}
        </Section>
      )}

      {props.hasTests && (
        <Section testId="play-sim-tests" label="TESTS À VENIR">
          <div style={rowStyle}>
            <span style={rowName}>Issue</span>
            <select
              aria-label="Issue des tests à venir"
              data-testid="play-forced-issue"
              value={props.forcedIssue === null ? '' : String(props.forcedIssue)}
              onChange={(event) => {
                props.onForcedIssue(event.target.value === '' ? null : (Number(event.target.value) as ScriptOutcome))
                // Les touches de la partie (1–9, R, J…) ne partent pas d'un menu qui garde le focus.
                event.currentTarget.blur()
              }}
              style={{ ...drawerSelectStyle(24, true), border: `1px solid ${redesignControl.inputBorder}` }}
            >
              <option value="">AUTO (CALCUL)</option>
              {SCRIPT_OUTCOME_LABELS.map((label, rank) => (
                <option key={label} value={rank}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          {props.forcedIssue !== null && (
            <span style={{ ...monoText(10, '0.05em'), color: redesignText.muted }}>
              {`CHAQUE TEST JOUÉ PREND ${SCRIPT_OUTCOME_LABELS[props.forcedIssue]}`}
            </span>
          )}
        </Section>
      )}

      {(visibility || props.limits.length > 0) && (
        <Section testId="play-sim-visibility" label="VISIBILITÉ">
          {visibility && (
            <span style={{ ...monoText(10, '0.04em'), lineHeight: 1.6, color: redesignText.muted }}>
              {`RÉPLIQUES ${visibility.nodesAccessible} ACCESSIBLES · ${visibility.nodesMasked} MASQUÉES`}
              <br />
              {`RÉPONSES ${visibility.choicesAccessible} ACCESSIBLES · ${visibility.choicesMasked} MASQUÉES`}
            </span>
          )}
          {props.limits.map((limit) => (
            <span key={limit} role="note" style={bodyText}>
              {limit}
            </span>
          ))}
        </Section>
      )}

      {history && (
        <Section testId="play-sim-history" label="HISTORIQUE DES EFFETS">
          {history.lines.length === 0 ? (
            <span style={bodyText}>Aucun effet depuis l'effacement.</span>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 14, display: 'flex', flexDirection: 'column', gap: 3 }}>
              {history.lines.map((line, index) => (
                <li key={`${index}:${line}`} style={{ fontSize: '12px', lineHeight: 1.45, color: redesignText.body }}>
                  {line}
                </li>
              ))}
            </ul>
          )}
          {history.lines.length > 0 && (
            <button type="button" onClick={props.onClearHistory} style={linkButton}>
              Effacer
            </button>
          )}
        </Section>
      )}

      {coverage && (
        <Section testId="play-sim-coverage" label="COUVERTURE">
          <span data-testid="play-coverage" style={{ ...monoText(10, '0.04em'), lineHeight: 1.6, color: redesignText.muted }}>
            {`RÉPLIQUES VUES ${coverage.seen} / ${coverage.total}`}
            <br />
            {`RÉPONSES TESTÉES ${coverage.tested} / ${coverage.testable} · ${pct(coverage.tested, coverage.testable)} %`}
          </span>
          {coverage.untested.length > 0 && (
            <ul aria-label="Réponses non testées" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {coverage.untested.slice(0, UNTESTED_SHOWN).map((item) => (
                <li key={item.key}>
                  <button
                    type="button"
                    data-testid="play-untested"
                    onClick={() => props.onUntested(item)}
                    title={`Aller à ${item.label}`}
                    style={{ ...linkButton, width: '100%' }}
                  >
                    {`› ${item.label}`}
                  </button>
                </li>
              ))}
              {hiddenUntested > 0 && (
                <li style={{ ...monoText(10, '0.04em'), color: redesignText.label }}>{`+ ${hiddenUntested} AUTRES`}</li>
              )}
            </ul>
          )}
        </Section>
      )}
    </>
  )
}
