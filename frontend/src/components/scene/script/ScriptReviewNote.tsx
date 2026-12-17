/**
 * Notes de relecture en marge du bloc du Script (story 20.14 lot B, board `Problemes`) : 252 px à
 * droite du bloc, dès 1280 px, à la hauteur du passage souligné, reliées à lui par un filet
 * pointillé. « RELECTURE — <TITRE> », commentaire, passages liés avec leur lieu, puis « ignorer »,
 * « réécrire CTRL+K » ou « corriger », « voir les autres » (passage lié suivant). Sous 1280 px, le
 * passage reste souligné et la note se lit dans le popover Santé.
 */
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { SceneReviewNote } from '../../../api/sceneReview'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneReviewStore, useVisibleReviewNotes } from '../../../store/sceneReviewStore'
import { shortestScriptPaths, type ScriptStep } from '../../../utils/scriptPath'
import { redesignFont, redesignState, redesignText } from '../../../theme/redesignTokens'
import {
  REVIEW_LABELS,
  correctPassage,
  revealPassage,
  reviewFixKind,
  reviewPlace,
  rewritePassage,
} from '../review/reviewNotes'

export const REVIEW_MARGIN_WIDTH = 252
/** Écart entre le bloc et la note (board : `left: calc(100% + 40px)`). */
export const REVIEW_MARGIN_GAP = 40
const STACK_GAP = 14

const linkStyle: CSSProperties = {
  border: 'none',
  background: 'transparent',
  padding: 0,
  font: 'inherit',
  fontSize: '12.5px',
  color: redesignText.secondary,
  cursor: 'pointer',
}

const monoStyle = (size: number, spacing: string): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: `${size}px`,
  letterSpacing: spacing,
})

/** Notes de la réplique `nodeId`, en marge de son bloc (`article` en `position: relative`). */
export function ScriptReviewNotes({
  nodeId,
  articleRef,
  readOnly,
}: {
  nodeId: string
  articleRef: { current: HTMLElement | null }
  readOnly: boolean
}) {
  const all = useVisibleReviewNotes()
  const notes = all.filter((note) => note.node_id === nodeId)
  const [tops, setTops] = useState<Record<string, number>>({})
  const asideRefs = useRef(new Map<string, HTMLElement>())
  const key = notes.map((note) => note.id).join('|')
  // Une retouche ailleurs dans la réplique déplace le passage sans changer la taille du bloc.
  const nodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const hasNotes = notes.length > 0
  const paths = useMemo(() => (hasNotes ? shortestScriptPaths(nodes) : undefined), [hasNotes, nodes])
  /** Dernière hauteur mesurée : champ ouvert, le passage n'est plus marqué et la note reste en place. */
  const lastTops = useRef<Record<string, number>>({})

  useLayoutEffect(() => {
    const article = articleRef.current
    if (!article || notes.length === 0) return
    const measure = () => {
      const base = article.getBoundingClientRect().top
      const next: Record<string, number> = {}
      let floor = 0
      for (const note of notes) {
        const mark = article.querySelector<HTMLElement>(`[data-review-note="${note.id}"]`)
        const wanted = mark ? mark.getBoundingClientRect().top - base - 4 : (lastTops.current[note.id] ?? 0)
        const top = Math.max(wanted, floor)
        next[note.id] = top
        floor = top + (asideRefs.current.get(note.id)?.offsetHeight ?? 0) + STACK_GAP
      }
      lastTops.current = next
      setTops((current) =>
        Object.keys(next).length === Object.keys(current).length && Object.entries(next).every(([id, top]) => current[id] === top)
          ? current
          : next,
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(article)
    return () => observer.disconnect()
    // `key` résume la liste : les notes elles-mêmes changent d'identité à chaque rendu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, articleRef, nodes])

  if (notes.length === 0) return null
  return (
    <>
      {notes.map((note) => (
        <ScriptReviewNote
          key={note.id}
          note={note}
          top={tops[note.id] ?? 0}
          readOnly={readOnly}
          nodes={nodes}
          paths={paths}
          asideRef={(element) => {
            if (element) asideRefs.current.set(note.id, element)
            else asideRefs.current.delete(note.id)
          }}
        />
      ))}
    </>
  )
}

function ScriptReviewNote({
  note,
  top,
  readOnly,
  nodes,
  paths,
  asideRef,
}: {
  note: SceneReviewNote
  top: number
  readOnly: boolean
  nodes: unknown
  paths: Map<string, ScriptStep[]> | undefined
  asideRef: (element: HTMLElement | null) => void
}) {
  const [nextOther, setNextOther] = useState(0)
  const fix = reviewFixKind(note.kind)
  const seeOthers = () => {
    if (note.related.length === 0) return
    const index = nextOther % note.related.length
    revealPassage(note.related[index], 'script', note.id)
    setNextOther(index + 1)
  }
  return (
    <aside
      ref={asideRef}
      data-testid="script-review-note"
      data-note-id={note.id}
      aria-label={`Note de relecture : ${note.title}`}
      style={{
        position: 'absolute',
        left: `calc(100% + ${REVIEW_MARGIN_GAP}px)`,
        top,
        width: REVIEW_MARGIN_WIDTH,
        display: 'flex',
        flexDirection: 'column',
        gap: 9,
      }}
    >
      <span
        aria-hidden="true"
        style={{ position: 'absolute', left: -31, top: 8, width: 22, borderTop: `1px dotted ${redesignState.pendingLine}` }}
      />
      <span style={{ ...monoStyle(10, '0.1em'), display: 'flex', alignItems: 'center', gap: 7, color: redesignState.pending }}>
        <span aria-hidden="true" style={{ width: 6, height: 6, flex: 'none', borderRadius: 99, background: redesignState.pending }} />
        {REVIEW_LABELS.marginTitle(note.title)}
      </span>
      {note.comment && (
        <p style={{ margin: 0, fontSize: '13px', lineHeight: 1.5, color: redesignText.body }}>{note.comment}</p>
      )}
      {note.related.length > 0 && (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
          {note.related.map((passage) => (
            <li
              key={`${passage.node_id}|${passage.field}|${passage.choice_id ?? ''}|${passage.start}`}
              style={{ fontFamily: redesignFont.serif, fontSize: '15px', lineHeight: 1.35, color: redesignText.secondary }}
            >
              {passage.excerpt}{' '}
              <span style={{ ...monoStyle(10, '0.06em'), color: redesignText.label }}>
                {reviewPlace(nodes, passage, paths).short}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 5, flexWrap: 'wrap' }}>
        <button
          type="button"
          data-testid="script-review-ignore"
          style={linkStyle}
          onClick={() => useSceneReviewStore.getState().ignore(note.id)}
        >
          {REVIEW_LABELS.ignore}
        </button>
        {!readOnly && (
          <button
            type="button"
            data-testid={`script-review-${fix}`}
            style={{ ...linkStyle, color: redesignText.body }}
            onClick={() => (fix === 'rewrite' ? rewritePassage(note, 'script') : correctPassage(note, 'script'))}
          >
            {fix === 'rewrite' ? REVIEW_LABELS.rewrite : REVIEW_LABELS.correct}
            {fix === 'rewrite' && (
              <span style={{ ...monoStyle(10, '0.05em'), marginLeft: 5, color: redesignText.label }}>CTRL+K</span>
            )}
          </button>
        )}
        {note.related.length > 0 && (
          <button type="button" data-testid="script-review-others" style={linkStyle} onClick={seeOthers}>
            {REVIEW_LABELS.others}
          </button>
        )}
      </div>
    </aside>
  )
}
