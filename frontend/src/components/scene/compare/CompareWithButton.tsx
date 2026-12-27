/**
 * « Comparer avec… » dans l'en-tête d'un bloc du Script (story 12.2, board `Comparer`), après
 * « Pourquoi ? » : ouvre la liste des autres répliques. Lire suffit : un lecteur l'a aussi.
 * Absent au téléphone, pour l'invité et sans scène chargée.
 */
import { useReplyComparisonStore } from '../../../store/replyComparisonStore'
import { redesignFont, redesignRadius, redesignText } from '../../../theme/redesignTokens'
import { COMPARISON_LABELS } from './comparisonLabels'

export function CompareWithButton({ nodeId }: { nodeId: string }) {
  const allowed = useReplyComparisonStore((state) => state.allowed)
  if (!allowed) return null
  return (
    <button
      type="button"
      data-testid="compare-with-button"
      aria-haspopup="dialog"
      onClick={(event) => {
        event.stopPropagation()
        useReplyComparisonStore.getState().openPicker(nodeId)
      }}
      style={{
        height: 22,
        flex: 'none',
        padding: '0 5px',
        border: 'none',
        borderRadius: redesignRadius.control,
        background: 'transparent',
        color: redesignText.secondary,
        fontFamily: redesignFont.sans,
        fontSize: '12px',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {COMPARISON_LABELS.compareWith}
    </button>
  )
}
