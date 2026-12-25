/**
 * Tiroir « Versions de la scène » (story 10.5, board `Versions`, états `scene` à `entree`) : versions
 * de la scène entière, de la plus récente à la plus ancienne, ce qui a changé depuis celle choisie,
 * « Nommer… » (↵ ou sortie du champ) et « Restaurer cette version » (une étape d'annulation, puis
 * l'enregistrement ordinaire). Invité ou lecteur : tout se lit, rien ne s'écrit.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../store/graphStore'
import { comparableScene, comparableVersion } from '../../../store/slices/persistenceSlice'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import { restoreSceneVersionInScene } from '../../../store/utils/restoreSceneVersion'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
} from '../../../theme/redesignTokens'
import type { SceneVersionItem, SceneVersionResponse } from '../../../types/sceneVersions'
import { getErrorMessage } from '../../../types/errors'
import { versionTime } from '../../../utils/editJournalModel'
import { diffSceneVersion, type ModifiedReply, type SceneVersionDiff } from '../../../utils/sceneVersionDiff'
import { scriptNodeTitle, type ScriptNode } from '../../../utils/scriptPath'
import { DialogueLineText } from '../../shared/DialogueLineText'
import { LineDiff, LineDiffLegend } from '../../shared/LineDiff'
import { DrawerFrame, DrawerHeader } from '../discussion/discussionParts'
import { focusSceneFallback } from '../focusSceneFallback'
import { monoCaps } from '../shell/contextDrawerStyles'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import {
  CHANGE_PART_LABELS,
  changesSinceLabel,
  restoredMessage,
  SCENE_VERSIONS_DRAWER_ID,
  SCENE_VERSIONS_LABELS as L,
  sceneVersionDay,
  sceneVersionLabel,
  sceneVersionMeta,
} from './sceneVersionsLabels'
import { useSceneVersionContent, useSceneVersionList } from './useSceneVersions'

/** Limite du serveur (`VERSION_NAME_MAX_LENGTH`). */
const NAME_MAX_LENGTH = 120
const SECTION_RULE = `1px solid ${redesignHairline.standard}`
const CHANGES_FADE = 'linear-gradient(to bottom, #000 calc(100% - 34px), transparent 100%)'

const statusStyle: CSSProperties = { margin: 0, padding: '14px 20px', ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }
const noteStyle: CSSProperties = { margin: 0, fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }
const errorStyle: CSSProperties = { margin: 0, fontSize: '12px', lineHeight: 1.45, color: redesignState.error }
const buttonStyle: CSSProperties = {
  height: 32,
  flex: 'none',
  display: 'flex',
  alignItems: 'center',
  padding: '0 14px',
  borderRadius: 6,
  background: 'transparent',
  fontFamily: 'inherit',
  fontSize: '13px',
}

function VersionRow({
  label,
  meta,
  time,
  day,
  current = false,
  named = false,
  selected,
  onPick,
}: {
  label: string
  meta: string
  time: string
  day?: string
  current?: boolean
  named?: boolean
  selected: boolean
  onPick: () => void
}) {
  const dot = current ? redesignState.ok : selected ? redesignAccent.base : redesignHairline.chip
  return (
    <li>
      {day && (
        <span data-testid="scene-history-day" style={{ display: 'block', padding: '9px 20px 5px 43px', ...monoCaps(10, '0.1em', redesignText.label) }}>
          {day}
        </span>
      )}
      <button
        type="button"
        data-testid="scene-history-row"
        data-current={current || undefined}
        aria-pressed={selected}
        onClick={onPick}
        style={{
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
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 7, minWidth: 0 }}>
            <span
              title={named ? label : undefined}
              style={{
                fontSize: '13.5px',
                fontWeight: named ? 500 : 400,
                color: selected || current || named ? redesignText.strong : redesignText.body,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {label}
            </span>
            {current && <span style={monoCaps(10, '0.08em', redesignState.ok)}>{L.currentMark}</span>}
          </span>
          <span data-testid="scene-history-row-meta" style={{ ...monoCaps(10, '0.05em'), whiteSpace: 'normal' }}>
            {meta}
          </span>
        </span>
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10.5px',
            lineHeight: '18px',
            color: selected ? redesignText.strong : redesignText.muted,
          }}
        >
          {time}
        </span>
      </button>
    </li>
  )
}

