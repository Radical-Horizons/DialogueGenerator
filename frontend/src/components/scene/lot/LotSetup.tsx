/** Réglage d'un lot : la portée et les filtres ; l'estimation et le lancement sont dans `LotEstimate`. */
import type { CSSProperties } from 'react'
import type { SceneLotScope } from '../../../api/sceneLots'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import {
  redesignAccent,
  redesignControl,
  redesignDim,
  redesignFont,
  redesignHairline,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { depthApplies, LOT_LABELS, scopeAvailable, scopeCounts, type LotAnchor } from '../../../utils/sceneLotModel'
import { groupThousands, pad2 } from '../../../utils/scriptPath'
import { FieldHelp } from '../../help/FieldHelp'
import { InactiveAction } from '../../shared/InactiveAction'
import { monoCaps } from '../shell/contextDrawerStyles'
import { LotEstimate } from './LotEstimate'

const SCOPES: SceneLotScope[] = ['choice', 'node', 'level', 'scene']

const optionRow: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '14px minmax(0, 1fr) auto',
  columnGap: 11,
  alignItems: 'start',
  padding: '7px 9px',
  borderRadius: 6,
  cursor: 'pointer',
}

const countStyle = (color: string): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: '11.5px',
  lineHeight: '18px',
  color,
  whiteSpace: 'nowrap',
})

function scopeSub(scope: SceneLotScope, anchor: LotAnchor | null, titleOf: (id: string) => string): string {
  if (scope === 'choice') {
    if (!anchor || anchor.choiceIndex === null) return LOT_LABELS.noChoiceAnchor
    return `${titleOf(anchor.parentNodeId).toUpperCase()} › RÉPONSE ${pad2(anchor.choiceIndex + 1)}`
  }
  if (scope === 'node') return anchor ? titleOf(anchor.parentNodeId).toUpperCase() : LOT_LABELS.noNodeAnchor
  if (scope === 'level') return LOT_LABELS.levelSub
  return LOT_LABELS.sceneSub
}

function delta(value: number): string {
  return value > 0 ? `−${groupThousands(value)}` : '—'
}

export function LotSetup({ titleOf }: { titleOf: (id: string) => string }) {
  return (
    <>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 20px' }}>
        <ScopeChoice titleOf={titleOf} />
        <SlotFilters />
      </div>
      <LotEstimate />
    </>
  )
}

function ScopeChoice({ titleOf }: { titleOf: (id: string) => string }) {
  const settings = useSceneLotStore((s) => s.settings)
  const anchor = useSceneLotStore((s) => s.anchor)
  const preview = useSceneLotStore((s) => s.preview)
  const marksVisible = useSceneLotStore((s) => s.marksVisible)
  const setSettings = useSceneLotStore((s) => s.setSettings)
  const setMarksVisible = useSceneLotStore((s) => s.setMarksVisible)
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{LOT_LABELS.scopeSection}</span>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', ...monoCaps(10, '0.06em') }}>
          <input
            type="checkbox"
            data-testid="lot-marks-toggle"
            checked={marksVisible}
            onChange={(event) => setMarksVisible(event.target.checked)}
            style={{ margin: 0, accentColor: redesignAccent.base }}
          />
          {LOT_LABELS.marksToggle}
        </label>
      </div>
      <div role="radiogroup" aria-label={LOT_LABELS.scopeAria} style={{ display: 'flex', flexDirection: 'column', margin: '0 -9px' }}>
        {SCOPES.map((scope) => {
          const on = settings.scope === scope
          const available = scopeAvailable(scope, anchor)
          const entry = scopeCounts(preview, scope)
          const color = on ? redesignText.strong : redesignText.body
          return (
            <label
              key={scope}
              data-testid={`lot-scope-${scope}`}
              style={{
                ...optionRow,
                background: on ? redesignHairline.rowHover : 'transparent',
                opacity: available ? 1 : 0.55,
                cursor: available ? 'pointer' : 'not-allowed',
              }}
            >
              <input
                type="radio"
                name="lot-scope"
                checked={on}
                disabled={!available}
                onChange={() => setSettings({ scope, depthOn: depthApplies(scope) ? settings.depthOn : false })}
                style={{ margin: '3px 0 0', accentColor: redesignAccent.base }}
              />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: '13.5px', lineHeight: 1.35, color }}>{LOT_LABELS.scopes[scope]}</span>
                <span style={{ ...monoCaps(10, '0.05em'), overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {scopeSub(scope, anchor, titleOf)}
                </span>
              </span>
              <span style={countStyle(color)} data-testid={`lot-scope-count-${scope}`}>
                {entry ? groupThousands(entry.slot_count) : '—'}
                {entry && entry.raw_count !== entry.slot_count && (
                  <span style={{ color: redesignText.muted }}>{` / ${groupThousands(entry.raw_count)}`}</span>
                )}
              </span>
            </label>
          )
        })}
      </div>
    </>
  )
}

