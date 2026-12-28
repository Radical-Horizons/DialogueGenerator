/**
 * Tiroir « Demander » (story 20.22, board `Discussion`, état `gdd`) : une question au GDD ou sur
 * l'outil, ouverte depuis la palette. Ordre du board : en-tête (genre, question, sujet · extraits ·
 * modèle) → extraits envoyés au modèle → échanges (puces SOURCES) → champ. Aucun appel au modèle
 * avant Envoyer ou CTRL+↵ ; la conversation naît au premier envoi (`askStore`). Cadre, messages et champ partagés avec la Discussion (`discussionParts`).
 */
import { useEffect, useRef, type RefObject } from 'react'
import { Link } from 'react-router-dom'
import type { AIConversationSource } from '../../../api/aiConversations'
import { ASK_DEFAULT_MAX_MESSAGES, askMessageCount, useAskStore } from '../../../store/askStore'
import { redesignAccent, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { monoCaps } from '../shell/contextDrawerStyles'
import { RetryNotice } from '../../shared/RetryNotice'
import { useHelpLinkState } from '../../../hooks/useOpenHelp'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import { ASK_DRAWER_ID, ASK_LABELS as A, extractsLabel, foundLabel, sourceHref } from './askLabels'
import { DISCUSSION_LABELS as L, eurosEstimateLabel, tokensEstimateLabel } from './discussionLabels'
import {
  DrawerBody,
  DrawerFrame,
  DrawerHeader,
  LockSection,
  MessageList,
  QuestionComposer,
  TurnStatus,
  type LockTexts,
} from './discussionParts'
import { useModelLabel } from './useModelLabel'
import { useHeldFailure } from '../../../hooks/useHeldFailure'

export interface AskDrawerProps {
  onClose: () => void
  /** Reste de la page, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

const LOCK_TEXTS: LockTexts = { lock: A.readerLock, text: A.readerText, hint: A.readerHint, foot: A.lockedFoot }

function ExtractList({ mode, sources, screenLabel }: { mode: 'gdd' | 'ui'; sources: readonly AIConversationSource[]; screenLabel: string | null }) {
  const labels = A[mode]
  const helpState = useHelpLinkState()
  return (
    <section
      aria-label={A.extractsAria}
      data-testid="ask-extracts"
      style={{
        padding: '14px 20px',
        borderBottom: `1px solid ${redesignHairline.standard}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 7,
      }}
    >
      <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{extractsLabel(mode, sources.length)}</span>
      {mode === 'ui' && screenLabel && (
        <span data-testid="ask-screen" style={monoCaps(10, '0.06em')}>
          {A.screen} · {screenLabel.toUpperCase()}
        </span>
      )}
      {sources.length === 0 ? (
        <p style={{ margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}>{labels.nothingFound}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {sources.map((source) => {
            const href = sourceHref(source)
            return (
              <li key={source.key} style={{ display: 'flex', alignItems: 'baseline', gap: 9, padding: '5px 0' }}>
                {href ? (
                  <Link to={href} state={source.kind === 'guide' ? helpState : undefined} style={{ fontSize: '13.5px', color: redesignAccent.text, textDecoration: 'none', overflowWrap: 'anywhere' }}>
                    {source.name}
                  </Link>
                ) : (
                  <span style={{ fontSize: '13.5px', color: redesignText.body }}>{source.name}</span>
                )}
                {source.category_label && (
                  <span style={monoCaps(10, '0.06em', redesignText.muted)}>{source.category_label.toUpperCase()}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

export function AskDrawer({ onClose, inertRootRef }: AskDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  // La palette avait le focus : à la fermeture, il revient à l'élément qui l'avait ouverte.
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef })

  const mode = useAskStore((s) => s.mode)
  const lock = useAskStore((s) => s.lock)
  const preview = useAskStore((s) => s.preview)
  const previewState = useAskStore((s) => s.previewState)
  const conversation = useAskStore((s) => s.conversation)
  const draft = useAskStore((s) => s.draft)
  const pendingQuestion = useAskStore((s) => s.pendingQuestion)
  const sending = useAskStore((s) => s.sending)
  const turnError = useAskStore((s) => s.turnError)
  const full = useAskStore((s) => s.full)
  const budgetBlocked = useAskStore((s) => s.budgetBlocked)
  const budgetQuota = useAskStore((s) => s.budgetQuota)
  const estimate = useAskStore((s) => s.estimate)
  const messageCount = useAskStore(askMessageCount)

  const labels = A[mode]
  const generation = conversation?.generation ?? preview?.generation ?? null
  const sources = generation?.sources ?? []
  const maxMessages = conversation?.max_messages ?? preview?.maxMessages ?? ASK_DEFAULT_MAX_MESSAGES
  const messages = conversation?.messages ?? []
  const modelLabel = useModelLabel(conversation?.model_name ?? estimate?.model_name)
  const title = conversation?.title ?? (draft.trim() || pendingQuestion || labels.fieldLabel)

  const held = useHeldFailure(previewState === 'error' ? A.previewFailed : null, previewState === 'loading', mode)
  const failed = !lock && !conversation && held !== null
  const loading = !lock && !generation && previewState === 'loading' && !failed
  const showExtracts = !lock && generation !== null && !failed
  const firstTurn = showExtracts && messages.length === 0 && !pendingQuestion
  const fieldLocked = sending || full || budgetBlocked
  const canSend = !lock && !fieldLocked && draft.trim().length > 0 && (conversation !== null || previewState === 'ready')

  useEffect(() => {
    if (!lock) fieldRef.current?.focus()
    // Une fois, à l'ouverture : la question tapée dans la palette est prête à partir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const send = () => {
    if (!canSend) return
    void useAskStore.getState().send()
  }
  const newQuestion = () => {
    useAskStore.getState().newQuestion()
    fieldRef.current?.focus()
  }

  let costLine: string
  if (sending) costLine = L.lockedDuringTurn
  else if (budgetBlocked) costLine = L.blocked
  else if (full) costLine = L.noNewTurn
  else if (failed) costLine = A.previewFailedCost
  else if (!draft.trim()) costLine = A.typeQuestion
  else if (estimate)
    costLine = `${tokensEstimateLabel(estimate.prompt_tokens + estimate.completion_tokens)} · ${eurosEstimateLabel(estimate.estimated_cost_eur)}`
  else costLine = L.estimating

  const placeholder = budgetBlocked
    ? L.placeholderBudget
    : full
      ? L.placeholderFull
      : sending
        ? ''
        : conversation
          ? labels.placeholder
          : labels.placeholderFirst

  const subline = lock
    ? null
    : [labels.subject, generation ? foundLabel(mode, sources.length) : null, modelLabel].filter(Boolean).join(' · ')

  return (
    <DrawerFrame panelRef={panelRef} id={ASK_DRAWER_ID} label={labels.drawerAria} testId="scene-ask-drawer">
      <DrawerHeader
        kind={labels.kind}
        title={title}
        onClose={onClose}
        onNew={conversation && !lock ? newQuestion : undefined}
        newLabel={A.newQuestion}
        newDisabled={sending}
        newTestId="ask-new"
        subline={
          subline ? (
            <span data-testid="ask-subline" style={{ ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }}>
              {subline}
            </span>
          ) : null
        }
      />

      <DrawerBody>
        {lock && <LockSection texts={LOCK_TEXTS} testId="ask-lock" />}
        {loading && (
          <p role="status" style={{ margin: 20, ...monoCaps(10, '0.06em') }}>
            {A.loading}
          </p>
        )}
        {failed && (
          <RetryNotice
            testId="ask-preview-error"
            message={A.previewFailed}
            onRetry={() => void useAskStore.getState().refreshPreview()}
            busy={previewState === 'loading'}
            style={{ margin: 20 }}
          />
        )}
        {showExtracts && <ExtractList mode={mode} sources={sources} screenLabel={generation?.screen_label ?? null} />}
        {firstTurn && (
          <p data-testid="ask-empty" style={{ margin: 0, padding: 20, fontSize: '13.5px', lineHeight: 1.55, color: redesignText.secondary }}>
            {labels.empty}
          </p>
        )}
        {!lock && (
          <MessageList messages={messages} pendingQuestion={pendingQuestion} testIdPrefix="ask" hrefOf={sourceHref} />
        )}
        <TurnStatus sending={sending} error={turnError} modelLabel={modelLabel} testIdPrefix="ask" />
      </DrawerBody>

      {!lock && (
        <QuestionComposer
          fieldRef={fieldRef}
          testIdPrefix="ask"
          draft={draft}
          onDraft={(text) => useAskStore.getState().setDraft(text)}
          onSend={send}
          fieldLocked={fieldLocked}
          canSend={canSend}
          fieldLabel={labels.fieldLabel}
          placeholder={placeholder}
          costLine={costLine}
          countLine={L.messages(Math.min(messageCount, maxMessages), maxMessages)}
          retry={turnError !== null}
          budgetBlocked={budgetBlocked}
          budgetQuota={budgetQuota}
          full={full}
          maxMessages={maxMessages}
          fullText={A.fullText}
          onNew={newQuestion}
          newLabel={A.newQuestion}
        />
      )}
    </DrawerFrame>
  )
}