/** Début de la réplique, sans les astérisques de narration. */
const extract = (line: string | undefined) => (line ?? '').replace(/\*/g, '').replace(/\s+/g, ' ').trim()

const detailStyle: CSSProperties = {
  margin: '5px 20px 9px 43px',
  paddingLeft: 12,
  borderLeft: `1px solid ${redesignHairline.strong}`,
  display: 'flex',
  flexDirection: 'column',
  gap: 7,
}
const serifStyle: CSSProperties = {
  fontFamily: redesignFont.serif,
  fontSize: '15px',
  lineHeight: 1.5,
  color: redesignText.dialogue,
  overflowWrap: 'anywhere',
}

function ReplyDetail({ reply }: { reply: ModifiedReply }) {
  return (
    <div data-testid="scene-history-detail" style={detailStyle}>
      <LineDiffLegend />
      {reply.lineChange && (
        <div style={serifStyle}>
          <LineDiff before={reply.lineChange.before} after={reply.lineChange.after} />
        </div>
      )}
      {reply.details.map((detail, index) => (
        <div key={`${index}-${detail.label}`} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: '12px', color: redesignText.secondary }}>{detail.label}</span>
          {(detail.before || detail.after) && (
            <div style={{ fontSize: '13px', lineHeight: 1.5, color: redesignText.body, overflowWrap: 'anywhere' }}>
              <LineDiff before={detail.before} after={detail.after} />
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

/** Réplique ajoutée ou retirée, entière. */
function WholeReply({ node }: { node: ScriptNode }) {
  const choices = (node.choices ?? []).map((choice) => choice.text ?? '').filter((text) => text.trim())
  return (
    <div data-testid="scene-history-detail" style={{ ...detailStyle, userSelect: 'text' }}>
      <div style={serifStyle}>
        <DialogueLineText text={node.line ?? ''} />
      </div>
      {choices.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>
          {choices.map((choice, index) => (
            <li key={index}>{choice}</li>
          ))}
        </ol>
      )}
    </div>
  )
}

interface ChangeItem {
  id: string
  sign: string | null
  title: string
  line: string
  what: string
  detail: JSX.Element
}

function ChangeGroup({ title, items }: { title: string; items: ChangeItem[] }) {
  const [openId, setOpenId] = useState<string | null>(null)
  if (items.length === 0) return null
  return (
    <section aria-label={title} data-testid="scene-history-group">
      <span style={{ display: 'block', padding: '7px 20px 3px', ...monoCaps(10, '0.08em', redesignText.label) }}>{title}</span>
      {items.map((item) => {
        const open = openId === item.id
        return (
          <div key={item.id}>
            <button
              type="button"
              data-testid="scene-history-change"
              aria-expanded={open}
              onClick={() => setOpenId(open ? null : item.id)}
              style={{
                width: '100%',
                minHeight: 28,
                display: 'grid',
                gridTemplateColumns: '9px minmax(0, 1fr) auto',
                columnGap: 14,
                alignItems: 'baseline',
                padding: '5px 20px',
                border: 'none',
                background: 'transparent',
                textAlign: 'left',
                fontFamily: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
              }}
            >
              <span aria-hidden="true" style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.secondary }}>
                {item.sign ?? (open ? '▾' : '▸')}
              </span>
              <span
                style={{
                  minWidth: 0,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  fontSize: '13px',
                  color: redesignText.body,
                }}
              >
                {item.title}
                {item.line && (
                  <span style={{ marginLeft: 9, fontFamily: redesignFont.serif, fontSize: '14.5px', color: redesignText.secondary }}>
                    {item.line}
                  </span>
                )}
              </span>
              <span style={monoCaps(10, '0.04em')}>{item.what}</span>
            </button>
            {open && item.detail}
          </div>
        )
      })}
    </section>
  )
}

const wholeItem = (sign: string) => (node: ScriptNode): ChangeItem => ({
  id: node.id,
  sign,
  title: scriptNodeTitle(node),
  line: extract(node.line),
  what: '',
  detail: <WholeReply node={node} />,
})

const modifiedItem = (reply: ModifiedReply): ChangeItem => ({
  id: reply.id,
  sign: null,
  title: reply.title,
  line: extract(reply.line),
  what: reply.parts.map((part) => CHANGE_PART_LABELS[part]).join(' · '),
  detail: <ReplyDetail reply={reply} />,
})

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function Changes({ at, diff }: { at: string; diff: SceneVersionDiff }) {
  return (
    <>
      <div style={{ flex: 'none', padding: '14px 20px 9px', display: 'flex', flexDirection: 'column', gap: 5 }}>
        <span data-testid="scene-history-diff-title" style={{ ...monoCaps(10, '0.1em', redesignText.secondary), whiteSpace: 'normal' }}>
          {changesSinceLabel(at)}
        </span>
        <span data-testid="scene-history-summary" style={{ ...monoCaps(10, '0.04em'), whiteSpace: 'normal' }}>
          {L.summary(diff.removed.length, diff.added.length, diff.modified.length)}
        </span>
      </div>
      <div
        data-testid="scene-history-changes"
        style={{ flex: 1, minHeight: 0, overflowY: 'auto', paddingBottom: 34, WebkitMaskImage: CHANGES_FADE, maskImage: CHANGES_FADE }}
      >
        {diff.identical && <p style={{ ...noteStyle, padding: '3px 20px' }}>{L.unchanged}</p>}
        <ChangeGroup title={L.removed(diff.removed.length)} items={diff.removed.map(wholeItem('−'))} />
        <ChangeGroup title={L.added(diff.added.length)} items={diff.added.map(wholeItem('+'))} />
        <ChangeGroup title={L.modified(diff.modified.length)} items={diff.modified.map(modifiedItem)} />
        {diff.also.length > 0 && (
          <section aria-label={L.also} data-testid="scene-history-also">
            <span style={{ display: 'block', padding: '9px 20px 3px', ...monoCaps(10, '0.08em', redesignText.label) }}>{L.also}</span>
            <span style={{ display: 'block', padding: '3px 20px 0 43px', ...noteStyle }}>{capitalized(diff.also.join(' · '))}</span>
          </section>
        )}
      </div>
    </>
  )
}

function RetryLine({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <p role="alert" style={statusStyle}>
      {label} ·{' '}
      <button
        type="button"
        onClick={onRetry}
        style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', ...monoCaps(10, '0.06em', redesignAccent.text) }}
      >
        {L.retry}
      </button>
    </p>
  )
}

function NameField({
  version,
  onCommit,
}: {
  version: SceneVersionItem
  onCommit: (name: string) => void
}) {
  const ref = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(version.name ?? '')
  const commitRef = useRef(() => {})
  commitRef.current = () => onCommit(value)
  useEffect(() => {
    const field = ref.current
    field?.focus()
    field?.select()
    // Tiroir fermé par un autre pendant la saisie : retiré du DOM, le champ ne reçoit pas de `blur`.
    return () => {
      if (!field?.isConnected) commitRef.current()
    }
  }, [])
  return (
    <>
      <input
        ref={ref}
        type="text"
        data-testid="scene-history-name-field"
        aria-label={L.nameField}
        maxLength={NAME_MAX_LENGTH}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
          event.preventDefault()
          onCommit(value)
        }}
        onBlur={() => onCommit(value)}
        style={{
          height: 32,
          boxSizing: 'border-box',
          padding: '0 10px',
          borderRadius: 6,
          border: `1px solid ${redesignAccent.base}`,
          background: redesignSurface.panel,
          color: redesignText.strong,
          fontFamily: 'inherit',
          fontSize: '13px',
          outline: 'none',
        }}
      />
      <span style={monoCaps(10, '0.05em')}>{L.nameKeys}</span>
    </>
  )
}

