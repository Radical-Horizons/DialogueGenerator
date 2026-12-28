/**
 * Tiroir Discussion (story 20.21, board `Discussion`) : demander à l'IA pourquoi elle a écrit une
 * réplique. Ordre du board : intention déclarée à la génération (story 20.23, seulement si la
 * sortie en porte une) → ce qui a été généré (diff avec la réplique actuelle) → résumé de
 * réflexion → ligne fixe de limite → échanges → champ. Aucun appel au modèle avant Envoyer ou
 * CTRL+↵ ; la conversation n'est créée qu'au premier envoi (`discussionStore`). Lecteur :
 * verrou seul, aucun appel. Cadre et en-tête des tiroirs de la scène (`SceneContextDrawer`).
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { discussionMessageCount, useDiscussionStore, DEFAULT_MAX_MESSAGES } from '../../../store/discussionStore'
import { drawerNodeId, useDrawerStore } from '../../../store/drawerStore'
import { useGraphStore } from '../../../store/graphStore'
import { isSampleScene } from '../../../utils/sampleScene'
import { useReplyOptions } from '../../../store/writeSlotStore'
import { redesignAccent, redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import type { AIConversationGeneration } from '../../../api/aiConversations'
import { LineDiff, LineDiffLegend } from '../../shared/LineDiff'
import { lineDiffCounts } from '../../../utils/wordDiff'
import { speakerColor } from '../script/scriptModel'
import { monoCaps } from '../shell/contextDrawerStyles'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import {
  DISCUSSION_DRAWER_ID,
  DISCUSSION_LABELS as L,
  RAISED,
  eurosEstimateLabel,
  generatedAtLabel,
  tokensEstimateLabel,
} from './discussionLabels'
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

export interface DiscussionDrawerProps {
  onClose: () => void
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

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

const LOCK_TEXTS: LockTexts = { lock: L.readerLock, text: L.readerText, hint: L.readerHint, foot: L.lockedFoot }
const SAMPLE_LOCK_TEXTS: LockTexts = { lock: L.sampleLock, text: L.sampleText, hint: L.sampleHint, foot: L.lockedFoot }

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
  const meta = [modelLabel, optionLabel, L.comparedToCurrent].filter(Boolean).join(' · ')
  const reasoning = generation.reasoning_summary?.trim() || null
  const intention = generation.intention?.trim() || null
  return (
    <>
      {intention && (
        <section aria-label="Intention déclarée à la génération" data-testid="discussion-intention" style={sectionStyle}>
          <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{L.intention}</span>
          <p
            style={{
              margin: 0,
              fontSize: '13.5px',
              lineHeight: 1.55,
              color: redesignText.body,
              whiteSpace: 'pre-wrap',
            }}
          >
            {intention}
          </p>
        </section>
      )}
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

export function DiscussionDrawer({ onClose, inertRootRef }: DiscussionDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  // Le déclencheur (« Pourquoi ? », palette) a le focus au premier rendu : il le reprend à la fermeture.
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef })

  const nodeId = useDrawerStore((s) => drawerNodeId(s, 'discussion'))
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

  const sample = useGraphStore((s) => isSampleScene(s.documentId))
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
  // Aperçu illisible, ou trace partie entre l'aperçu et la création (404) : le message du serveur.
  const failed = !lock && !loading && !conversation && previewError !== null
  const showTrace = !lock && generation !== null
  const firstTurn = showTrace && messages.length === 0 && !pendingQuestion
  const fieldLocked = sending || full || budgetBlocked || failed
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

  const newDiscussion = () => void useDiscussionStore.getState().newDiscussion()

  return (
    <DrawerFrame panelRef={panelRef} id={DISCUSSION_DRAWER_ID} label="Discussion sur la réplique" testId="scene-discussion-drawer">
      <DrawerHeader
        kind={L.kind}
        title={L.title}
        onClose={onClose}
        onNew={conversation && !lock ? newDiscussion : undefined}
        newLabel={L.newDiscussion}
        newDisabled={sending}
        newTestId="discussion-new"
        subline={
          subline ? (
            <span data-testid="discussion-subline" style={{ display: 'flex', alignItems: 'center', gap: 9, ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }}>
              <span
                aria-hidden="true"
                style={{ width: 7, height: 7, flex: 'none', borderRadius: 99, background: speakerColor(speaker, sheet.npcs) }}
              />
              {subline}
            </span>
          ) : null
        }
      />

      <DrawerBody>
        {lock && <LockSection texts={sample ? SAMPLE_LOCK_TEXTS : LOCK_TEXTS} testId="discussion-lock" />}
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
        {showTrace && <MessageList messages={messages} pendingQuestion={pendingQuestion} testIdPrefix="discussion" />}
        <TurnStatus sending={sending} error={turnError} modelLabel={pendingModel} testIdPrefix="discussion" />
      </DrawerBody>

      {showTrace && (
        <QuestionComposer
          fieldRef={fieldRef}
          testIdPrefix="discussion"
          draft={draft}
          onDraft={(text) => useDiscussionStore.getState().setDraft(text)}
          onSend={send}
          fieldLocked={fieldLocked}
          canSend={canSend}
          fieldLabel={L.fieldLabel}
          placeholder={placeholder}
          costLine={costLine}
          countLine={L.messages(Math.min(messageCount, maxMessages), maxMessages)}
          retry={turnError !== null}
          budgetBlocked={budgetBlocked}
          budgetQuota={budgetQuota}
          full={full}
          maxMessages={maxMessages}
          fullText={L.fullText}
          onNew={newDiscussion}
          newLabel={L.newDiscussion}
        />
      )}
    </DrawerFrame>
  )
}
