/**
 * Affichage d'une réplique ou d'un choix : narration en italique grisé, parole à la ligne.
 * Toute vue en lecture d'un texte de dialogue passe par ici ; les champs d'édition gardent
 * le texte brut avec ses astérisques. `plain` (lentille Technique, story 20.9 lot B) : le texte
 * d'un seul tenant, sans astérisques, sans italique ni retour à la ligne.
 *
 * Sous `GeneratedTintContext` vrai (story 20.11 lot B, board `Generer`), chaque passage porte le
 * fond « généré » : texte reçu du modèle qu'aucune retouche n'a encore changé.
 *
 * `rewrite` (story 20.13, board `Reecrire`) dessine la réécriture dans le texte rendu, jamais dans
 * le champ (D4) : plage teintée, diff mot à mot de la proposition (retiré barré, proposé souligné),
 * changements déjà acceptés au fond « généré ». Chaque passage se découpe par positions brutes ;
 * le texte proposé s'affiche tel quel (`*` compris) jusqu'à son acceptation.
 *
 * `highlights` (story 20.14 lot B, board `Problemes`) souligne en pointillé les passages relevés par
 * la relecture, positions brutes UTF-16 ; un soulignement ne change aucune hauteur de ligne.
 *
 * `comparison` (story 12.2, board `Comparer`) marque les passages sans équivalent dans l'autre
 * réplique : fond et trait plein, la même marque des deux côtés.
 */
import { Fragment, memo, useContext, type CSSProperties, type ReactNode } from 'react'
import { redesignAccent, redesignGenerated, redesignPalette, redesignState, redesignText } from '../../theme/redesignTokens'
import { GeneratedTintContext } from './generatedTint'
import { parseDialogueLine, visibleDialogueBlocks, type DialogueLineBlock } from '../../utils/dialogueLineBlocks'
import type { WordChange } from '../../utils/wordDiff'

/** Réécriture à dessiner : positions brutes dans `text`, `end` exclu. */
export interface DialogueLineRewrite {
  /** Plage teintée : la sélection, puis la proposition acceptée. */
  start: number
  end: number
  /** `range` : plage seule ; `diff` : changements de la proposition ; `accepted` : texte remplacé. */
  mode: 'range' | 'diff' | 'accepted'
  changes?: readonly WordChange[]
  /** Changements déjà écrits : montrés comme acceptés, sans leur texte retiré. */
  accepted?: number
}

/** Passage à marquer : positions brutes dans `text`, `end` exclu. */
export interface DialogueLineSpan {
  start: number
  end: number
}

/** Passage souligné par la relecture. */
export interface DialogueLineHighlight extends DialogueLineSpan {
  /** Note qui le relève (`data-review-note`). */
  noteId: string
}

const DIALOGUE_NARRATION_COLOR = redesignText.secondary

const highlightStyle: CSSProperties = {
  textDecorationLine: 'underline',
  textDecorationStyle: 'dotted',
  textDecorationColor: redesignState.pendingLine,
  textDecorationThickness: 1.5,
  textUnderlineOffset: 5,
  background: redesignState.pendingBg,
  borderRadius: 2,
}

/** Passage sans équivalent dans l'autre réplique (« Comparer ») ; hors de ce composant, titre et locuteur. */
export function ComparisonMarkText({ start, children }: { start?: number; children: ReactNode }) {
  return (
    <mark data-comparison-mark="" data-text-start={start} style={comparisonStyle}>
      {children}
    </mark>
  )
}

const comparisonStyle: CSSProperties = {
  background: redesignPalette.highlight,
  boxShadow: `inset 0 -1.5px 0 ${redesignAccent.text}`,
  color: redesignText.strong,
  padding: '1px 0',
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
}

const reviewPiece = (highlight: DialogueLineHighlight, start: number, piece: string) => (
  <span key={start} data-text-start={start} data-review-note={highlight.noteId} style={highlightStyle}>
    {piece}
  </span>
)
const comparisonPiece = (_mark: DialogueLineSpan, start: number, piece: string) => (
  <ComparisonMarkText key={start} start={start}>
    {piece}
  </ComparisonMarkText>
)

