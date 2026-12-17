/**
 * Diff mot à mot de deux répliques brutes (story 20.21, board `Discussion` « CE QUI A ÉTÉ GÉNÉRÉ ») :
 * le texte d'avant rendu par `DialogueLineText` en mode diff, retiré barré, ajouté teinté. Narration
 * et parole gardent leur mise en forme. Réutilisable par le tiroir Versions (20.17).
 */
import type { CSSProperties } from 'react'
import { DialogueLineText } from './DialogueLineText'
import { diffWords, type WordChange } from '../../utils/wordDiff'
import { redesignAccent, redesignFont, redesignText } from '../../theme/redesignTokens'

const legendStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'baseline',
  gap: 9,
  flexWrap: 'wrap',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  color: redesignText.muted,
}

/** « barré retiré depuis · teinté ajouté depuis ». */
export function LineDiffLegend() {
  return (
    <p data-testid="line-diff-legend" style={{ ...legendStyle, margin: 0 }}>
      <span>
        <del style={{ color: redesignText.muted, textDecorationColor: redesignAccent.rewriteStrike, marginRight: 5 }}>
          barré
        </del>
        retiré depuis
      </span>
      <span aria-hidden="true">·</span>
      <span>
        <ins
          style={{
            textDecoration: 'none',
            background: redesignAccent.rewriteInsert,
            color: redesignText.strong,
            padding: '1px 3px',
            borderRadius: 2,
            marginRight: 5,
          }}
        >
          teinté
        </ins>
        ajouté depuis
      </span>
    </p>
  )
}

export function LineDiff({
  before,
  after,
  changes,
}: {
  /** Texte d'origine (barré là où il a été retiré). */
  before: string
  /** Texte actuel (teinté là où il a été ajouté). */
  after: string
  /** Changements déjà calculés, sinon `diffWords(before, after)`. */
  changes?: readonly WordChange[]
}) {
  const diff = changes ?? diffWords(before, after)
  return (
    <div data-testid="line-diff">
      <DialogueLineText text={before} rewrite={{ start: 0, end: 0, mode: 'diff', changes: diff }} />
    </div>
  )
}