function useVersionDiff(content: SceneVersionResponse | null): SceneVersionDiff | null {
  const nodes = useGraphStore((s) => s.nodes)
  const edges = useGraphStore((s) => s.edges)
  const scene = useGraphStore((s) => s.scene)
  const layout = useGraphStore((s) => s.layout)
  const flags = useGraphStore((s) => s.dialogueFlagBindings)
  const cycles = useGraphStore((s) => s.intentionalCycles)
  const title = useGraphStore((s) => s.document?.title)
  const before = useMemo(() => (content ? comparableVersion(content, useGraphStore.getState()) : null), [content])
  return useMemo(
    () => (before ? diffSceneVersion(before, comparableScene(useGraphStore.getState())) : null),
    // Tout ce que compare `comparableScene` : lu en bloc dans le store, suivi ici champ par champ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [before, nodes, edges, scene, layout, flags, cycles, title],
  )
}

export interface SceneVersionsDrawerProps {
  onClose: () => void
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

const CURRENT = 'current'

export function SceneVersionsDrawer({ onClose, inertRootRef }: SceneVersionsDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null,
  )
  const nameButtonRef = useRef<HTMLButtonElement>(null)
  /** Version en cours de nommage ; lue aussi par la sortie du champ, qui suit ↵ et ÉCHAP. */
  const [naming, setNaming] = useState<SceneVersionItem | null>(null)
  const namingRef = useRef<SceneVersionItem | null>(null)
  const startNaming = (version: SceneVersionItem) => {
    namingRef.current = version
    setNaming(version)
    setError(null)
  }
  const stopNaming = () => {
    namingRef.current = null
    setNaming(null)
  }
  const wasNaming = useRef(false)
  useEffect(() => {
    // Le champ parti, le focus revient à « Nommer… » s'il n'est pas allé ailleurs.
    if (!naming && wasNaming.current && (!document.activeElement || document.activeElement === document.body)) {
      nameButtonRef.current?.focus()
    }
    wasNaming.current = naming !== null
  }, [naming])

