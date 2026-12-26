import { redesignText } from '../../theme/redesignTokens'

/** « × » d'une puce de la fiche de scène ; `label` dit ce qui est retiré. */
export function SceneRemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      style={{
        border: 'none',
        background: 'transparent',
        color: redesignText.label,
        cursor: 'pointer',
        padding: '0 2px',
        fontSize: '14px',
        lineHeight: 1,
      }}
    >
      ×
    </button>
  )
}
