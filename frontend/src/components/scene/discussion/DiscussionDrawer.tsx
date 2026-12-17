/**
 * Tiroir Discussion (story 20.21, board `Discussion`) : demander à l'IA pourquoi elle a écrit une
 * réplique. Ordre du board : ce qui a été généré (diff avec la réplique actuelle) → résumé de
 * réflexion → ligne fixe de limite → échanges → champ. Aucun appel au modèle avant Envoyer ou
 * CTRL+↵ ; la conversation n'est créée qu'au premier envoi (`discussionStore`). Invité et lecteur :
 * verrou seul, aucun appel. Cadre et en-tête des tiroirs de la scène (`SceneContextDrawer`).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { discussionMessageCount, useDiscussionStore, DEFAULT_MAX_MESSAGES } from '../../../store/discussionStore'
import { useGraphStore } from '../../../store/graphStore'
import { useLLMStore } from '../../../store/llmStore'
import { useReplyOptions } from '../../../store/writeSlotStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { AIConversationGeneration, AIConversationMessage } from '../../../api/aiConversations'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { LineDiff, LineDiffLegend } from '../../shared/LineDiff'
import { lineDiffCounts } from '../../../utils/wordDiff'
import { speakerColor } from '../script/scriptModel'
import { CONTEXT_DRAWER_WIDTH, DRAWER_SHADOW, monoCaps } from '../shell/contextDrawerStyles'
import { useModalDrawer } from '../shell/useModalDrawer'
import {
  DISCUSSION_DRAWER_ID,
  DISCUSSION_LABELS as L,
  dollarsLabel,
  eurosEstimateLabel,
  generatedAtLabel,
  messageTimeLabel,
  tokensEstimateLabel,
} from './discussionLabels'

export interface DiscussionDrawerProps {
  onClose: () => void
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

/** Fond des bulles de question et du résumé de réflexion (`raised2` du board). */
const RAISED = 'rgba(255, 255, 255, 0.05)'
const PULSE = 'dg-discussion-pulse'

const toggleStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 9,
  margin: '0 -8px',
  padding: '2px 8px',
  border: 'none',
  borderRadius: 4,
  background: 'transparent',
  textAlign: 'left',
  ...monoCaps(10, '0.1em', redesignText.secondary),
  cursor: 'pointer',
}

const sectionStyle: CSSProperties = {
  padding: '14px 20px',
  borderBottom: `1px solid ${redesignHairline.standard}`,
  display: 'flex',
  flexDirection: 'column',
  gap: 7,
}

/** Libellé du modèle en capitales, d'après le catalogue de session (« GPT-6.2 SOL »). */
function useModelLabel(modelId: string | null | undefined): string {
  const display = useLLMStore((state) => state.availableModels.find((m) => m.api_identifier === modelId)?.display_name)
  return (display ?? modelId ?? 'LE MODÈLE').toUpperCase()
}

/** « OPTION n SUR N » : option gardée, sinon rang de l'option du même appel, sinon rien. */
function useOptionLabel(nodeId: string, generation: AIConversationGeneration | null): string | null {
  const reply = useReplyOptions(nodeId)
  if (!generation) return null
  if (generation.option_rank && generation.option_count) {
    return `OPTION ${generation.option_rank} SUR ${generation.option_count}`
  }
  if (reply && generation.call_id) {
    const index = reply.options.findIndex((option) => option.callId === generation.call_id)
    if (index >= 0) return `OPTION ${index + 1} SUR ${reply.options.length}`
  }
  return null
}