/** Texte d'un passage découpé aux bornes des soulignements ; chaque morceau garde sa position brute. */
function highlightPieces<T extends DialogueLineSpan>(
  block: DialogueLineBlock,
  highlights: readonly T[],
  renderMark: (mark: T, start: number, piece: string) => ReactNode,
): ReactNode {
  const from = block.textStart
  const to = block.textEnd
  const inside = highlights.filter((h) => h.start < to && h.end > from)
  if (inside.length === 0) return block.text
  const cuts = new Set<number>([from, to])
  for (const h of inside) {
    cuts.add(Math.min(Math.max(h.start, from), to))
    cuts.add(Math.min(Math.max(h.end, from), to))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const pieces: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (a === b) continue
    const piece = block.text.slice(a - from, b - from)
    const mark = inside.find((h) => h.start <= a && b <= h.end)
    pieces.push(
      mark ? (
        renderMark(mark, a, piece)
      ) : (
        <span key={a} data-text-start={a}>
          {piece}
        </span>
      ),
    )
  }
  return pieces
}


/** Fond « généré » sur la ligne de texte seulement, repris à chaque retour à la ligne. */
const tintStyle: CSSProperties = {
  background: redesignGenerated.bg,
  padding: '2px 0',
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
}

/** Fond « généré » d'un texte reçu tel quel (story 20.11 lot B). */
export function Tinted({ on, color, children }: { on: boolean; color?: string; children: ReactNode }) {
  if (!on) return <>{children}</>
  return (
    <span data-generated="" style={{ ...tintStyle, ...(color ? { color } : null) }}>
      {children}
    </span>
  )
}

const rangeStyle: CSSProperties = {
  background: redesignAccent.rewriteRange,
  padding: '3px 0',
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
}
const delStyle: CSSProperties = {
  color: redesignText.muted,
  textDecoration: 'line-through',
  textDecorationColor: redesignAccent.rewriteStrike,
  textDecorationThickness: 1,
}
const insStyle: CSSProperties = {
  padding: '2px 1px',
  color: redesignText.strong,
  background: redesignAccent.rewriteInsert,
  textDecoration: 'underline',
  textDecorationColor: redesignAccent.base,
  textDecorationThickness: 1.5,
  textUnderlineOffset: 4,
  WebkitBoxDecorationBreak: 'clone',
  boxDecorationBreak: 'clone',
}
const acceptedStyle: CSSProperties = { ...tintStyle, color: redesignGenerated.text }

/** Bloc qui reçoit le texte proposé ancré en `position` : celui qui la contient, sinon le précédent. */
function anchorBlockIndex(blocks: readonly DialogueLineBlock[], position: number): number {
  let index = 0
  blocks.forEach((block, i) => {
    if (block.textStart <= position) index = i
  })
  return index
}

/** Morceaux d'un passage, découpés aux bornes de la plage et des changements. */
function rewritePieces(
  text: string,
  block: DialogueLineBlock,
  blockIndex: number,
  blocks: readonly DialogueLineBlock[],
  rewrite: DialogueLineRewrite,
): ReactNode[] {
  const from = block.textStart
  const to = block.textEnd
  const changes = rewrite.mode === 'diff' ? rewrite.changes ?? [] : []
  const accepted = rewrite.accepted ?? 0
  const cuts = new Set<number>([from, to])
  const clip = (value: number) => Math.min(Math.max(value, from), to)
  cuts.add(clip(rewrite.start))
  cuts.add(clip(rewrite.end))
  for (const change of changes) {
    cuts.add(clip(change.start))
    cuts.add(clip(change.end))
  }
  const points = [...cuts].sort((a, b) => a - b)
  const inserts = changes
    .map((change, index) => ({ change, index }))
    .filter(({ change }) => change.ins !== '' && anchorBlockIndex(blocks, change.end) === blockIndex)
    .map(({ change, index }) => ({ position: clip(change.end), change, index }))
  const insertsAt = (position: number) =>
    inserts
      .filter((insert) => insert.position === position)
      .map(({ change, index }) =>
        index < accepted ? (
          <span key={`a${index}`} data-rewrite="accepted" style={acceptedStyle}>
            {change.ins}
          </span>
        ) : (
          // Board : 3 px entre le texte barré et celui qui le remplace.
          <ins key={`i${index}`} data-rewrite="ins" style={change.del ? { ...insStyle, marginLeft: 3 } : insStyle}>
            {change.ins}
          </ins>
        ),
      )
  const pieces: ReactNode[] = []
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    pieces.push(...insertsAt(a))
    if (a === b) continue
    const piece = text.slice(a, b)
    const changeIndex = changes.findIndex((change) => change.start <= a && b <= change.end)
    const inRange = rewrite.start <= a && b <= rewrite.end
    if (changeIndex >= 0) {
      if (changeIndex >= accepted) {
        pieces.push(
          <del key={`d${a}`} data-rewrite="del" style={delStyle}>
            {piece}
          </del>,
        )
      }
      continue
    }
    if (inRange) {
      pieces.push(
        <span
          key={`r${a}`}
          data-rewrite={rewrite.mode === 'accepted' ? 'accepted' : 'range'}
          data-text-start={a}
          style={rewrite.mode === 'accepted' ? acceptedStyle : rangeStyle}
        >
          {piece}
        </span>,
      )
    } else {
      pieces.push(
        <span key={`t${a}`} data-text-start={a}>
          {piece}
        </span>,
      )
    }
  }
  pieces.push(...insertsAt(to))
  return pieces
}

