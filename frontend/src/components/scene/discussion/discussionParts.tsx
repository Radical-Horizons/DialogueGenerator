/**
 * Morceaux communs des tiroirs de conversation (board `Discussion`) : cadre, en-tête, verrou,
 * messages (puces SOURCES), état du tour et champ. La Discussion d'une réplique (story 20.21) et
 * « Demander » (story 20.22) les partagent ; chacune garde son store et sa logique.
 */
import type { CSSProperties, ReactNode, RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { AIConversationMessage, AIConversationSource } from '../../../api/aiConversations'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { CONTEXT_DRAWER_WIDTH, DRAWER_SHADOW, monoCaps } from '../shell/contextDrawerStyles'
import { DISCUSSION_LABELS as L, RAISED, dollarsLabel, messageTimeLabel } from './discussionLabels'
import { useModelLabel } from './useModelLabel'
import { theme } from '../../../theme'

const PULSE = 'dg-discussion-pulse'

export function DrawerFrame({
  panelRef,
  id,
  label,
  testId,
  children,
}: {
  panelRef: RefObject<HTMLElement>
  id: string
  label: string
  testId: string
  children: ReactNode
}) {
  return (
    <aside
      ref={panelRef}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      aria-keyshortcuts="Escape"
      tabIndex={-1}
      data-testid={testId}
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
      {children}
    </aside>
  )
}

export function DrawerHeader({
  kind,
  title,
  subline,
  onClose,
  onNew,
  newLabel,
  newDisabled,
  newTestId,
}: {
  kind: string
  title: string
  subline?: ReactNode
  onClose: () => void
  /** « Nouvelle discussion » / « Nouvelle question », absent si non fourni. */
  onNew?: () => void
  newLabel?: string
  newDisabled?: boolean
  newTestId?: string
}) {
  return (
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
        <span style={monoCaps(10, '0.12em', redesignText.secondary)}>{kind}</span>
        <span style={{ flex: 1 }} />
        {onNew && (
          <button
            type="button"
            data-testid={newTestId}
            disabled={newDisabled}
            onClick={onNew}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              fontFamily: redesignFont.sans,
              fontSize: '12px',
              color: redesignText.secondary,
              cursor: newDisabled ? 'not-allowed' : 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {newLabel}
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
      <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 500, lineHeight: 1.3, color: redesignText.strong, overflowWrap: 'anywhere' }}>
        {title}
      </h2>
      {subline}
    </div>
  )
}

/** Corps défilant du tiroir (fondu en bas). */
export function DrawerBody({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        flex: 1,
        minHeight: 0,
        overflowY: 'auto',
        WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 20px), transparent 100%)',
        maskImage: 'linear-gradient(to bottom, #000 calc(100% - 20px), transparent 100%)',
      }}
    >
      {children}
    </div>
  )
}

export interface LockTexts {
  lock: string
  text: string
  hint: string
  /** Lien de connexion (invité seulement). */
  link?: string
  foot: string
}

export function LockSection({ texts, testId }: { texts: LockTexts; testId: string }) {
  return (
    <>
      <section
        role="note"
        data-testid={testId}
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
          <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{texts.lock}</span>
        </span>
        <span style={{ fontSize: '13.5px', lineHeight: 1.55, color: redesignText.body }}>{texts.text}</span>
        <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{texts.hint}</span>
        {texts.link && (
          <Link to="/login" style={{ alignSelf: 'flex-start', fontSize: '12.5px', color: redesignAccent.text, textDecoration: 'none' }}>
            {texts.link}
          </Link>
        )}
      </section>
      <p style={{ margin: '0 20px', fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{texts.foot}</p>
    </>
  )
}

/** Puce d'une source : lien (nom + catégorie). */
const sourceChipStyle: CSSProperties = {
  height: 24,
  boxSizing: 'border-box',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 7,
  padding: '0 9px',
  borderRadius: 99,
  border: `1px solid ${redesignHairline.chip}`,
  fontSize: '12px',
  color: redesignAccent.text,
  textDecoration: 'none',
  maxWidth: '100%',
}

/** Rangée « SOURCES » d'une réponse ; rien sans source citée. */
export function SourceChips({
  sources,
  hrefOf,
  testId,
}: {
  sources: readonly AIConversationSource[]
  hrefOf: (source: AIConversationSource) => string | null
  testId: string
}) {
  if (sources.length === 0) return null
  return (
    <span data-testid={testId} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5 }}>
      <span style={monoCaps(10, '0.06em', redesignText.label)}>SOURCES</span>
      {sources.map((source) => {
        const href = hrefOf(source)
        const content = (
          <>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{source.name}</span>
            {source.category_label && (
              <span style={monoCaps(10, '0.06em', redesignText.muted)}>{source.category_label.toUpperCase()}</span>
            )}
          </>
        )
        return href ? (
          <Link key={source.key} to={href} style={sourceChipStyle}>
            {content}
          </Link>
        ) : (
          <span key={source.key} style={sourceChipStyle}>
            {content}
          </span>
        )
      })}
    </span>
  )
}

