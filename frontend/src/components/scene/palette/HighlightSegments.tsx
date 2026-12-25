/** Texte trouvé par une recherche, la correspondance surlignée (palette CTRL+K, « Comparer avec… »). */
import { redesignPalette, redesignText } from '../../../theme/redesignTokens'
import type { HighlightSegment } from '../../../utils/paletteSearch'

export function HighlightSegments({ segments }: { segments: readonly HighlightSegment[] }) {
  return (
    <>
      {segments.map((segment, i) =>
        segment.highlight ? (
          <mark key={i} style={{ background: redesignPalette.highlight, color: redesignText.strong, padding: '0 1px' }}>
            {segment.text}
          </mark>
        ) : (
          <span key={i}>{segment.text}</span>
        ),
      )}
    </>
  )
}
