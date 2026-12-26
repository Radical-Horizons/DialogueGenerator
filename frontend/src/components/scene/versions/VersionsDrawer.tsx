/**
 * Tiroir Versions (story 20.17, board `Versions`) : les versions d'une réplique, de la plus ancienne
 * (en haut) à la version actuelle (en bas), le diff de la version choisie à la version actuelle et
 * « Restaurer cette version » (une étape d'undo, une version « Restaurée » de plus, rien n'est
 * retiré). Section « DISCUSSIONS · n » : chaque discussion de la réplique s'ouvre dans la Discussion.
 * « Voir le prompt » ouvre la même fenêtre que le menu de la carte (`NodePromptViewer`).
 * Invité ou lecture seule : tout se lit, pied « LECTURE SEULE » sans bouton. Cadre et en-tête des
 * tiroirs de conversation (`discussionParts`), ÉCHAP et focus par `useModalDrawer`.
 */
import { useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { NO_PROMPT_REASON, useNodePromptAvailability } from '../../../hooks/useNodePrompt'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useDiscussionStore } from '../../../store/discussionStore'
import { drawerNodeId, useDrawerStore } from '../../../store/drawerStore'
import { restoreLineVersion } from '../../../store/editJournal/lineVersions'
import { useEditJournalStore } from '../../../store/editJournalStore'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore } from '../../../store/graphViewStore'
import { useLLMStore } from '../../../store/llmStore'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  VERSION_KIND_LABELS,
  versionInstruction,
  versionMeta,
  versionTime,
  type VersionRow,
} from '../../../utils/editJournalModel'
import { countWords } from '../../../utils/sceneWordCount'
import { lineDiffCounts } from '../../../utils/wordDiff'
import { LineDiff, LineDiffLegend } from '../../shared/LineDiff'
import { speakerColor } from '../script/scriptModel'
import { drawerLinkStyle, monoCaps } from '../shell/contextDrawerStyles'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import { DrawerBody, DrawerFrame, DrawerHeader } from '../discussion/discussionParts'
import { messageTimeLabel } from '../discussion/discussionLabels'
import { useDiscussionAccess } from '../discussion/discussionAccess'
import { useNodeVersions, type NodeVersions } from './useNodeVersions'
import { VERSIONS_DRAWER_ID, VERSIONS_LABELS as L } from './versionsLabels'

export interface VersionsDrawerProps {
  onClose: () => void
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

const sectionRule = `1px solid ${redesignHairline.standard}`

function useModelLabeler(): (model: string | undefined) => string {
  const models = useLLMStore((s) => s.availableModels)
  return useMemo(
    () => (model: string | undefined) =>
      (models.find((m) => m.api_identifier === model)?.display_name ?? model ?? 'LE MODÈLE').toUpperCase(),
    [models],
  )
}

/** Version d'où part le diff : la choisie, ou celle d'avant quand la choisie est l'actuelle. */
function diffSource(versions: NodeVersions, selected: VersionRow): VersionRow | null {
  const current = versions.rows[versions.currentIndex]
  if (selected.id !== current.id) return selected
  for (let index = versions.currentIndex - 1; index >= 0; index -= 1) {
    if (!versions.rows[index].legacy) return versions.rows[index]
  }
  return versions.older[versions.older.length - 1] ?? null
}

function RowButton({
  row,
  current,
  selected,
  onPick,
  meta,
}: {
  row: VersionRow
  current: boolean
  selected: boolean
  onPick: () => void
  meta: string
}) {
  const instruction = row.version ? versionInstruction(row.version) : null
  const dot = current ? redesignState.ok : selected ? redesignAccent.base : redesignHairline.chip
  return (
    <button
      type="button"
      data-testid="versions-row"
      data-version-kind={row.kind}
      data-current={current || undefined}
      aria-pressed={selected}
      onClick={onPick}
      style={{
        position: 'relative',
        width: '100%',
        display: 'grid',
        gridTemplateColumns: '9px minmax(0, 1fr) auto',
        columnGap: 14,
        alignItems: 'start',
        padding: '9px 20px',
        border: 'none',
        background: selected ? redesignAccent.selectedBg : 'transparent',
        boxShadow: selected ? `inset 2px 0 0 ${redesignAccent.base}` : 'none',
        textAlign: 'left',
        fontFamily: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          width: 9,
          height: 9,
          marginTop: 4,
          boxSizing: 'border-box',
          borderRadius: 99,
          border: `1.5px solid ${dot}`,
          background: current || selected ? dot : redesignSurface.node,
        }}
      />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 7, minWidth: 0, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '13.5px', color: selected || current ? redesignText.strong : redesignText.body, whiteSpace: 'nowrap' }}>
            {current ? L.current : row.summarized ? L.olderRow : VERSION_KIND_LABELS[row.kind]}
          </span>
          {instruction && (
            <span
              data-testid="versions-row-instruction"
              style={{ fontSize: '13px', fontStyle: 'italic', color: redesignText.secondary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}
            >
              consigne « {instruction} »
            </span>
          )}
          {current && <span style={monoCaps(10, '0.08em', redesignState.ok)}>{L.currentMark}</span>}
        </span>
        <span data-testid="versions-row-meta" style={{ ...monoCaps(10, '0.05em'), whiteSpace: 'normal' }}>
          {meta}
        </span>
      </span>
      <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', lineHeight: '18px', color: selected ? redesignText.strong : redesignText.muted }}>
        {row.at ? versionTime(row.at) : ''}
      </span>
    </button>
  )
}

