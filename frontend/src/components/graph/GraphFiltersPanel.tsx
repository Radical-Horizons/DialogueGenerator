/**
 * Story 2.9 FR30: panneau filtres graphe — types de nœuds (dialogue/end), speakers.
 * Temps réel, pas de bouton Valider. Accessible (focus trap, Escape).
 */
import { useCallback } from 'react'
import { useGraphStore } from '../../store/graphStore'
import type { NodeType } from '../../store/types/graphState'
import { applyNodeFilters } from './graphFilterUtils'
import { theme } from '../../theme'
import { redesignBackdrop, redesignShadow } from '../../theme/redesignTokens'
import { ModalFocusTrap } from '../shared/ModalFocusTrap'
import { layer } from '../../theme/layers'

const NODE_TYPE_LABELS: Record<NodeType, string> = {
  dialogue: 'Afficher les répliques',
  end: 'Afficher les fins',
}

export interface GraphFiltersPanelProps {
  isOpen: boolean
  onClose: () => void
}

export function GraphFiltersPanel({ isOpen, onClose }: GraphFiltersPanelProps) {
  const storeNodes = useGraphStore((s) => s.nodes)
  // Les barres de test n'ont pas de carte : ni à filtrer, ni à compter.
  const nodes = storeNodes.filter((node) => node.type !== 'testNode')
  const graphFilters = useGraphStore((s) => s.graphFilters)
  const setFilters = useGraphStore((s) => s.setFilters)
  const resetFilters = useGraphStore((s) => s.resetFilters)
  const getUniqueSpeakers = useGraphStore((s) => s.getUniqueSpeakers)

  const speakers = getUniqueSpeakers()
  const visibleCount = applyNodeFilters(nodes, graphFilters).length
  const hiddenCount = nodes.length - visibleCount

  const toggleType = useCallback(
    (type: NodeType) => {
      const hidden = graphFilters.hiddenTypes ?? []
      const next = hidden.includes(type)
        ? hidden.filter((t) => t !== type)
        : [...hidden, type]
      setFilters({ ...graphFilters, hiddenTypes: next.length ? next : undefined })
    },
    [graphFilters, setFilters]
  )

  const toggleSpeaker = useCallback(
    (speaker: string) => {
      const allowed = graphFilters.allowedSpeakers ?? []
      const next = allowed.includes(speaker)
        ? allowed.filter((s) => s !== speaker)
        : [...allowed, speaker]
      setFilters({ ...graphFilters, allowedSpeakers: next.length ? next : undefined })
    },
    [graphFilters, setFilters]
  )

  if (!isOpen) return null

  const typeChecked = (t: NodeType) => !(graphFilters.hiddenTypes ?? []).includes(t)
  const speakerChecked = (s: string) => (graphFilters.allowedSpeakers ?? []).includes(s)

  return (
    <ModalFocusTrap onClose={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Filtres du graphe"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: redesignBackdrop.a50,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'center',
          paddingTop: '15vh',
          zIndex: layer.dialog,
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose()
        }}
      >
        <div
          style={{
            backgroundColor: theme.background.panel,
            borderRadius: '8px',
            padding: '1rem 1.25rem',
            minWidth: '280px',
            maxWidth: '90vw',
            boxShadow: `0 4px 20px ${redesignShadow.a30}`,
            border: `1px solid ${theme.border.primary}`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', color: theme.text.primary }}>
            Filtres du graphe
          </h3>

          <fieldset style={{ border: 'none', padding: 0, marginBottom: '1rem' }}>
            <legend style={{ marginBottom: 6, color: theme.text.secondary, fontSize: '0.9rem' }}>
              Types de cartes
            </legend>
            {(['dialogue', 'end'] as const).map((type) => (
              <label
                key={type}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  marginBottom: 6,
                  cursor: 'pointer',
                  color: theme.text.primary,
                }}
              >
                <input
                  type="checkbox"
                  checked={typeChecked(type)}
                  onChange={() => toggleType(type)}
                  aria-label={NODE_TYPE_LABELS[type]}
                />
                <span>{NODE_TYPE_LABELS[type]}</span>
              </label>
            ))}
          </fieldset>

          {speakers.length > 0 && (
            <fieldset style={{ border: 'none', padding: 0, marginBottom: '1rem' }}>
              <legend style={{ marginBottom: 6, color: theme.text.secondary, fontSize: '0.9rem' }}>
                Locuteurs (afficher seulement)
              </legend>
              {speakers.map((speaker) => (
                <label
                  key={speaker}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    marginBottom: 6,
                    cursor: 'pointer',
                    color: theme.text.primary,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={speakerChecked(speaker)}
                    onChange={() => toggleSpeaker(speaker)}
                    aria-label={`Afficher seulement le locuteur ${speaker}`}
                  />
                  <span>{speaker}</span>
                </label>
              ))}
            </fieldset>
          )}

          {hiddenCount > 0 && (
            <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: theme.text.secondary }}>
              {hiddenCount} carte{hiddenCount > 1 ? 's' : ''} masquée{hiddenCount > 1 ? 's' : ''}
            </p>
          )}

          <button
            type="button"
            onClick={() => resetFilters()}
            style={{
              padding: '8px 12px',
              fontSize: '0.9rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: 6,
              backgroundColor: theme.button.default.background,
              color: theme.button.default.color,
              cursor: 'pointer',
            }}
            aria-label="Réinitialiser les filtres"
          >
            Réinitialiser les filtres
          </button>
        </div>
      </div>
    </ModalFocusTrap>
  )
}
