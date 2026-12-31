/**
 * Menu d'opérations batch sur la sélection multiple (Story 2.11 FR32).
 * Affiche « Supprimer la sélection », « Ajouter une étiquette », « Valider la sélection » quand selectedNodeIds.length > 1.
 * Deux répliques exactement : « Comparer » (story 12.2). Le lecteur garde « Comparer » et « Valider la sélection ».
 */
import { useState, useRef, useEffect } from 'react'
import { theme } from '../../theme'
import {
  GRAPH_TOOLBAR_DROPDOWN_MAX_HEIGHT,
} from './graphToolbarConstants'
import { Badge } from '../shared'
import { InactiveAction } from '../shared/InactiveAction'
import { redesignShadow } from '../../theme/redesignTokens'
import { layer } from '../../theme/layers'
import { useGraphStore } from '../../store/graphStore'
import { useReplyComparisonStore } from '../../store/replyComparisonStore'
import { COMPARISON_LABELS } from '../scene/compare/comparisonLabels'

const PRESET_TAGS = ['À réviser', 'Validé', 'Brouillon', 'À relire'] as const

export interface BatchOperationsMenuProps {
  selectedNodeIds: string[]
  /** Pourquoi le graphe ne s'écrit pas ; `null` : il s'écrit. */
  blockedReason: string | null
  /** Pourquoi la sélection ne se valide pas : une lecture, ouverte en lecture seule. */
  validateBlockedReason: string | null
  onBatchDeleteClick: () => void
  onBatchTagApply: (tag: string) => void
  onBatchValidateClick: () => void
  onBatchGenerateClick: () => void
  isBatchGenerating: boolean
}

export function BatchOperationsMenu({
  selectedNodeIds,
  blockedReason,
  validateBlockedReason,
  onBatchDeleteClick,
  onBatchTagApply,
  onBatchValidateClick,
  onBatchGenerateClick,
  isBatchGenerating,
}: BatchOperationsMenuProps) {
  const [tagDropdownOpen, setTagDropdownOpen] = useState(false)
  const tagDropdownRef = useRef<HTMLDivElement>(null)
  const comparisonAllowed = useReplyComparisonStore((state) => state.allowed)
  const comparable = useGraphStore(
    (state) =>
      comparisonAllowed &&
      selectedNodeIds.length === 2 &&
      selectedNodeIds.every((id) => state.nodes.some((node) => node.id === id && node.type === 'dialogueNode')),
  )

  useEffect(() => {
    if (!tagDropdownOpen) return
    const handleDown = (e: Event) => {
      const t = e.target as Node
      if (tagDropdownRef.current && !tagDropdownRef.current.contains(t)) {
        setTagDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleDown)
    document.addEventListener('pointerdown', handleDown)
    return () => {
      document.removeEventListener('mousedown', handleDown)
      document.removeEventListener('pointerdown', handleDown)
    }
  }, [tagDropdownOpen])

  if (selectedNodeIds.length <= 1) return null

  return (
    <>
      <Badge
        variant="neutral"
        size="md"
        title="Sélection multiple (MAJ+CLIC ou MAJ+GLISSER)"
        style={{ backgroundColor: theme.background.tertiary, color: theme.text.primary }}
      >
        {selectedNodeIds.length} répliques sélectionnées
      </Badge>
      <div
        style={{
          display: 'flex',
          gap: '0.35rem',
          alignItems: 'center',
          flexWrap: 'wrap',
        }}
      >
        {comparable && (
          <button
            type="button"
            data-testid="batch-compare"
            aria-haspopup="dialog"
            onClick={() => useReplyComparisonStore.getState().openPair(selectedNodeIds[0], selectedNodeIds[1])}
            style={{
              padding: '0.35rem 0.7rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: 'pointer',
              fontSize: '0.8rem',
            }}
            title="Comparer les deux répliques côte à côte"
          >
            {COMPARISON_LABELS.compare}
          </button>
        )}
        <div ref={tagDropdownRef} style={{ position: 'relative' }}>
          <InactiveAction reason={blockedReason}>
            <button
              type="button"
              onClick={() => setTagDropdownOpen((v) => !v)}
              style={{
                padding: '0.35rem 0.7rem',
                border: `1px solid ${theme.border.primary}`,
                borderRadius: '6px',
                backgroundColor: theme.button.default.background,
                color: theme.button.default.color,
                fontSize: '0.8rem',
              }}
              title="Ajouter une étiquette aux répliques sélectionnées"
            >
              Ajouter une étiquette
            </button>
          </InactiveAction>
          {tagDropdownOpen && (
            <div
              role="listbox"
              aria-label="Choisir une étiquette"
              style={{
                position: 'absolute',
                top: '100%',
                left: 0,
                marginTop: '4px',
                minWidth: '140px',
                maxHeight: GRAPH_TOOLBAR_DROPDOWN_MAX_HEIGHT,
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: '4px 0',
                border: `1px solid ${theme.input.border}`,
                borderRadius: '6px',
                backgroundColor: theme.input.background,
                color: theme.input.color,
                boxShadow: `0 4px 12px ${redesignShadow.a20}`,
                zIndex: layer.toolMenu,
              }}
            >
              {PRESET_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  role="option"
                  onClick={() => {
                    onBatchTagApply(tag)
                    setTagDropdownOpen(false)
                  }}
                  className="dg-menu-item"
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>
        <InactiveAction reason={validateBlockedReason}>
          <button
            type="button"
            onClick={() => void onBatchValidateClick()}
            style={{
              padding: '0.35rem 0.7rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              fontSize: '0.8rem',
            }}
            title="Valider les répliques sélectionnées"
          >
            Valider la sélection
          </button>
        </InactiveAction>
        <InactiveAction reason={blockedReason}>
          <button
            type="button"
            data-testid="batch-generate-from-selection"
            onClick={onBatchGenerateClick}
            disabled={!blockedReason && isBatchGenerating}
            style={{
              padding: '0.35rem 0.7rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: '6px',
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              fontSize: '0.8rem',
            }}
            title="Générer la suite des réponses libres des répliques sélectionnées"
          >
            {isBatchGenerating ? 'Génération…' : 'Générer en lot'}
          </button>
        </InactiveAction>
        <InactiveAction reason={blockedReason}>
          <button
            type="button"
            onClick={onBatchDeleteClick}
            style={{
              padding: '0.35rem 0.7rem',
              border: `1px solid ${theme.state.error.border}`,
              borderRadius: '6px',
              backgroundColor: theme.state.error.background,
              color: theme.state.error.color,
              fontSize: '0.8rem',
            }}
            title="Supprimer les répliques sélectionnées"
          >
            Supprimer la sélection
          </button>
        </InactiveAction>
      </div>
    </>
  )
}
