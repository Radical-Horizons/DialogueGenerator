/**
 * Tiroir Lot (story 20.12 lot B, board `Lot`) : réglage (portée, filtres, estimation), puis
 * lot en cours, interrompu ou terminé. Comptes, tokens et euros viennent du serveur (aperçu et
 * job) ; aucun appel de génération avant « Générer n suites » / CTRL+↵.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type RefObject } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { useLLMStore } from '../../../store/llmStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import type { SceneLotScope } from '../../../api/sceneLots'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { groupThousands, pad2 } from '../../../utils/scriptPath'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { useLotPendingCount } from './useSceneLot'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import { DRAWER_SHADOW, drawerLinkStyle, drawerSelectStyle, monoCaps } from '../shell/contextDrawerStyles'
import {
  depthApplies,
  errorCount,
  formatLotEuros,
  interruptionReason,
  LOT_LABELS,
  lotParentRows,
  lotPhase,
  okCount,
  remainingCount,
  skippedReasons,
  scopeAvailable,
  scopeCounts,
  slotPath,
  spentTokens,
  type LotAnchor,
  type LotParentRow,
} from './sceneLotModel'
import { theme } from '../../../theme'

export const LOT_DRAWER_ID = 'lot'
const LOT_DRAWER_WIDTH = 380
const SCOPES: SceneLotScope[] = ['choice', 'node', 'level', 'scene']

export interface SceneLotDrawerProps {
  onClose: () => void
  returnFocusRef: RefObject<HTMLElement>
  inertRootRef?: RefObject<HTMLElement>
}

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

const dtStyle: CSSProperties = { ...monoCaps(10, '0.1em'), margin: 0 }
const ddStyle = (color: string = redesignText.body): CSSProperties => ({
  margin: 0,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
  letterSpacing: '0.04em',
  color,
})

const fillButton: CSSProperties = {
  height: 38,
  marginTop: 5,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  padding: '0 14px',
  border: 'none',
  borderRadius: 6,
  background: redesignAccent.fill,
  color: theme.button.primary.color,
  fontFamily: redesignFont.sans,
  fontSize: '13.5px',
  fontWeight: 600,
  cursor: 'pointer',
}

const outlineButton: CSSProperties = {
  height: 30,
  padding: '0 12px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: redesignFont.sans,
  fontSize: '12.5px',
  cursor: 'pointer',
}

function useNodeTitle(): (nodeId: string) => string {
  const nodes = useGraphStore((s) => s.nodes)
  return useMemo(() => {
    const titles = new Map(
      nodes.map((node) => {
        const title = (node.data as { title?: unknown } | undefined)?.title
        return [node.id, typeof title === 'string' && title.trim() ? title.trim() : node.id]
      }),
    )
    return (nodeId: string) => titles.get(nodeId) ?? nodeId
  }, [nodes])
}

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

function ModelSelect() {
  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const setModel = useLLMStore((s) => s.setModel)
  const setProvider = useLLMStore((s) => s.setProvider)
  const loadModels = useLLMStore((s) => s.loadModels)
  useEffect(() => {
    if (availableModels.length === 0) void loadModels()
  }, [availableModels.length, loadModels])
  return (
    <select
      data-testid="lot-drawer-model"
      aria-label="Modèle"
      value={model}
      onChange={(event) => {
        const next = availableModels.find((m) => m.api_identifier === event.target.value)
        if (next) setProvider(next.client_type)
        setModel(event.target.value)
        void useSceneLotStore.getState().refreshPreview()
      }}
      style={drawerSelectStyle(24, false)}
    >
      {!availableModels.some((m) => m.api_identifier === model) && <option value={model}>{model}</option>}
      {availableModels.map((m) => (
        <option key={m.api_identifier} value={m.api_identifier}>
          {m.display_name}
        </option>
      ))}
    </select>
  )
}

function SetupBody({ titleOf }: { titleOf: (id: string) => string }) {
  const settings = useSceneLotStore((s) => s.settings)
  const anchor = useSceneLotStore((s) => s.anchor)
  const preview = useSceneLotStore((s) => s.preview)
  const previewLoading = useSceneLotStore((s) => s.previewLoading)
  const previewError = useSceneLotStore((s) => s.previewError)
  const launching = useSceneLotStore((s) => s.launching)
  const launchError = useSceneLotStore((s) => s.launchError)
  const marksVisible = useSceneLotStore((s) => s.marksVisible)
  const setSettings = useSceneLotStore((s) => s.setSettings)
  const setMarksVisible = useSceneLotStore((s) => s.setMarksVisible)
  const launch = useSceneLotStore((s) => s.launch)

  const counts = preview?.counts ?? null
  const n = preview?.slots.length ?? 0
  const parentCount = new Set(preview?.slots.map((slot) => slot.parent_node_id) ?? []).size
  const totalTokens = (preview?.prompt_tokens ?? 0) + (preview?.completion_tokens ?? 0)
  const perSuite = n > 0 ? Math.round(totalTokens / n) : 0
  const depthActive = depthApplies(settings.scope)
  const ready = Boolean(preview) && !previewLoading && !previewError

  return (
    <>
      <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 20px' }}>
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
              <label key={key} data-testid={`lot-filter-${key}`} style={{ ...optionRow, opacity: removed ? 1 : 0.55 }}>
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
            <input
              id="lot-depth"
              type="checkbox"
              data-testid="lot-depth-toggle"
              checked={settings.depthOn && depthActive}
              disabled={!depthActive}
              onChange={() => setSettings({ depthOn: !settings.depthOn })}
              style={{ margin: '3px 0 0', accentColor: redesignAccent.base }}
            />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
              <label htmlFor="lot-depth" style={{ fontSize: '13.5px', lineHeight: 1.35, color: redesignText.body, cursor: 'pointer' }}>
                {LOT_LABELS.depth}
              </label>
              <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span
                  role="radiogroup"
                  aria-label={LOT_LABELS.depthAria}
                  style={{ display: 'flex', border: `1px solid ${redesignControl.border}`, borderRadius: 6, overflow: 'hidden' }}
                >
                  {[0, 1, 2].map((d, i) => {
                    const on = settings.depth === d
                    return (
                      <button
                        key={d}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={LOT_LABELS.depthOption(d)}
                        disabled={!depthActive}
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
      </div>

      <div
        style={{
          flex: 'none',
          borderTop: `1px solid ${redesignHairline.standard}`,
          padding: '14px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{LOT_LABELS.estimateSection}</span>
        <dl
          style={{
            margin: 0,
            display: 'grid',
            gridTemplateColumns: 'auto minmax(0, 1fr)',
            alignItems: 'baseline',
            gap: '5px 14px',
          }}
        >
          <dt style={dtStyle}>{LOT_LABELS.suites}</dt>
          <dd style={ddStyle(redesignText.strong)} data-testid="lot-estimate-suites">
            {ready ? groupThousands(n) : previewLoading ? LOT_LABELS.previewLoading : '—'}
            {ready && n > 0 && <span style={{ color: redesignText.muted }}>{LOT_LABELS.parentsSuffix(parentCount)}</span>}
          </dd>
          {ready && (counts?.removed_busy ?? 0) > 0 && (
            <>
              <dt style={dtStyle}>{LOT_LABELS.excluded}</dt>
              <dd style={ddStyle()} data-testid="lot-estimate-excluded">
                {LOT_LABELS.excludedBusy(counts?.removed_busy ?? 0)}
              </dd>
            </>
          )}
          <dt style={dtStyle}>{LOT_LABELS.tokens}</dt>
          <dd style={ddStyle()} data-testid="lot-estimate-tokens">
            {ready ? `≈ ${groupThousands(totalTokens)}` : '—'}
            {ready && n > 0 && <span style={{ color: redesignText.muted }}>{LOT_LABELS.perSuite(n, perSuite)}</span>}
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.cost}</dt>
          <dd style={ddStyle()} data-testid="lot-estimate-cost">
            {ready && preview ? `≈ ${formatLotEuros(preview.estimated_cost_eur)}` : '—'}
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.model}</dt>
          <dd style={{ margin: 0 }}>
            <ModelSelect />
          </dd>
        </dl>
        {previewError && (
          <p role="alert" data-testid="lot-preview-error" style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignState.error }}>
            {LOT_LABELS.previewFailed} : {previewError}
          </p>
        )}
        <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignText.secondary }}>
          {LOT_LABELS.note}{' '}
          <span style={{ ...monoCaps(10, '0.05em', redesignState.pending) }}>{LOT_LABELS.pending}</span>
          {LOT_LABELS.noteEnd}
        </p>
        {launchError &&
          (launchError.budgetQuota !== undefined ? (
            <BudgetReachedNotice quota={launchError.budgetQuota} />
          ) : (
            <p role="alert" data-testid="lot-launch-error" style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignState.error }}>
              {launchError.message}
            </p>
          ))}
        {ready && n > 0 ? (
          <button
            type="button"
            data-testid="lot-generate"
            aria-keyshortcuts="Control+Enter"
            disabled={launching || previewLoading || previewError !== null}
            onClick={() => void launch()}
            style={{ ...fillButton, opacity: launching || previewLoading || previewError !== null ? 0.7 : 1 }}
          >
            <span>{LOT_LABELS.generate(n)}</span>
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em', opacity: 0.85 }}>
              CTRL+↵
            </span>
          </button>
        ) : (
          <button
            type="button"
            disabled
            aria-disabled="true"
            data-testid="lot-generate-empty"
            style={{
              height: 38,
              marginTop: 5,
              padding: '0 14px',
              borderRadius: 6,
              border: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.muted,
              fontFamily: redesignFont.sans,
              fontSize: '13px',
              textAlign: 'left',
              cursor: 'not-allowed',
            }}
          >
            {ready ? LOT_LABELS.emptyScope : previewLoading ? LOT_LABELS.previewLoading : LOT_LABELS.previewFailed}
          </button>
        )}
      </div>
    </>
  )
}

function ParentMarker({ state }: { state: LotParentRow['state'] }) {
  if (state === 'done') {
    return (
      <span aria-label={LOT_LABELS.stateDone} style={{ fontSize: '12px', lineHeight: 1, color: redesignState.ok }}>
        ✓
      </span>
    )
  }
  const base: CSSProperties = { width: 7, height: 7, boxSizing: 'border-box', borderRadius: 99 }
  if (state === 'now') return <span aria-label={LOT_LABELS.stateNow} style={{ ...base, background: redesignAccent.base }} />
  if (state === 'cut') return <span aria-label={LOT_LABELS.stateCut} style={{ ...base, background: redesignState.pending }} />
  return <span aria-label={LOT_LABELS.stateWait} style={{ ...base, border: `1.5px solid ${redesignHairline.keycap}` }} />
}

function LotBody({ titleOf }: { titleOf: (id: string) => string }) {
  const job = useSceneLotStore((s) => s.job)
  const launching = useSceneLotStore((s) => s.launching)
  const launchError = useSceneLotStore((s) => s.launchError)
  const pollError = useSceneLotStore((s) => s.pollError)
  const cancel = useSceneLotStore((s) => s.cancel)
  const resume = useSceneLotStore((s) => s.resume)
  const abandon = useSceneLotStore((s) => s.abandon)
  const pending = useLotPendingCount(job)
  // Appel interrompu pas encore arrivé : Reprendre et Abandonner attendent son résultat.
  const busy = job?.busy === true
  if (!job) return null
  const phase = lotPhase(job)
  const rows = lotParentRows(job, phase)
  const done = okCount(job)
  const rest = remainingCount(job)
  const skipped = skippedReasons(job)
  const total = job.total
  const pct = total ? (done / total) * 100 : 0
  const bar = phase === 'interrupted' ? redesignState.pending : phase === 'done' ? redesignState.ok : redesignAccent.base

  return (
    <>
      <div style={{ flex: 'none', padding: '14px 20px 0', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <span
          role="progressbar"
          aria-label={LOT_LABELS.progressAria}
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={done}
          style={{ height: 4, borderRadius: 2, background: redesignHairline.strong, display: 'flex', overflow: 'hidden' }}
        >
          <span style={{ width: `${pct.toFixed(1)}%`, background: bar }} />
        </span>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 5 }}>
          <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{LOT_LABELS.parentsSection(rows.length)}</span>
          <span style={monoCaps(10, '0.06em')}>{LOT_LABELS.parentsCount}</span>
        </div>
      </div>
      <ol
        data-testid="lot-parents"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', listStyle: 'none', margin: 0, padding: '5px 20px 9px' }}
      >
        {rows.map((row) => {
          const color = row.state === 'done' ? redesignText.body : row.state === 'now' ? redesignText.strong : redesignText.secondary
          return (
            <li
              key={row.parentNodeId}
              style={{
                display: 'grid',
                gridTemplateColumns: '14px minmax(0, 1fr) auto',
                columnGap: 9,
                alignItems: 'center',
                padding: '6px 0',
                borderBottom: `1px solid ${redesignHairline.standard}`,
              }}
            >
              <ParentMarker state={row.state} />
              <span style={{ display: 'flex', flexDirection: 'column', gap: 1, minWidth: 0 }}>
                <span style={{ fontSize: '13px', color, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {titleOf(row.parentNodeId)}
                </span>
                <span style={monoCaps(10, '0.04em')}>
                  {row.level === null ? LOT_LABELS.unreached : LOT_LABELS.level(row.level)}
                </span>
              </span>
              <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', color }}>{`${row.done} / ${row.total}`}</span>
            </li>
          )
        })}
      </ol>
      <div
        style={{
          flex: 'none',
          borderTop: `1px solid ${redesignHairline.standard}`,
          padding: '14px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', alignItems: 'baseline', gap: '5px 14px' }}>
          <dt style={dtStyle}>{LOT_LABELS.pending}</dt>
          <dd style={ddStyle(redesignState.pending)} data-testid="lot-pending">{pending}</dd>
          <dt style={dtStyle}>{LOT_LABELS.tokens}</dt>
          <dd style={ddStyle()} data-testid="lot-tokens">
            {`≈ ${groupThousands(spentTokens(job))}`}
            <span style={{ color: redesignText.muted }}>{`${LOT_LABELS.of}≈ ${groupThousands(Math.round(job.prompt_tokens + job.completion_tokens))}`}</span>
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.cost}</dt>
          <dd style={ddStyle()} data-testid="lot-cost">
            {formatLotEuros(job.spent_cost_eur)}
            <span style={{ color: redesignText.muted }}>{`${LOT_LABELS.of}≈ ${formatLotEuros(job.estimated_cost_eur)}`}</span>
          </dd>
          <dt style={dtStyle}>{LOT_LABELS.rest}</dt>
          <dd style={ddStyle()} data-testid="lot-rest">{phase === 'done' ? '—' : LOT_LABELS.restValue(rest)}</dd>
          {skipped.length > 0 && (
            <>
              <dt style={dtStyle}>{LOT_LABELS.skipped}</dt>
              <dd style={ddStyle()} data-testid="lot-skipped">
                {skipped.map(({ reason, count }) => (
                  <span key={reason} style={{ display: 'block' }}>{`${count} · ${reason}`}</span>
                ))}
              </dd>
            </>
          )}
        </dl>
        {(launchError || pollError) &&
          (launchError?.budgetQuota !== undefined ? (
            <BudgetReachedNotice quota={launchError.budgetQuota} />
          ) : (
            <p role="alert" data-testid="lot-error" style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignState.error }}>
              {launchError?.message ?? pollError}
            </p>
          ))}
        {phase === 'interrupted' && rest > 0 && (
          <button
            type="button"
            data-testid="lot-resume"
            aria-keyshortcuts="Control+Enter"
            disabled={launching || busy}
            onClick={() => void resume()}
            style={{ ...fillButton, opacity: launching || busy ? 0.7 : 1 }}
          >
            <span>{LOT_LABELS.resume(rest)}</span>
            <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em', opacity: 0.85 }}>
              CTRL+↵
            </span>
          </button>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          {phase === 'running' && (
            <button type="button" data-testid="lot-interrupt" onClick={() => void cancel()} style={outlineButton}>
              {LOT_LABELS.interrupt}
            </button>
          )}
          {(phase === 'interrupted' || phase === 'done') && pending > 0 && (
            <button
              type="button"
              data-testid="lot-review"
              onClick={() => useSceneLotStore.getState().openReview()}
              style={{ ...drawerLinkStyle, color: redesignText.body }}
            >
              {LOT_LABELS.reviewEntry}
            </button>
          )}
          {phase === 'interrupted' && (
            <button
              type="button"
              data-testid="lot-abandon"
              disabled={busy}
              onClick={() => void abandon()}
              style={{ ...drawerLinkStyle, opacity: busy ? 0.55 : 1, cursor: busy ? 'not-allowed' : 'pointer' }}
            >
              {LOT_LABELS.abandon}
            </button>
          )}
          {phase === 'done' && (
            <button type="button" data-testid="lot-new" onClick={() => void abandon()} style={{ ...drawerLinkStyle, color: redesignText.body }}>
              {LOT_LABELS.newLot}
            </button>
          )}
        </div>
      </div>
    </>
  )
}

function useHeader(titleOf: (id: string) => string) {
  const job = useSceneLotStore((s) => s.job)
  const preview = useSceneLotStore((s) => s.preview)
  const phase = lotPhase(job)
  if (!job || phase === 'setup') {
    const raw = scopeCounts(preview, 'scene')?.raw_count ?? null
    return {
      label: LOT_LABELS.setupHeader,
      labelColor: redesignText.secondary,
      num: raw === null ? '—' : groupThousands(raw),
      title: LOT_LABELS.setupTitle(raw ?? 0),
      sub: LOT_LABELS.setupSub,
    }
  }
  const done = okCount(job)
  const rest = remainingCount(job)
  if (phase === 'running') {
    const slot = job.slots.find((entry) => entry.key === job.detail)
    return {
      label: LOT_LABELS.runningHeader,
      labelColor: redesignText.secondary,
      num: `${done} / ${job.total}`,
      title: LOT_LABELS.lotTitle,
      sub: LOT_LABELS.runningLine(slot ? slotPath(slot, titleOf) : ''),
    }
  }
  if (phase === 'interrupted') {
    const reason = interruptionReason(job)
    return {
      label: LOT_LABELS.interruptedHeader,
      labelColor: redesignState.pending,
      num: `${done} / ${job.total}`,
      title: LOT_LABELS.lotTitle,
      sub: reason + (rest > 0 ? LOT_LABELS.resumeLine(rest) : ''),
    }
  }
  const errors = errorCount(job)
  return {
    label: LOT_LABELS.doneHeader,
    labelColor: redesignText.secondary,
    num: `${done} / ${job.total}`,
    title: LOT_LABELS.lotTitle,
    sub: LOT_LABELS.doneLine + (errors > 0 ? LOT_LABELS.errorsLine(errors) : ''),
  }
}

export function SceneLotDrawer({ onClose, returnFocusRef, inertRootRef }: SceneLotDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef, active: true })
  const titleOf = useNodeTitle()
  const header = useHeader(titleOf)
  const phase = useSceneLotStore((s) => lotPhase(s.job))

  // CTRL+↵ dans le tiroir : lancer (réglage) ou reprendre (interrompu).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !event.ctrlKey || event.shiftKey || event.altKey) return
      const panel = panelRef.current
      if (!panel || !(event.target instanceof Node) || !panel.contains(event.target)) return
      event.preventDefault()
      const store = useSceneLotStore.getState()
      const current = lotPhase(store.job)
      if (current === 'setup') void store.launch()
      else if (current === 'interrupted') void store.resume()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  return (
    <aside
      ref={panelRef}
      id={LOT_DRAWER_ID}
      role="dialog"
      aria-modal="true"
      aria-label={LOT_LABELS.drawerAria}
      aria-keyshortcuts="Escape"
      tabIndex={-1}
      data-testid="scene-lot-drawer"
      data-phase={phase}
      style={{
        position: 'fixed',
        top: 48,
        right: 0,
        bottom: 28,
        width: LOT_DRAWER_WIDTH,
        maxWidth: '100vw',
        zIndex: 900,
        boxSizing: 'border-box',
        background: redesignSurface.node,
        borderLeft: `1px solid ${redesignHairline.strong}`,
        boxShadow: DRAWER_SHADOW,
        display: 'flex',
        flexDirection: 'column',
        color: redesignText.body,
        fontFamily: redesignFont.sans,
        outline: 'none',
      }}
    >
      <div
        style={{
          flex: 'none',
          padding: '20px 20px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span data-testid="lot-drawer-label" style={monoCaps(10, '0.12em', header.labelColor)}>
            {header.label}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={LOT_LABELS.closeAria}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 7,
              border: 'none',
              background: 'transparent',
              padding: 0,
              ...monoCaps(10, '0.06em'),
              cursor: 'pointer',
            }}
          >
            {LOT_LABELS.escape}
            <span aria-hidden="true" style={{ fontFamily: redesignFont.sans, fontSize: '15px', lineHeight: 1 }}>
              ×
            </span>
          </button>
        </div>
        <h2 data-testid="lot-drawer-title" style={{ margin: 0, fontSize: '17px', fontWeight: 500, lineHeight: 1.3, color: redesignText.strong }}>
          <span style={{ fontFamily: redesignFont.mono, fontSize: '16px', fontWeight: 400 }}>{header.num}</span> {header.title}
        </h2>
        <p data-testid="lot-drawer-sub" style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.45, color: redesignText.secondary }}>
          {header.sub}
        </p>
      </div>
      {phase === 'setup' ? <SetupBody titleOf={titleOf} /> : <LotBody titleOf={titleOf} />}
    </aside>
  )
}