export const DialogueLineText = memo(function DialogueLineText({
  text,
  narrationColor = DIALOGUE_NARRATION_COLOR,
  narrationStyle,
  plain = false,
  rewrite,
  highlights,
  comparison,
}: {
  text: string
  /** Gris de la narration ; à ajuster sur un fond clair ou accentué. */
  narrationColor?: string
  /** Typographie propre de la narration (vue Script : sans italique 15 px sous une réplique serif). */
  narrationStyle?: CSSProperties
  /** Une seule coulée de texte : passages en ligne, séparés d'une espace, sans mise en forme. */
  plain?: boolean
  /** Réécriture en cours sur ce texte (story 20.13). */
  rewrite?: DialogueLineRewrite
  /** Passages relevés par la relecture (story 20.14 lot B) ; ignorés pendant une réécriture. */
  highlights?: readonly DialogueLineHighlight[]
  /** Passages sans équivalent dans l'autre réplique (« Comparer ») ; l'emporte sur `highlights`. */
  comparison?: readonly DialogueLineSpan[]
}) {
  const blocks = visibleDialogueBlocks(parseDialogueLine(text))
  const marked = (block: DialogueLineBlock) =>
    comparison?.length
      ? highlightPieces(block, comparison, comparisonPiece)
      : highlights?.length
        ? highlightPieces(block, highlights, reviewPiece)
        : block.text
  const tinted = useContext(GeneratedTintContext)
  if (rewrite) {
    return (
      <>
        {blocks.map((block, index) => (
          <Fragment key={block.start}>
            {plain && index > 0 && ' '}
            <span
              data-segment={block.kind}
              data-text-start={block.textStart}
              style={
                plain
                  ? undefined
                  : {
                      display: 'block',
                      whiteSpace: 'pre-wrap',
                      ...(block.kind === 'narration'
                        ? { fontStyle: 'italic', color: narrationColor, ...narrationStyle }
                        : null),
                    }
              }
            >
              {rewritePieces(text, block, index, blocks, rewrite)}
            </span>
          </Fragment>
        ))}
      </>
    )
  }
  if (plain) {
    // Chaque passage garde `data-text-start` : un clic y pose le curseur au même endroit du texte brut.
    return (
      <>
        {blocks.map((block, index) => (
          <Fragment key={block.start}>
            {index > 0 && ' '}
            <span data-segment={block.kind} data-text-start={block.textStart}>
              <Tinted on={tinted}>{marked(block)}</Tinted>
            </span>
          </Fragment>
        ))}
      </>
    )
  }
  return (
    <>
      {blocks.map((block) => (
        <span
          key={block.start}
          data-segment={block.kind}
          data-text-start={block.textStart}
          style={{
            display: 'block',
            whiteSpace: 'pre-wrap',
            ...(block.kind === 'narration'
              ? { fontStyle: 'italic', color: narrationColor, ...narrationStyle }
              : null),
          }}
        >
          <Tinted
            on={tinted}
            color={block.kind === 'narration' ? redesignGenerated.secondary : redesignGenerated.text}
          >
            {marked(block)}
          </Tinted>
        </span>
      ))}
    </>
  )
})
