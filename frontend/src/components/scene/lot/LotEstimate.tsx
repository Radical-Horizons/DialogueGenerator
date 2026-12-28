/** Estimation d'un lot réglé (suites, tokens, coût, modèle) et son lancement. */
import { useEffect } from 'react'
import { useLLMStore } from '../../../store/llmStore'
import { useSceneLotStore } from '../../../store/sceneLotStore'
import { redesignControl, redesignDim, redesignFont, redesignState, redesignText } from '../../../theme/redesignTokens'
import { formatLotEuros, LOT_LABELS } from '../../../utils/sceneLotModel'
import { groupThousands } from '../../../utils/scriptPath'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { RetryNotice } from '../../shared/RetryNotice'
import { drawerSelectStyle, monoCaps } from '../shell/contextDrawerStyles'
import { ddStyle, dtStyle, figuresStyle, fillButton, footerStyle } from './lotDrawerStyles'

function ModelSelect() {
  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const setModel = useLLMStore((s) => s.setModel)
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

export function LotEstimate() {
  const preview = useSceneLotStore((s) => s.preview)
  const previewLoading = useSceneLotStore((s) => s.previewLoading)
  const previewError = useSceneLotStore((s) => s.previewError)
  const launching = useSceneLotStore((s) => s.launching)
  const launchError = useSceneLotStore((s) => s.launchError)
  const launch = useSceneLotStore((s) => s.launch)

  const counts = preview?.counts ?? null
  const n = preview?.slots.length ?? 0
  const parentCount = new Set(preview?.slots.map((slot) => slot.parent_node_id) ?? []).size
  const totalTokens = (preview?.prompt_tokens ?? 0) + (preview?.completion_tokens ?? 0)
  const perSuite = n > 0 ? Math.round(totalTokens / n) : 0
  const ready = Boolean(preview) && !previewLoading && !previewError

  return (
    <div style={footerStyle}>
      <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{LOT_LABELS.estimateSection}</span>
      <dl style={figuresStyle}>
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
        <RetryNotice
          testId="lot-preview-error"
          message={previewError}
          onRetry={() => void useSceneLotStore.getState().refreshPreview()}
          busy={previewLoading}
        />
      )}
      <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignText.secondary }}>
        {LOT_LABELS.note}{' '}
        <span style={{ ...monoCaps(10, '0.05em', redesignState.pending) }}>{LOT_LABELS.pending}</span>
        {LOT_LABELS.noteEnd}
      </p>
      {launchError &&
        (launchError.budgetQuota !== undefined ? (
          <BudgetReachedNotice quota={launchError.budgetQuota} announced />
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
          className="dg-btn-primary"
          style={fillButton}
        >
          <span>{LOT_LABELS.generate(n)}</span>
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', fontWeight: 400, letterSpacing: '0.05em', opacity: redesignDim.onFill }}>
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
  )
}