  // Après le retour du focus sur l'ouvreur, s'il est encore là (pas l'entrée d'« Actions ▾ »).
  useEffect(() => () => queueMicrotask(focusSceneFallback), [])
  useModalDrawer({
    panelRef,
    onClose: () => (namingRef.current ? stopNaming() : onClose()),
    returnFocusRef,
    inertRootRef,
  })

  const readOnly = useSceneReadOnly()
  const documentId = useGraphStore((s) => openDialogueId(s))
  const sceneTitle = useGraphStore((s) => (typeof s.document?.title === 'string' ? s.document.title.trim() : ''))
  // Même compte que le serveur (`count_replies`) : une barre de test porte dans `line` le texte de sa réponse.
  const replyCount = useGraphStore(
    (s) =>
      s.nodes.filter((node) => node.type !== 'testNode' && typeof node.data?.line === 'string' && node.data.line.trim())
        .length,
  )
  const { list, failed, retry, rename } = useSceneVersionList(documentId)
  const versions = list?.versions ?? []

  const [pickedId, setPickedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const currentSelected = pickedId === CURRENT
  const selected = currentSelected ? null : (versions.find((version) => version.id === pickedId) ?? versions[0] ?? null)
  const { content, broken, failed: contentFailed, retry: retryContent } = useSceneVersionContent(documentId, selected?.id ?? null)
  const diff = useVersionDiff(content)

  const pick = (id: string) => {
    setPickedId(id)
    setError(null)
  }

  const commitName = (value: string) => {
    const version = namingRef.current
    if (!version) return
    stopNaming()
    const name = value.trim() || null
    if (name === version.name) return
    rename(version, name).catch((reason: unknown) => setError(L.nameFailed(getErrorMessage(reason))))
  }

  const restorable = selected !== null && content !== null && diff !== null && !diff.identical && !restoring
  const restore = async () => {
    if (!restorable || !documentId || !content || !selected) return
    setRestoring(true)
    setError(null)
    try {
      if (await restoreSceneVersionInScene(documentId, content, restoredMessage(selected.at))) {
        onClose()
        return
      }
      setError(L.restoreFailed(L.restoreRefused))
    } catch (reason) {
      setError(L.restoreFailed(getErrorMessage(reason)))
    }
    setRestoring(false)
  }

  const namedCount = versions.filter((version) => version.name).length
  const subline = !list
    ? null
    : versions.length > 0
      ? L.count(versions.length, namedCount)
      : sceneTitle.toUpperCase() || null
  const hint = readOnly
    ? L.hintReadOnly
    : naming
      ? L.hintNaming
      : broken
        ? L.hintBroken
        : L.hintRestore

  return (
    <DrawerFrame panelRef={panelRef} id={SCENE_VERSIONS_DRAWER_ID} label={L.title} testId="scene-history-drawer">
      <DrawerHeader
        kind={L.kind}
        title={L.title}
        onClose={onClose}
        subline={
          subline && (
            <span data-testid="scene-history-subline" style={{ ...monoCaps(10, '0.06em'), whiteSpace: 'normal' }}>
              {subline}
            </span>
          )
        }
      />
      {!list && !failed && (
        <p role="status" style={statusStyle}>
          {L.loading}
        </p>
      )}
      {failed && <RetryLine label={L.unavailable} onRetry={retry} />}
      {list && versions.length === 0 && (
        <div data-testid="scene-history-empty" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <span style={{ fontSize: '13.5px', color: redesignText.body }}>{L.empty}</span>
          <span style={noteStyle}>{L.emptyHint}</span>
        </div>
      )}
      {list && versions.length > 0 && (
        <>
          <div style={{ flex: 'none', maxHeight: 262, overflowY: 'auto', borderBottom: SECTION_RULE }}>
            <ol aria-label={L.listLabel} data-testid="scene-history-list" style={{ listStyle: 'none', margin: 0, padding: '9px 0' }}>
              <VersionRow
                label={L.current}
                meta={[list.current?.by?.toUpperCase(), L.replies(replyCount)].filter(Boolean).join(' · ')}
                time={list.current ? versionTime(list.current.at) : ''}
                current
                selected={currentSelected}
                onPick={() => pick(CURRENT)}
              />
              {versions.map((version, index) => {
                const day = sceneVersionDay(version.at)
                const previous = index > 0 ? sceneVersionDay(versions[index - 1].at) : null
                return (
                  <VersionRow
                    key={version.id}
                    label={sceneVersionLabel(version)}
                    meta={sceneVersionMeta(version)}
                    time={versionTime(version.at)}
                    day={day !== previous ? day : undefined}
                    named={version.name !== null}
                    selected={version.id === selected?.id}
                    onPick={() => pick(version.id)}
                  />
                )
              })}
            </ol>
          </div>
          {currentSelected && (
            <p data-testid="scene-history-pick" style={{ ...noteStyle, flex: 1, padding: '14px 20px' }}>
              {L.pickOne}
            </p>
          )}
          {selected && broken && (
            <div role="alert" style={{ flex: 1, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 7 }}>
              <span style={monoCaps(10, '0.06em', redesignState.error)}>{L.broken}</span>
              <span style={noteStyle}>{L.brokenText}</span>
            </div>
          )}
          {selected && contentFailed && (
            <div style={{ flex: 1 }}>
              <RetryLine label={L.unavailableVersion} onRetry={retryContent} />
            </div>
          )}
          {selected && !broken && !contentFailed && !diff && (
            <p role="status" style={{ ...statusStyle, flex: 1 }}>
              {L.loadingVersion}
            </p>
          )}
          {selected && diff && <Changes key={selected.id} at={selected.at} diff={diff} />}
          <div style={{ flex: 'none', borderTop: SECTION_RULE, padding: '14px 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
            {readOnly && (
              <span data-testid="scene-history-read-only" style={monoCaps(10, '0.08em', redesignText.secondary)}>
                {L.readOnly}
              </span>
            )}
            {!readOnly && naming && <NameField key={naming.id} version={naming} onCommit={commitName} />}
            {!readOnly && !naming && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <button
                  type="button"
                  data-testid="scene-history-restore"
                  aria-disabled={!restorable || undefined}
                  onClick={() => void restore()}
                  style={{
                    ...buttonStyle,
                    border: `1px solid ${redesignControl.border}`,
                    color: restorable ? redesignText.body : redesignText.label,
                    cursor: restorable ? 'pointer' : 'default',
                  }}
                >
                  {restoring ? L.restoring : L.restore}
                </button>
                <button
                  ref={nameButtonRef}
                  type="button"
                  data-testid="scene-history-name"
                  aria-disabled={!selected || undefined}
                  onClick={() => {
                    if (selected) startNaming(selected)
                  }}
                  style={{
                    ...buttonStyle,
                    border: '1px solid transparent',
                    color: selected ? redesignText.secondary : redesignText.label,
                    cursor: selected ? 'pointer' : 'default',
                  }}
                >
                  {L.name}
                </button>
              </div>
            )}
            {error && (
              <p role="alert" data-testid="scene-history-error" style={errorStyle}>
                {error}
              </p>
            )}
            <p data-testid="scene-history-hint" style={{ margin: 0, fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
              {hint}
            </p>
          </div>
        </>
      )}
    </DrawerFrame>
  )
}
