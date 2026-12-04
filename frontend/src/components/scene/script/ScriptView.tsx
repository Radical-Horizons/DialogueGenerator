/**
 * Vue Script d'une scène (story 20.6, lot A ; boards `Main` et `Etats`) : le chemin suivi
 * depuis l'ouverture, bloc par bloc, et le fil à droite. Lecture de `document.nodes` ; le
 * chemin vit dans `scriptPathStore`. Fil d'Ariane et « FIL ▾ » partent dans la barre de vue.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useGraphStore } from '../../../store/graphStore'
import { useAuthStore } from '../../../store/authStore'
import { useScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { useSceneSheet } from '../../../hooks/useSceneSheet'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import {
  redesignAccent,
  redesignHairline,
  redesignText,
} from '../../../theme/redesignTokens'
import {
  followStep,
  groupThousands,
  pad2,
  resolveScriptPath,
  scriptCounters,
  type ScriptOutcome,
} from '../../../utils/scriptPath'
import type { SceneTier } from '../shell/useSceneBinderLayout'
import { ScriptBlock } from './ScriptBlock'
import { LockIcon, ScriptSlot } from './ScriptSlot'
import {
  ScriptThreadAside,
  ScriptThreadButton,
  ScriptThreadPopover,
  type ThreadEntry,
} from './ScriptThread'
import { monoText, speakerColor, writeContinuation, writeOpening } from './scriptModel'

export interface ScriptViewProps {
  sceneId: string
  /** Le store tient-il déjà le document de cette scène ? */
  loaded: boolean
  /** Répliques annoncées par le classeur, pour « CHARGEMENT · n RÉPLIQUES ». */
  replyCount: number | null
  tier: SceneTier
  /** Emplacement du fil d'Ariane dans la barre de vue. */
  crumbSlot: HTMLElement | null
  /** Emplacement de « FIL ▾ » dans la barre de vue. */
  threadSlot: HTMLElement | null
}

const scrollerStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  overflowY: 'auto',
  position: 'relative',
  WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 34px)',
  maskImage: 'linear-gradient(to bottom, transparent 0, #000 34px)',
}

const columnStyle: CSSProperties = {
  maxWidth: 680,
  boxSizing: 'border-box',
  margin: '0 auto',
  padding: '34px 20px 240px',
}

function scrollIntoView(element: HTMLElement | null | undefined) {
  if (element && typeof element.scrollIntoView === 'function') {
    element.scrollIntoView({ block: 'start', behavior: 'smooth' })
  }
}

export function ScriptView(props: ScriptViewProps) {
  const isLoading = useGraphStore((s) => s.isLoading)
  if (!props.loaded || isLoading) return <ScriptLoading replyCount={props.replyCount} />
  return <ScriptReadingView {...props} />
}

