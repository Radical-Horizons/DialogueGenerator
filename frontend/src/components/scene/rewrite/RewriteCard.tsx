/**
 * Carte « CTRL+K · consigne » sous le champ réécrit (story 20.13, board `Reecrire`) : consigne,
 * estimation en euros, puis, une fois les propositions reçues, les gestes du diff et le coût réel.
 * Le diff lui-même est dessiné dans le texte rendu (`DialogueLineText`), jamais ici.
 */
import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react'
import { useRewriteStore } from '../../../store/rewriteStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import type { ActiveRewrite } from '../../../utils/rewriteModel'
import { formatCost, formatNumber } from '../../../utils/formatCurrency'
import { REWRITE_LABELS } from './rewriteLabels'
import { rewriteFrameStyle } from './rewriteFrame'

const ESTIMATE_DEBOUNCE_MS = 600

const monoStyle: CSSProperties = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.muted,
}

const linkButtonStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  font: 'inherit',
  letterSpacing: 'inherit',
  color: redesignText.muted,
  cursor: 'pointer',
}

const arrowStyle: CSSProperties = {
  width: 18,
  height: 22,
  padding: 0,
  border: 'none',
  background: 'transparent',
  color: redesignText.body,
  fontSize: '13px',
  cursor: 'pointer',
}


function estimateLabel(rewrite: ActiveRewrite): string {
  const action = rewrite.proposals.length > 0 ? REWRITE_LABELS.relaunch : REWRITE_LABELS.launch
  if (rewrite.estimateState === 'ready' && rewrite.estimate) {
    return `≈ ${formatNumber(rewrite.estimate.tokens)} TOKENS · ${formatCost(rewrite.estimate.costEur, 'EUR', { approx: true })} · ${action}`
  }
  return action
}

export function RewriteCard({ rewrite, margin }: { rewrite: ActiveRewrite; margin: string }) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { setInstruction, refreshEstimate, launch, acceptAll, acceptNext, refuse, select } = useRewriteStore.getState()
  const proposing = rewrite.status === 'proposal'
  const loading = rewrite.status === 'loading'

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    const timer = window.setTimeout(() => void refreshEstimate(), ESTIMATE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [rewrite.instruction, refreshEstimate])

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    event.stopPropagation()
    void launch()
  }

  return (
    <div
      role="dialog"
      aria-label={REWRITE_LABELS.dialog}
      data-testid="rewrite-card"
      className="nodrag nopan nowheel"
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      style={rewriteFrameStyle(margin)}
    >
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          height: 38,
          padding: '0 14px',
          borderBottom: proposing || rewrite.error ? `1px solid ${redesignHairline.strong}` : undefined,
        }}
      >
        <span style={{ ...monoStyle, flex: 'none', letterSpacing: '0.08em', color: redesignAccent.text }}>CTRL+K</span>
        <input
          ref={inputRef}
          aria-label={REWRITE_LABELS.instruction}
          data-testid="rewrite-instruction"
          spellCheck={false}
          value={rewrite.instruction}
          onChange={(event) => setInstruction(event.target.value)}
          onKeyDown={onKeyDown}
          className="dg-bare-field"
          style={{
            flex: 1,
            minWidth: 0,
            height: '100%',
            border: 'none',
            background: 'transparent',
            color: redesignText.strong,
            fontFamily: redesignFont.sans,
            fontSize: '13.5px',
            caretColor: redesignAccent.base,
          }}
        />
        <span data-testid="rewrite-estimate" style={{ ...monoStyle, flex: 'none' }}>
          {loading ? REWRITE_LABELS.loading : estimateLabel(rewrite)}
        </span>
      </label>
      {rewrite.error && (
        <div
          role="alert"
          data-testid="rewrite-error"
          style={{ ...monoStyle, padding: '9px 14px', color: redesignState.error, letterSpacing: '0.04em' }}
        >
          {rewrite.error}
        </div>
      )}
      {proposing && (
        <div
          data-testid="rewrite-actions"
          style={{
            ...monoStyle,
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            minHeight: 40,
            padding: '0 9px 0 14px',
            whiteSpace: 'nowrap',
            flexWrap: 'wrap',
          }}
        >
          <button type="button" onClick={acceptAll} style={linkButtonStyle}>
            <span style={{ color: redesignText.strong }}>TAB</span> {REWRITE_LABELS.accept}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={acceptNext} style={linkButtonStyle}>
            <span style={{ color: redesignText.strong }}>CTRL+→</span> {REWRITE_LABELS.next}
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={refuse} style={linkButtonStyle}>
            <span style={{ color: redesignText.strong }}>ÉCHAP</span> {REWRITE_LABELS.refuse}
          </button>
          <span aria-hidden="true">·</span>
          <span role="group" aria-label={REWRITE_LABELS.proposals} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <button type="button" aria-label={REWRITE_LABELS.previous} onClick={() => select(-1)} style={arrowStyle}>
              ‹
            </button>
            <span data-testid="rewrite-index" style={{ color: redesignText.strong }}>
              {rewrite.index + 1}/{rewrite.proposals.length}
            </span>
            <button type="button" aria-label={REWRITE_LABELS.following} onClick={() => select(1)} style={arrowStyle}>
              ›
            </button>
          </span>
          <span style={{ flex: 1 }} />
          {rewrite.costEur !== null && <span data-testid="rewrite-cost">{formatCost(rewrite.costEur, 'EUR')}</span>}
          <button
            type="button"
            onClick={() => void launch()}
            style={{
              height: 26,
              display: 'flex',
              alignItems: 'center',
              padding: '0 10px',
              borderRadius: 6,
              border: `1px solid ${redesignControl.border}`,
              background: 'transparent',
              color: redesignText.body,
              fontFamily: redesignFont.sans,
              fontSize: '12.5px',
              letterSpacing: 0,
              cursor: 'pointer',
            }}
          >
            {REWRITE_LABELS.retry}
          </button>
        </div>
      )}
    </div>
  )
}