export function MessageItem({
  message,
  testIdPrefix,
  hrefOf,
}: {
  message: AIConversationMessage
  testIdPrefix: string
  /** Lien d'une source citée ; sans lui, pas de rangée SOURCES. */
  hrefOf?: (source: AIConversationSource) => string | null
}) {
  const modelLabel = useModelLabel(message.model_name)
  const mine = message.role === 'user'
  const time = messageTimeLabel(message.created_at)
  const meta = mine || message.cost_usd === null ? time : `${time} · ${dollarsLabel(message.cost_usd)}`
  return (
    <li
      data-testid={mine ? `${testIdPrefix}-question` : `${testIdPrefix}-answer`}
      style={{ padding: '11px 20px 3px', display: 'flex', flexDirection: 'column', gap: 5 }}
    >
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
        <>
          {message.content
            .split(/\n{2,}/)
            .filter((paragraph) => paragraph.trim())
            .map((paragraph, index) => (
              <p key={index} style={{ margin: '0 0 5px', fontSize: '13.5px', lineHeight: 1.55, color: redesignText.body, whiteSpace: 'pre-wrap' }}>
                {paragraph}
              </p>
            ))}
          {hrefOf && <SourceChips sources={message.sources ?? []} hrefOf={hrefOf} testId={`${testIdPrefix}-sources`} />}
        </>
      )}
    </li>
  )
}

/** Échanges, puis la question partie tant que le modèle répond. */
export function MessageList({
  messages,
  pendingQuestion,
  testIdPrefix,
  hrefOf,
}: {
  messages: readonly AIConversationMessage[]
  pendingQuestion: string | null
  testIdPrefix: string
  hrefOf?: (source: AIConversationSource) => string | null
}) {
  if (messages.length === 0 && !pendingQuestion) return null
  return (
    <ol aria-label={L.exchanges} style={{ listStyle: 'none', margin: 0, padding: '6px 0 20px' }}>
      {messages.map((message) => (
        <MessageItem key={message.id} message={message} testIdPrefix={testIdPrefix} hrefOf={hrefOf} />
      ))}
      {pendingQuestion && (
        <MessageItem
          testIdPrefix={testIdPrefix}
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
  )
}

/** « GPT-6.2 SOL RÉPOND… » pendant le tour, puis l'échec réessayable. */
export function TurnStatus({
  sending,
  failed,
  modelLabel,
  testIdPrefix,
}: {
  sending: boolean
  failed: boolean
  modelLabel: string
  testIdPrefix: string
}) {
  return (
    <>
      {sending && (
        <div
          role="status"
          data-testid={`${testIdPrefix}-pending`}
          style={{ margin: '-14px 20px 20px', display: 'flex', alignItems: 'center', gap: 9, ...monoCaps(10, '0.06em', redesignText.body) }}
        >
          <span aria-hidden="true" className={PULSE} style={{ width: 6, height: 6, borderRadius: 99, background: redesignAccent.base }} />
          {L.answering(modelLabel)}
        </div>
      )}
      {failed && !sending && (
        <div
          role="alert"
          data-testid={`${testIdPrefix}-error`}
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
    </>
  )
}

export interface QuestionComposerProps {
  fieldRef: RefObject<HTMLTextAreaElement>
  testIdPrefix: string
  draft: string
  onDraft: (text: string) => void
  onSend: () => void
  fieldLocked: boolean
  canSend: boolean
  fieldLabel: string
  placeholder: string
  /** Première ligne mono : estimation, ou pourquoi rien ne part. */
  costLine: string
  countLine: string
  retry: boolean
  budgetBlocked: boolean
  budgetQuota: number | null
  full: boolean
  maxMessages: number
  fullText: string
  onNew: () => void
  newLabel: string
}

/** Pied du tiroir : budget, limite, champ (CTRL+↵), Envoyer et coût. */
export function QuestionComposer({
  fieldRef,
  testIdPrefix,
  draft,
  onDraft,
  onSend,
  fieldLocked,
  canSend,
  fieldLabel,
  placeholder,
  costLine,
  countLine,
  retry,
  budgetBlocked,
  budgetQuota,
  full,
  maxMessages,
  fullText,
  onNew,
  newLabel,
}: QuestionComposerProps) {
  return (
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
        <div role="status" data-testid={`${testIdPrefix}-full`} style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span style={monoCaps(10, '0.06em', redesignText.body)}>{L.fullTitle(maxMessages)}</span>
          <span style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{fullText}</span>
          <button
            type="button"
            onClick={onNew}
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
            {newLabel}
          </button>
        </div>
      )}
      <label style={{ display: 'block' }}>
        <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{fieldLabel}</span>
        <textarea
          ref={fieldRef}
          data-testid={`${testIdPrefix}-field`}
          rows={2}
          value={draft}
          readOnly={fieldLocked}
          aria-disabled={fieldLocked || undefined}
          aria-keyshortcuts="Control+Enter"
          placeholder={placeholder}
          spellCheck={false}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              onSend()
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
          data-testid={`${testIdPrefix}-send`}
          aria-disabled={!canSend || undefined}
          onClick={() => {
            if (canSend) onSend()
          }}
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
            color: fieldLocked ? redesignText.muted : theme.button.primary.color,
            fontFamily: 'inherit',
            fontSize: '13px',
            fontWeight: 600,
            cursor: canSend ? 'pointer' : 'not-allowed',
          }}
        >
          {retry ? L.retry : L.send}
          <span
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              fontWeight: 400,
              letterSpacing: '0.05em',
              color: fieldLocked ? redesignText.label : theme.button.primary.color,
            }}
          >
            {L.shortcut}
          </span>
        </button>
        <span data-testid={`${testIdPrefix}-cost`} style={{ ...monoCaps(10, '0.05em'), lineHeight: 1.5, whiteSpace: 'normal' }}>
          {costLine}
          <br />
          <span data-testid={`${testIdPrefix}-count`}>{countLine}</span>
        </span>
      </div>
    </div>
  )
}