function ScriptLoading({ replyCount }: { replyCount: number | null }) {
  const count = typeof replyCount === 'number' ? ` · ${groupThousands(replyCount)} ${replyCount > 1 ? 'RÉPLIQUES' : 'RÉPLIQUE'}` : ''
  return (
    <div aria-busy="true" data-testid="script-loading" style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
      <div
        role="status"
        style={{
          height: 30,
          flex: 'none',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          gap: 9,
          padding: '0 40px',
          borderBottom: `1px solid ${redesignHairline.standard}`,
        }}
      >
        <span aria-hidden="true" style={{ width: 6, height: 6, borderRadius: 99, background: redesignAccent.base }} />
        <span style={{ ...monoText(10, '0.08em'), color: redesignText.body }}>{`CHARGEMENT${count}`}</span>
      </div>
      <div aria-hidden="true" style={{ ...columnStyle, width: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {[100, 94, 60].map((width) => (
          <span key={width} style={{ height: 1, width: `${width}%`, background: redesignHairline.strong }} />
        ))}
      </div>
    </div>
  )
}

function ScriptReadingView({ sceneId, tier, crumbSlot, threadSlot }: ScriptViewProps) {
  const nodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const savedPath = useScriptPath(sceneId)
  const setPath = useScriptPathStore((s) => s.setPath)
  const { sheet } = useSceneSheet()
  const readOnly = useSceneReadOnly()
  const isGuest = useAuthStore((s) => s.user?.role === 'guest' || !s.isAuthenticated)

  const reading = useMemo(() => resolveScriptPath(nodes, savedPath), [nodes, savedPath])
  const counters = useMemo(() => scriptCounters(nodes), [nodes])
  const playerName = (sheet.pc?.name ?? 'PJ').toUpperCase()
  const firstNpc = sheet.npcs[0]?.name ?? ''

  const blockRefs = useRef(new Map<string, HTMLElement>())
  const slotRef = useRef<HTMLDivElement>(null)
  const [pendingScroll, setPendingScroll] = useState<string | null>(null)
  useEffect(() => {
    if (!pendingScroll) return
    const element = blockRefs.current.get(pendingScroll)
    if (!element) return
    scrollIntoView(element)
    setPendingScroll(null)
  }, [pendingScroll, reading])

  const follow = useCallback(
    (stepIndex: number, choiceIndex: number, outcome?: ScriptOutcome) => {
      setPath(sceneId, followStep(reading.steps, stepIndex, choiceIndex, outcome))
    },
    [reading.steps, sceneId, setPath],
  )

  const ending = reading.ending
  const write = useCallback(() => {
    if (ending.kind !== 'slot') return
    // Le chemin affiché devient le chemin gardé : la nouvelle réplique s'y affiche.
    setPath(sceneId, reading.steps)
    const id = writeContinuation(ending)
    setPendingScroll(id)
  }, [ending, reading.steps, sceneId, setPath])

  const writeFirst = useCallback(() => {
    setPendingScroll(writeOpening(firstNpc))
  }, [firstNpc])

  const [threadOpen, setThreadOpen] = useState(false)
  const threadButtonRef = useRef<HTMLButtonElement>(null)
  const threadInline = tier === 'wide'
  useEffect(() => {
    if (threadInline) setThreadOpen(false)
  }, [threadInline])
  const closeThread = useCallback(() => setThreadOpen(false), [])

  const threadEntries = useMemo<ThreadEntry[]>(() => {
    const entries: ThreadEntry[] = reading.blocks.map((block) => {
      const choices = Array.isArray(block.node.choices) ? block.node.choices.length : 0
      return {
        key: block.node.id,
        name: block.title,
        sub: block.step
          ? `RÉPONSE ${pad2(block.step.choiceIndex + 1)} SUR ${choices}`
          : choices > 0
            ? `${choices} RÉPONSES`
            : 'AUCUNE RÉPONSE',
        open: false,
        onSelect: () => scrollIntoView(blockRefs.current.get(block.node.id)),
      }
    })
    if (ending.kind === 'slot') {
      entries.push({
        key: 'slot',
        name: 'À écrire',
        sub: `SUITE DE LA ${ending.link}`,
        open: true,
        onSelect: () => scrollIntoView(slotRef.current),
      })
    }
    return entries
  }, [reading.blocks, ending])

  const npcs = sheet.npcs
  const isEmpty = reading.blocks.length === 0

  return (
    <div data-testid="script-view" style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {crumbSlot &&
        reading.crumbs.length > 0 &&
        createPortal(
          <span
            data-testid="script-crumb"
            style={{
              ...monoText(10, '0.05em'),
              display: 'block',
              minWidth: 0,
              color: redesignText.label,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {reading.crumbs.join(' › ')}
          </span>,
          crumbSlot,
        )}
      {threadSlot &&
        !threadInline &&
        !isEmpty &&
        createPortal(
          <ScriptThreadButton open={threadOpen} onToggle={() => setThreadOpen((open) => !open)} buttonRef={threadButtonRef} />,
          threadSlot,
        )}
      {readOnly && (
        <div
          role="note"
          style={{
            height: 30,
            flex: 'none',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            gap: 9,
            padding: '0 18px',
            borderBottom: `1px solid ${redesignHairline.standard}`,
          }}
        >
          <LockIcon color={redesignText.secondary} />
          <span style={{ ...monoText(10, '0.1em'), color: redesignText.secondary }}>
            {isGuest ? 'LECTURE SEULE · MODE INVITÉ' : 'LECTURE SEULE'}
          </span>
          {isGuest && (
            <>
              <span aria-hidden="true" style={{ color: redesignText.label }}>
                —
              </span>
              <Link to="/login" style={{ fontSize: '12.5px', color: redesignAccent.text, textDecoration: 'none' }}>
                Se connecter pour écrire
              </Link>
            </>
          )}
        </div>
      )}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', position: 'relative' }}>
        <div data-testid="script-scroller" style={scrollerStyle}>
          <div style={columnStyle}>
            {isEmpty ? (
              <ScriptSlot
                label="Première réplique à écrire"
                linkText="PREMIÈRE RÉPLIQUE — À ÉCRIRE"
                sideLabel="OUVERTURE"
                speaker={firstNpc}
                speakerColor={speakerColor(firstNpc, npcs)}
                readOnly={readOnly}
                onWrite={writeFirst}
              />
            ) : (
              reading.blocks.map((block) => (
                <ScriptBlock
                  key={block.node.id}
                  block={block}
                  speakerColor={speakerColor(block.node.speaker, npcs)}
                  playerName={playerName}
                  onFollow={follow}
                  articleRef={(element) => {
                    if (element) blockRefs.current.set(block.node.id, element)
                    else blockRefs.current.delete(block.node.id)
                  }}
                />
              ))
            )}
            {ending.kind === 'slot' && (
              <div ref={slotRef} style={{ scrollMarginTop: 34 }}>
                <ScriptSlot
                  label="Suite à écrire"
                  linkText={`SUITE DE LA ${ending.link} — À ÉCRIRE`}
                  sideLabel={`SUITE DE LA ${ending.link}`}
                  speaker={ending.speaker}
                  speakerColor={speakerColor(ending.speaker, npcs)}
                  readOnly={readOnly}
                  onWrite={write}
                />
              </div>
            )}
            {ending.kind === 'return' && (
              <p style={{ margin: 0, padding: '14px 0' }}>
                <button
                  type="button"
                  data-testid="script-return"
                  onClick={() => scrollIntoView(blockRefs.current.get(ending.targetId))}
                  style={{
                    ...monoText(),
                    border: 'none',
                    background: 'transparent',
                    padding: 0,
                    color: redesignText.label,
                    cursor: 'pointer',
                    textAlign: 'left',
                  }}
                >
                  {`→ ${ending.title}`}
                </button>
              </p>
            )}
          </div>
        </div>
        {threadInline && !isEmpty && <ScriptThreadAside entries={threadEntries} counters={counters} />}
        {!threadInline && threadOpen && !isEmpty && (
          <ScriptThreadPopover
            entries={threadEntries}
            counters={counters}
            onClose={closeThread}
            returnFocusRef={threadButtonRef}
          />
        )}
      </div>
    </div>
  )
}