function PromptRow({ nodeId }: { nodeId: string }) {
  const availability = useNodePromptAvailability(nodeId)
  if (availability === 'absent') return null
  const available = availability === 'available'
  return (
    <div
      data-testid="versions-prompt"
      style={{ flex: 'none', padding: '9px 20px', borderBottom: sectionRule, display: 'flex', alignItems: 'baseline', gap: 14 }}
    >
      <button
        type="button"
        disabled={!available}
        onClick={() => useGraphViewStore.getState().openPromptViewer(nodeId)}
        style={{
          ...drawerLinkStyle,
          flex: 'none',
          minHeight: 24,
          ...(available ? {} : { color: redesignText.muted, cursor: 'default' }),
        }}
      >
        {L.prompt}
      </button>
      {!available && <span style={{ fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>{NO_PROMPT_REASON}</span>}
    </div>
  )
}

function DiscussionsSection({ nodeId }: { nodeId: string }) {
  const access = useDiscussionAccess()
  const discussions = useDiscussionStore((s) => s.discussions[nodeId])
  if (access !== 'writer' || !discussions || discussions.length === 0) return null
  return (
    <section
      aria-label={L.discussionsLabel}
      data-testid="versions-discussions"
      style={{ flex: 'none', padding: '9px 20px', borderBottom: sectionRule, display: 'flex', flexDirection: 'column', gap: 5 }}
    >
      <span style={monoCaps(10, '0.1em', redesignText.secondary)}>{L.discussions(discussions.length)}</span>
      {discussions.map((discussion) => (
        <button
          key={discussion.id}
          type="button"
          data-testid="versions-discussion"
          onClick={() => void useDiscussionStore.getState().open(nodeId, access, discussion.id)}
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 1fr) auto',
            columnGap: 9,
            rowGap: 3,
            alignItems: 'baseline',
            minHeight: 24,
            padding: 0,
            border: 'none',
            background: 'transparent',
            textAlign: 'left',
            fontFamily: 'inherit',
            cursor: 'pointer',
          }}
        >
          <span style={{ fontSize: '13px', color: redesignText.body, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            ◆ {discussion.title}
          </span>
          <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', color: redesignText.muted }}>
            {messageTimeLabel(discussion.updated_at)}
          </span>
          <span style={monoCaps(10, '0.05em')}>{L.discussionMeta(discussion.message_count)}</span>
        </button>
      ))}
    </section>
  )
}

function VersionsContent({ nodeId, versions, readOnly }: { nodeId: string; versions: NodeVersions; readOnly: boolean }) {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [olderOpen, setOlderOpen] = useState(false)
  const modelLabel = useModelLabeler()
  const current = versions.rows[versions.currentIndex]
  const all = [...versions.older, ...versions.rows]
  const selected = all.find((row) => row.id === selectedId) ?? current
  const isCurrent = selected.id === current.id
  const source = selected.legacy ? null : diffSource(versions, selected)
  const counts = useMemo(() => (source ? lineDiffCounts(source.text, versions.line) : null), [source, versions.line])

  const metaOf = (row: VersionRow, rowIsCurrent: boolean): string => {
    if (row.summarized) return `${L.olderMeta} · ${countWords(row.text)} MOTS`
    if (!row.version) return `${L.currentUnrecorded} · ${countWords(row.text)} MOTS`
    const meta = versionMeta(row.version, modelLabel)
    return rowIsCurrent ? `${VERSION_KIND_LABELS[row.kind].toUpperCase()} ${meta}` : meta
  }

  const restorable = !isCurrent && !selected.legacy && selected.text !== versions.line
  const restore = () => {
    if (!restorable) return
    if (restoreLineVersion(nodeId, { text: selected.text, at: selected.at })) setSelectedId(null)
  }
  const hint = selected.legacy ? L.hintLegacy : isCurrent ? L.hintCurrent : L.hintRestore

  return (
    <>
      <ol
        aria-label={L.listLabel}
        data-testid="versions-list"
        style={{ flex: 'none', position: 'relative', listStyle: 'none', margin: 0, padding: '9px 0', borderBottom: sectionRule }}
      >
        <span aria-hidden="true" style={{ position: 'absolute', left: 24, top: 30, bottom: 30, width: 1, background: redesignHairline.strong }} />
        {versions.older.length > 0 && (
          <li>
            <button
              type="button"
              data-testid="versions-older-toggle"
              aria-expanded={olderOpen}
              onClick={() => setOlderOpen((open) => !open)}
              style={{
                display: 'flex',
                gap: 9,
                padding: '5px 20px 5px 43px',
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                ...monoCaps(10, '0.08em', redesignText.secondary),
              }}
            >
              <span aria-hidden="true">{olderOpen ? '▾' : '▸'}</span>
              {L.older(versions.older.length)}
            </button>
          </li>
        )}
        {olderOpen &&
          versions.older.map((row) => (
            <li key={row.id}>
              <RowButton row={row} current={false} selected={row.id === selected.id} onPick={() => setSelectedId(row.id)} meta={metaOf(row, false)} />
            </li>
          ))}
        {versions.rows.map((row, index) => {
          const rowIsCurrent = index === versions.currentIndex
          return (
            <li key={row.id}>
              <RowButton
                row={row}
                current={rowIsCurrent}
                selected={row.id === selected.id}
                onPick={() => setSelectedId(rowIsCurrent ? null : row.id)}
                meta={metaOf(row, rowIsCurrent)}
              />
            </li>
          )
        })}
      </ol>

      <DiscussionsSection nodeId={nodeId} />

      <div style={{ flex: 'none', padding: '14px 20px 9px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
          <span data-testid="versions-diff-title" style={monoCaps(10, '0.1em', redesignText.secondary)}>
            {selected.legacy ? VERSION_KIND_LABELS.regeneree.toUpperCase() : source ? L.diffTitle(source.at ? versionTime(source.at) : '--:--') : L.firstVersion}
          </span>
          <span style={{ flex: 1 }} />
          {counts && (
            <span data-testid="versions-diff-counts" style={monoCaps(10, '0.04em')}>
              −{counts.removed} · <span style={{ color: redesignAccent.text }}>+{counts.added}</span> MOTS
            </span>
          )}
        </div>
        {source && <LineDiffLegend />}
      </div>

      <DrawerBody>
        <div
          data-testid="versions-diff"
          style={{
            padding: '5px 20px 14px',
            fontFamily: redesignFont.serif,
            fontSize: '16px',
            lineHeight: 1.55,
            color: redesignText.dialogue,
          }}
        >
          {selected.legacy ? (
            <p style={{ margin: 0, fontFamily: redesignFont.sans, fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
              {L.legacyText}
            </p>
          ) : source ? (
            <LineDiff before={source.text} after={versions.line} />
          ) : (
            <p style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{versions.line}</p>
          )}
        </div>
      </DrawerBody>

      <div style={{ flex: 'none', borderTop: sectionRule, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        {readOnly ? (
          <>
            <span data-testid="versions-read-only" style={monoCaps(10, '0.08em', redesignText.secondary)}>
              {L.readOnly}
            </span>
            <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>{L.readOnlyHint}</p>
          </>
        ) : (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
              <button
                type="button"
                data-testid="versions-restore"
                aria-disabled={!restorable}
                onClick={restore}
                style={{
                  height: 32,
                  flex: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  padding: '0 14px',
                  borderRadius: 6,
                  border: `1px solid ${redesignControl.border}`,
                  background: 'transparent',
                  color: restorable ? redesignText.body : redesignText.label,
                  fontFamily: 'inherit',
                  fontSize: '13px',
                  cursor: restorable ? 'pointer' : 'default',
                }}
              >
                {isCurrent ? L.inProgress : L.restore}
              </button>
              <span style={{ ...monoCaps(10, '0.05em'), lineHeight: 1.5, whiteSpace: 'normal' }}>{L.undoNote}</span>
            </div>
            <p data-testid="versions-hint" style={{ margin: 0, fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
              {hint}
            </p>
          </>
        )}
      </div>
    </>
  )
}

const statusStyle: CSSProperties = { margin: 20, ...monoCaps(10, '0.06em') }

export function VersionsDrawer({ onClose, inertRootRef }: VersionsDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  // Le déclencheur (pastille, menu de la carte, palette) a le focus au premier rendu : il le reprend.
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )
  const promptOpen = useGraphViewStore((s) => s.promptViewerNodeId !== null)
  useModalDrawer({ panelRef, onClose, returnFocusRef, inertRootRef, active: !promptOpen })

  const nodeId = useDrawerStore((s) => drawerNodeId(s, 'versions'))
  const status = useEditJournalStore((s) => s.status)
  const readOnly = useSceneReadOnly()
  const versions = useNodeVersions(nodeId)
  const nodeData = useGraphStore((s) => (nodeId ? s.nodes.find((n) => n.id === nodeId)?.data : undefined)) as
    | { speaker?: unknown; title?: unknown }
    | undefined
  const { sheet } = useSceneSheet()
  const speaker = typeof nodeData?.speaker === 'string' ? nodeData.speaker.trim() : ''
  const nodeTitle = typeof nodeData?.title === 'string' ? nodeData.title.trim() : ''
  // Même compte que la pastille : le texte non consigné n'est pas une version.
  const shownCount = versions ? versions.recorded : 0
  const subline = [speaker || null, nodeTitle || null, versions && status === 'ready' ? L.count(shownCount) : null]
    .filter(Boolean)
    .join(' · ')
    .toUpperCase()

  return (
    <DrawerFrame panelRef={panelRef} id={VERSIONS_DRAWER_ID} label={L.title} testId="scene-versions-drawer">
      <DrawerHeader
        kind={L.kind}
        title={L.title}
        onClose={onClose}
        subline={
          subline ? (
            <span data-testid="versions-subline" style={{ display: 'flex', alignItems: 'center', gap: 9, ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, flex: 'none', borderRadius: 99, background: speakerColor(speaker, sheet.npcs) }} />
              {subline}
            </span>
          ) : null
        }
      />
      {nodeId && <PromptRow nodeId={nodeId} />}
      {status === 'loading' || status === 'idle' ? (
        <p role="status" data-testid="versions-loading" style={statusStyle}>
          {L.loading}
        </p>
      ) : status === 'error' ? (
        <div role="alert" data-testid="versions-unavailable" style={{ margin: 20, display: 'flex', flexDirection: 'column', gap: 9 }}>
          <span style={{ display: 'flex', alignItems: 'baseline', whiteSpace: 'pre', ...monoCaps(10, '0.06em') }}>
            <span>
              {L.unavailable}
              {' · '}
            </span>
            <button
              type="button"
              data-testid="versions-retry"
              onClick={() => void useEditJournalStore.getState().retry()}
              style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', ...monoCaps(10, '0.06em', redesignAccent.text) }}
            >
              {L.retry}
            </button>
          </span>
          <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>{L.unavailableHint}</p>
        </div>
      ) : !versions || !nodeId ? null : versions.recorded === 0 ? (
        <>
          <p data-testid="versions-empty" style={{ margin: 20, fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
            {L.empty}
          </p>
          <DiscussionsSection nodeId={nodeId} />
        </>
      ) : (
        <VersionsContent key={nodeId} nodeId={nodeId} versions={versions} readOnly={readOnly} />
      )}
    </DrawerFrame>
  )
}