function SlotFilters() {
  const settings = useSceneLotStore((s) => s.settings)
  const counts = useSceneLotStore((s) => s.preview?.counts ?? null)
  const setSettings = useSceneLotStore((s) => s.setSettings)
  const depthActive = depthApplies(settings.scope)
  const depthReason = depthActive ? null : LOT_LABELS.depthReason
  return (
    <>
      <div
        style={{
          margin: '14px 0 5px',
          paddingTop: 14,
          borderTop: `1px solid ${redesignHairline.standard}`,
          ...monoCaps(10, '0.12em', redesignText.secondary),
        }}
      >
        {LOT_LABELS.filtersSection}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', margin: '0 -9px' }}>
        {(
          [
            ['skipEmpty', LOT_LABELS.skipEmpty, LOT_LABELS.skipEmptySub, counts?.removed_empty ?? 0],
            ['skipUnreached', LOT_LABELS.skipUnreached, LOT_LABELS.skipUnreachedSub, counts?.removed_unreached ?? 0],
          ] as const
        ).map(([key, name, sub, removed]) => {
          const on = settings[key]
          return (
            <label key={key} data-testid={`lot-filter-${key}`} style={{ ...optionRow, opacity: removed ? 1 : redesignDim.idleFilter }}>
              <input
                type="checkbox"
                checked={on}
                onChange={() => setSettings({ [key]: !on })}
                style={{ margin: '3px 0 0', accentColor: redesignAccent.base }}
              />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                <span style={{ fontSize: '13.5px', lineHeight: 1.35, color: redesignText.body }}>{name}</span>
                <span style={{ fontSize: '12px', lineHeight: 1.4, color: redesignText.secondary }}>{sub}</span>
              </span>
              <span style={countStyle(on && removed ? redesignText.body : redesignText.muted)}>{delta(removed)}</span>
            </label>
          )
        })}
        <div style={{ ...optionRow, cursor: 'default', opacity: depthActive ? 1 : 0.55 }}>
          <InactiveAction reason={depthReason}>
            <input
              id="lot-depth"
              type="checkbox"
              data-testid="lot-depth-toggle"
              checked={settings.depthOn && depthActive}
              onChange={() => setSettings({ depthOn: !settings.depthOn })}
              style={{ margin: '3px 0 0', opacity: 1, accentColor: redesignAccent.base }}
            />
          </InactiveAction>
          <span style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
            <FieldHelp help="depth">
              <label htmlFor="lot-depth" style={{ fontSize: '13.5px', lineHeight: 1.35, color: redesignText.body, cursor: 'pointer' }}>
                {LOT_LABELS.depth}
              </label>
            </FieldHelp>
            <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span
                role="radiogroup"
                aria-label={LOT_LABELS.depthAria}
                style={{ display: 'flex', border: `1px solid ${redesignControl.border}`, borderRadius: 6, overflow: 'hidden' }}
              >
                {[0, 1, 2].map((d, i) => {
                  const on = settings.depth === d
                  return (
                    <InactiveAction key={d} reason={depthReason}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={LOT_LABELS.depthOption(d)}
                        onClick={() => setSettings({ depth: d, depthOn: true })}
                        style={{
                          height: 22,
                          minWidth: 28,
                          padding: '0 7px',
                          border: 'none',
                          borderLeft: i ? `1px solid ${redesignControl.border}` : 'none',
                          background: on ? redesignSurface.nodeHeader : 'transparent',
                          color: on ? redesignText.strong : redesignText.secondary,
                          fontFamily: redesignFont.mono,
                          fontSize: '10px',
                          cursor: depthActive ? 'pointer' : 'not-allowed',
                        }}
                      >
                        {d}
                      </button>
                    </InactiveAction>
                  )
                })}
              </span>
              <span style={{ fontSize: '12px', color: redesignText.secondary }}>{LOT_LABELS.depthSub}</span>
            </span>
          </span>
          <span style={countStyle(settings.depthOn && counts?.removed_depth ? redesignText.body : redesignText.muted)}>
            {delta(counts?.removed_depth ?? 0)}
          </span>
        </div>
      </div>
    </>
  )
}
