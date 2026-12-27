/**
 * Outils du tiroir Contexte (story 20.25), sur la fiche de
 * scène : suggestions, optimisation sous budget, règles de contexte, et pour une réplique
 * sélectionnée le diagnostic de sa génération (pertinence, usage des sections, comparaison).
 */
import { useState } from 'react'
import type { SceneGeneration } from '../../../utils/sceneSheet'
import { redesignText } from '../../../theme/redesignTokens'
import { ContextSuggestionsPanel } from '../../context/ContextSuggestionsPanel'
import { ContextOptimizeModal } from '../../context/ContextOptimizeModal'
import { ContextRelevancePanel } from '../../context/ContextRelevancePanel'
import { ContextUsagePanel } from '../../context/ContextUsagePanel'
import { ContextRulesEditor } from '../../context/ContextRulesEditor'
import { useFieldHelp } from '../../help/useFieldHelp'
import { ModalFocusTrap } from '../../shared/ModalFocusTrap'
import { SceneDrawerModal } from './SceneDrawerModal'
import { useSceneOptimizeSource, useSceneSuggestionsSource } from './sceneContextSources'
import { drawerLinkStyle, monoCaps, sectionStyle } from './contextDrawerStyles'

const OPTIMIZE_REASON_ID = 'context-optimize-reason'

export type ContextToolModal = 'optimize' | 'rules' | null

export function SceneContextTools({
  generation,
  diagnosticsNodeId,
  modal,
  onModalChange,
}: {
  generation: SceneGeneration & { authorProfile: string | undefined }
  /** Réplique sélectionnée dont on lit la génération ; `null` sans sélection. */
  diagnosticsNodeId: string | null
  modal: ContextToolModal
  onModalChange: (modal: ContextToolModal) => void
}) {
  const suggestions = useSceneSuggestionsSource(generation, true)
  const optimize = useSceneOptimizeSource(generation)
  const help = useFieldHelp('optimize')
  const [applied, setApplied] = useState(false)
  // Sous une recherche, les modes des fiches viennent d'elle : optimiser n'aurait pas d'effet.
  // Des fiches gardées seules laissent aux fiches de la scène leurs propres modes.
  const joined = generation.contextSelections.gdd_search
  const searched = joined != null && joined.searched !== false

  return (
    <section aria-label="Outils du contexte" data-testid="context-drawer-tools" style={sectionStyle}>
      <ContextSuggestionsPanel source={suggestions} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 9 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button
            type="button"
            disabled={searched}
            aria-describedby={searched ? OPTIMIZE_REASON_ID : undefined}
            style={{
              ...drawerLinkStyle,
              ...monoCaps(10, '0.08em', searched ? redesignText.muted : redesignText.body),
              cursor: searched ? 'default' : 'pointer',
            }}
            onClick={() => {
              setApplied(false)
              onModalChange('optimize')
            }}
          >
            OPTIMISER
          </button>
          {help.button}
        </span>
        <button type="button" style={drawerLinkStyle} onClick={() => onModalChange('rules')}>
          Règles de contexte
        </button>
        {applied && !searched && <span style={monoCaps(10, '0.06em')}>OPTIMISATION APPLIQUÉE</span>}
      </div>
      {help.note && <div style={{ marginTop: 5 }}>{help.note}</div>}
      {searched && (
        <p id={OPTIMIZE_REASON_ID} style={{ margin: '5px 0 0', fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
          Optimiser est inactif : la recherche choisit déjà les fiches et leurs sections.
        </p>
      )}
      {diagnosticsNodeId && (
        <div data-testid="context-drawer-diagnostics" style={{ marginTop: 9 }}>
          <ContextRelevancePanel />
          <ContextUsagePanel />
        </div>
      )}
      {modal === 'optimize' && (
        // La modale d'optimisation n'écoute pas ÉCHAP et ne piège pas TAB : le tiroir s'en charge.
        <ModalFocusTrap onClose={() => onModalChange(null)}>
          <ContextOptimizeModal
            onClose={() => onModalChange(null)}
            onApplied={() => setApplied(true)}
            source={optimize}
          />
        </ModalFocusTrap>
      )}
      {modal === 'rules' && (
        <SceneDrawerModal title="RÈGLES DE CONTEXTE" onClose={() => onModalChange(null)} testId="context-rules-modal">
          <ContextRulesEditor />
        </SceneDrawerModal>
      )}
    </section>
  )
}