function LockSection({ lock }: { lock: 'guest' | 'reader' }) {
  const guest = lock === 'guest'
  return (
    <>
      <section
        role="note"
        data-testid="discussion-lock"
        style={{
          margin: 20,
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
          padding: '14px 16px',
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: 8,
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
          <svg aria-hidden="true" width="10" height="12" viewBox="0 0 10 12" fill="none" stroke={redesignText.secondary} strokeWidth="1.2">
            <rect x="1" y="5.5" width="8" height="5.5" rx="1" />
            <path d="M3 5.5V3.6a2 2 0 0 1 4 0v1.9" />
          </svg>
          <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{guest ? L.guestLock : L.readerLock}</span>
        </span>
        <span style={{ fontSize: '13.5px', lineHeight: 1.55, color: redesignText.body }}>
          {guest ? L.guestText : L.readerText}
        </span>
        <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>
          {guest ? L.guestHint : L.readerHint}
        </span>
        {guest && (
          <Link to="/login" style={{ alignSelf: 'flex-start', fontSize: '12.5px', color: redesignAccent.text, textDecoration: 'none' }}>
            {L.guestLink}
          </Link>
        )}
      </section>
      <p style={{ margin: '0 20px', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{L.lockedFoot}</p>
    </>
  )
}

function TraceSections({
  nodeId,
  generation,
  currentLine,
  defaultDiffOpen,
  defaultReflectionOpen,
}: {
  nodeId: string
  generation: AIConversationGeneration
  currentLine: string
  defaultDiffOpen: boolean
  defaultReflectionOpen: boolean
}) {
  const [diffOpen, setDiffOpen] = useState(defaultDiffOpen)
  const [reflectionOpen, setReflectionOpen] = useState(defaultReflectionOpen)
  const modelLabel = useModelLabel(generation.model_name)
  const optionLabel = useOptionLabel(nodeId, generation)
  const before = generation.output_line
  const counts = useMemo(() => (before !== null ? lineDiffCounts(before, currentLine) : null), [before, currentLine])
  const unchanged = counts !== null && counts.removed === 0 && counts.added === 0 && before === currentLine
  const meta = [modelLabel, optionLabel, unchanged ? L.unchanged : L.comparedToCurrent].filter(Boolean).join(' · ')
  const reasoning = generation.reasoning_summary?.trim() || null
  return (
    <>
      <section aria-label="Ce qui a été généré" data-testid="discussion-trace" style={sectionStyle}>
        <button type="button" aria-expanded={diffOpen} onClick={() => setDiffOpen((open) => !open)} style={toggleStyle}>
          <span aria-hidden="true" style={{ width: 9 }}>
            {diffOpen ? '▾' : '▸'}
          </span>
          {L.generated}
          <span style={{ flex: 1 }} />
          {counts && (
            <span data-testid="discussion-diff-counts" style={{ letterSpacing: '0.04em', color: redesignText.muted }}>
              −{counts.removed} · <span style={{ color: redesignAccent.text }}>+{counts.added}</span> MOTS DEPUIS
            </span>
          )}
        </button>
        <span style={{ ...monoCaps(10, '0.05em'), whiteSpace: 'normal' }}>{meta}</span>
        {diffOpen &&
          (before === null ? (
            <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{L.noGeneratedLine}</p>
          ) : (
            <>
              <LineDiffLegend />
              <div
                style={{
                  maxHeight: defaultDiffOpen ? 196 : 128,
                  overflowY: 'auto',
                  paddingTop: 5,
                  fontFamily: redesignFont.serif,
                  fontSize: '15.5px',
                  lineHeight: 1.5,
                  color: redesignText.dialogue,
                }}
              >
                <LineDiff before={before} after={currentLine} />
              </div>
            </>
          ))}
      </section>
      <section aria-label="Résumé de réflexion" data-testid="discussion-reasoning" style={{ ...sectionStyle, padding: '12px 20px' }}>
        {reasoning ? (
          <>
            <button
              type="button"
              aria-expanded={reflectionOpen}
              onClick={() => setReflectionOpen((open) => !open)}
              style={toggleStyle}
            >
              <span aria-hidden="true" style={{ width: 9 }}>
                {reflectionOpen ? '▾' : '▸'}
              </span>
              {L.reasoning}
              <span style={{ flex: 1 }} />
              <span style={{ letterSpacing: '0.04em', color: redesignText.muted }}>{L.reasoningSource}</span>
            </button>
            {reflectionOpen && (
              <p
                lang="en"
                style={{
                  margin: 0,
                  padding: '9px 12px',
                  borderRadius: 6,
                  background: RAISED,
                  fontSize: '13px',
                  lineHeight: 1.55,
                  fontStyle: 'italic',
                  color: redesignText.body,
                  whiteSpace: 'pre-wrap',
                }}
              >
                {reasoning}
              </p>
            )}
          </>
        ) : (
          <>
            <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{L.noReasoning}</span>
            <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{L.noReasoningText}</span>
          </>
        )}
      </section>
      <p
        role="note"
        style={{
          margin: 0,
          padding: '11px 20px',
          display: 'flex',
          gap: 9,
          borderBottom: `1px solid ${redesignHairline.standard}`,
          fontSize: '12.5px',
          lineHeight: 1.5,
          color: redesignText.body,
        }}
      >
        <span
          aria-hidden="true"
          style={{
            flex: 'none',
            marginTop: 6,
            width: 6,
            height: 6,
            boxSizing: 'border-box',
            borderRadius: 99,
            border: `1.5px solid ${redesignText.secondary}`,
          }}
        />
        <span>{L.limitNote}</span>
      </p>
    </>
  )
}

function MessageItem({ message }: { message: AIConversationMessage }) {
  const modelLabel = useModelLabel(message.model_name)
  const mine = message.role === 'user'
  const time = messageTimeLabel(message.created_at)
  const meta = mine || message.cost_usd === null ? time : `${time} · ${dollarsLabel(message.cost_usd)}`
  return (
    <li data-testid={mine ? 'discussion-question' : 'discussion-answer'} style={{ padding: '11px 20px 3px', display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 9,
          ...monoCaps(10, '0.06em', mine ? redesignText.secondary : redesignAccent.text),
        }}
      >
        {mine ? L.you : modelLabel}
        <span style={{ flex: 1 }} />
        <span style={{ color: redesignText.muted }}>{meta}</span>
      </span>
      {mine ? (
        <p
          style={{
            margin: 0,
            padding: '8px 12px',
            borderRadius: 8,
            background: RAISED,
            fontSize: '13.5px',
            lineHeight: 1.5,
            color: redesignText.strong,
            whiteSpace: 'pre-wrap',
          }}
        >
          {message.content}
        </p>
      ) : (
        message.content
          .split(/\n{2,}/)
          .filter((paragraph) => paragraph.trim())
          .map((paragraph, index) => (
            <p key={index} style={{ margin: '0 0 5px', fontSize: '13.5px', lineHeight: 1.55, color: redesignText.body, whiteSpace: 'pre-wrap' }}>
              {paragraph}
            </p>
          ))
      )}
    </li>
  )
}

export function DiscussionDrawer({ onClose, inertRootRef }: DiscussionDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  // Le déclencheur (« Pourquoi ? », palette) a le focus au premier rendu : il le reprend à la fermeture.
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef })

  const nodeId = useDiscussionStore((s) => s.nodeId)
  const lock = useDiscussionStore((s) => s.lock)
  const preview = useDiscussionStore((s) => s.preview)
  const previewState = useDiscussionStore((s) => s.previewState)
  const previewError = useDiscussionStore((s) => s.previewError)
  const conversation = useDiscussionStore((s) => s.conversation)
  const conversationState = useDiscussionStore((s) => s.conversationState)
  const draft = useDiscussionStore((s) => s.draft)
  const pendingQuestion = useDiscussionStore((s) => s.pendingQuestion)
  const sending = useDiscussionStore((s) => s.sending)
  const turnError = useDiscussionStore((s) => s.turnError)
  const full = useDiscussionStore((s) => s.full)
  const budgetBlocked = useDiscussionStore((s) => s.budgetBlocked)
  const budgetQuota = useDiscussionStore((s) => s.budgetQuota)
  const estimate = useDiscussionStore((s) => s.estimate)
  const messageCount = useDiscussionStore(discussionMessageCount)

  const nodeData = useGraphStore((s) => (nodeId ? s.nodes.find((n) => n.id === nodeId)?.data : undefined)) as
    | { speaker?: unknown; title?: unknown; line?: unknown }
    | undefined
  const { sheet } = useSceneSheet()
  const speaker = typeof nodeData?.speaker === 'string' ? nodeData.speaker.trim() : ''
  const nodeTitle = typeof nodeData?.title === 'string' ? nodeData.title.trim() : ''
  const currentLine = typeof nodeData?.line === 'string' ? nodeData.line : ''

  const generation = conversation?.generation ?? preview?.generation ?? null
  const maxMessages = conversation?.max_messages ?? preview?.maxMessages ?? DEFAULT_MAX_MESSAGES
  const messages = conversation?.messages ?? []
  const pendingModel = useModelLabel(conversation?.model_name ?? estimate?.model_name)

  const subline = [speaker || null, nodeTitle || null, lock ? null : generatedAtLabel(generation?.generated_at)]
    .filter(Boolean)
    .join(' · ')
    .toUpperCase()

  const loading = !lock && !generation && (previewState === 'loading' || conversationState === 'loading')
  const failed = !lock && !generation && !loading && previewError !== null
  const showTrace = !lock && generation !== null
  const firstTurn = showTrace && messages.length === 0 && !pendingQuestion
  const fieldLocked = sending || full || budgetBlocked
  const canSend = showTrace && !fieldLocked && draft.trim().length > 0

  useEffect(() => {
    if (showTrace && !fieldLocked) fieldRef.current?.focus()
    // Une fois, à l'arrivée de la trace : ensuite le focus reste où l'auteur le met.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTrace])

  const send = () => {
    if (!canSend) return
    void useDiscussionStore.getState().send()
  }
  const ask = (question: string) => {
    if (fieldLocked) return
    useDiscussionStore.getState().setDraft(question)
    void useDiscussionStore.getState().send()
  }

  let costLine: string
  if (sending) costLine = L.lockedDuringTurn
  else if (budgetBlocked) costLine = L.blocked
  else if (full) costLine = L.noNewTurn
  else if (estimate)
    costLine = `${tokensEstimateLabel(estimate.prompt_tokens + estimate.completion_tokens)} · ${eurosEstimateLabel(estimate.estimated_cost_eur)}`
  else costLine = L.estimating

  const placeholder = budgetBlocked ? L.placeholderBudget : full ? L.placeholderFull : sending ? '' : L.placeholder

  return (
    <aside
      ref={panelRef}
      id={DISCUSSION_DRAWER_ID}
      role="dialog"
      aria-modal="true"
      aria-label="Discussion sur la réplique"
      aria-keyshortcuts="Escape"
      tabIndex={-1}
      data-testid="scene-discussion-drawer"
      style={{
        position: 'fixed',
        top: 48,
        right: 0,
        bottom: 28,
        width: CONTEXT_DRAWER_WIDTH,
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
      <style>{`@keyframes ${PULSE} { 0%, 100% { opacity: 1 } 50% { opacity: 0.25 } } .${PULSE} { animation: ${PULSE} 1.2s ease-out infinite } @media (prefers-reduced-motion: reduce) { .${PULSE} { animation: none } }`}</style>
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{L.kind}</span>
          <span style={{ flex: 1 }} />
          {conversation && !lock && (
            <button
              type="button"
              data-testid="discussion-new"
              disabled={sending}
              onClick={() => void useDiscussionStore.getState().newDiscussion()}
              style={{
                border: 'none',
                background: 'transparent',
                padding: 0,
                fontFamily: redesignFont.sans,
                fontSize: '12px',
                color: redesignText.secondary,
                cursor: sending ? 'not-allowed' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              {L.newDiscussion}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label={L.close}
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
            ÉCHAP
            <span aria-hidden="true" style={{ fontFamily: redesignFont.sans, fontSize: '16px', lineHeight: 1 }}>
              ×
            </span>
          </button>
        </div>
        <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 500, lineHeight: 1.3, color: redesignText.strong }}>{L.title}</h2>
        {subline && (
          <span data-testid="discussion-subline" style={{ display: 'flex', alignItems: 'center', gap: 9, ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }}>
            <span
              aria-hidden="true"
              style={{ width: 7, height: 7, flex: 'none', borderRadius: 99, background: speakerColor(speaker, sheet.npcs) }}
            />
            {subline}
          </span>
        )}
      </div>

      <div
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: 'auto',
          WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 20px), transparent 100%)',
          maskImage: 'linear-gradient(to bottom, #000 calc(100% - 20px), transparent 100%)',
        }}
      >
        {lock && <LockSection lock={lock} />}
        {loading && (
          <p role="status" style={{ margin: 20, ...monoCaps(10, '0.06em') }}>
            {L.loading}
          </p>
        )}
        {failed && (
          <p role="alert" data-testid="discussion-preview-error" style={{ margin: 20, fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
            {previewError}
          </p>
        )}
        {showTrace && nodeId && generation && (
          <TraceSections
            key={conversation?.id ?? 'premier'}
            nodeId={nodeId}
            generation={generation}
            currentLine={currentLine}
            defaultDiffOpen={messages.length === 0}
            defaultReflectionOpen={messages.length > 0}
          />
        )}
        {firstTurn && (
          <div data-testid="discussion-empty" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 11 }}>
            <span style={{ fontSize: '13.5px', lineHeight: 1.55, color: redesignText.secondary }}>{L.empty}</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {L.suggestions.map((question) => (
                <button
                  key={question}
                  type="button"
                  aria-disabled={fieldLocked || undefined}
                  onClick={() => ask(question)}
                  style={{
                    height: 28,
                    padding: '0 11px',
                    borderRadius: 99,
                    border: `1px solid ${redesignHairline.chip}`,
                    background: 'transparent',
                    color: redesignText.body,
                    fontFamily: 'inherit',
                    fontSize: '12.5px',
                    cursor: fieldLocked ? 'not-allowed' : 'pointer',
                  }}
                >
                  {question}
                </button>
              ))}
            </div>
          </div>
        )}
        {showTrace && (messages.length > 0 || pendingQuestion) && (
          <ol aria-label={L.exchanges} style={{ listStyle: 'none', margin: 0, padding: '6px 0 20px' }}>
            {messages.map((message) => (
              <MessageItem key={message.id} message={message} />
            ))}
            {pendingQuestion && (
              <MessageItem
                message={{
                  id: 'pending',
                  position: messages.length,
                  role: 'user',
                  content: pendingQuestion,
                  reasoning_summary: null,
                  llm_call_id: null,
                  model_name: null,
                  cost_usd: null,
                  created_at: new Date().toISOString(),
                }}
              />
            )}
          </ol>
        )}
        {sending && (
          <div
            role="status"
            data-testid="discussion-pending"
            style={{ margin: '-14px 20px 20px', display: 'flex', alignItems: 'center', gap: 9, ...monoCaps(10, '0.06em', redesignText.body) }}
          >
            <span aria-hidden="true" className={PULSE} style={{ width: 6, height: 6, borderRadius: 99, background: redesignAccent.base }} />
            {L.answering(pendingModel)}
          </div>
        )}
        {turnError === 'model' && !sending && (
          <div
            role="alert"
            data-testid="discussion-error"
            style={{
              margin: '-8px 20px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 5,
              paddingTop: 11,
              borderTop: `1px solid ${redesignHairline.standard}`,
            }}
          >
            <span style={monoCaps(10, '0.06em', redesignState.error)}>{L.errorTitle}</span>
            <span style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>{L.errorText}</span>
          </div>
        )}
      </div>

      {showTrace && (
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
          {budgetBlocked && budgetQuota !== null && <BudgetReachedNotice quota={budgetQuota} />}
          {budgetBlocked && budgetQuota === null && (
            <span role="status" style={monoCaps(10, '0.06em', redesignState.pending)}>
              BUDGET MENSUEL ATTEINT · 100 %
            </span>
          )}
          {full && !budgetBlocked && (
            <div role="status" data-testid="discussion-full" style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <span style={monoCaps(10, '0.06em', redesignText.body)}>{L.fullTitle(maxMessages)}</span>
              <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{L.fullText}</span>
              <button
                type="button"
                onClick={() => void useDiscussionStore.getState().newDiscussion()}
                style={{
                  alignSelf: 'flex-start',
                  height: 32,
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 14px',
                  borderRadius: 6,
                  border: `1px solid ${redesignControl.border}`,
                  background: 'transparent',
                  color: redesignText.body,
                  fontFamily: 'inherit',
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                {L.newDiscussion}
              </button>
            </div>
          )}
          <label style={{ display: 'block' }}>
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{L.fieldLabel}</span>
            <textarea
              ref={fieldRef}
              data-testid="discussion-field"
              rows={2}
              value={draft}
              readOnly={fieldLocked}
              aria-disabled={fieldLocked || undefined}
              aria-keyshortcuts="Control+Enter"
              placeholder={placeholder}
              spellCheck={false}
              onChange={(event) => useDiscussionStore.getState().setDraft(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                  event.preventDefault()
                  event.stopPropagation()
                  send()
                }
              }}
              style={{
                display: 'block',
                width: '100%',
                boxSizing: 'border-box',
                minHeight: 58,
                resize: 'none',
                padding: '9px 12px',
                borderRadius: 6,
                border: `1px solid ${fieldLocked ? redesignHairline.strong : redesignControl.inputBorder}`,
                background: fieldLocked ? 'transparent' : redesignSurface.panel,
                color: fieldLocked ? redesignText.muted : redesignText.strong,
                fontFamily: 'inherit',
                fontSize: '13.5px',
                lineHeight: 1.5,
                caretColor: redesignAccent.base,
              }}
            />
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button
              type="button"
              data-testid="discussion-send"
              aria-disabled={!canSend || undefined}
              onClick={send}
              style={{
                height: 32,
                flex: 'none',
                display: 'flex',
                alignItems: 'center',
                gap: 9,
                padding: '0 14px',
                border: 'none',
                borderRadius: 6,
                background: fieldLocked ? redesignSurface.nodeHeader : redesignAccent.fill,
                color: fieldLocked ? redesignText.muted : '#ffffff',
                fontFamily: 'inherit',
                fontSize: '13px',
                fontWeight: 600,
                cursor: canSend ? 'pointer' : 'not-allowed',
              }}
            >
              {turnError === 'model' ? L.retry : L.send}
              <span
                style={{
                  fontFamily: redesignFont.mono,
                  fontSize: '10px',
                  fontWeight: 400,
                  letterSpacing: '0.05em',
                  color: fieldLocked ? redesignText.label : '#ffffff',
                }}
              >
                {L.shortcut}
              </span>
            </button>
            <span data-testid="discussion-cost" style={{ ...monoCaps(10, '0.05em'), lineHeight: 1.5, whiteSpace: 'normal' }}>
              {costLine}
              <br />
              <span data-testid="discussion-count">{L.messages(Math.min(messageCount, maxMessages), maxMessages)}</span>
            </span>
          </div>
        </div>
      )}
    </aside>
  )
}
