/**
 * Fonctions de la colonne Contexte GDD reprises dans le tiroir (story 20.25), sur la fiche de
 * scène : suggestions, optimisation sous budget, règles de contexte, et pour une réplique
 * sélectionnée le diagnostic de sa génération (pertinence, usage des sections, comparaison).
 */
import { useEffect, useState } from 'react'
import type { SceneGeneration } from '../../../utils/sceneSheet'
import { redesignText } from '../../../theme/redesignTokens'
import { ContextSuggestionsPanel } from '../../context/ContextSuggestionsPanel'
import { ContextOptimizeModal } from '../../context/ContextOptimizeModal'
import { ContextRelevancePanel } from '../../context/ContextRelevancePanel'
import { ContextUsagePanel } from '../../context/ContextUsagePanel'
import { ContextRulesEditor } from '../../context/ContextRulesEditor'
import { SceneDrawerModal } from './SceneDrawerModal'
import { useSceneOptimizeSource, useSceneSuggestionsSource } from './sceneContextSources'
import { drawerLinkStyle, monoCaps, sectionStyle } from './contextDrawerStyles'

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
  const [applied, setApplied] = useState(false)

  // La modale d'optimisation n'écoute pas ÉCHAP ; le tiroir lui a laissé la main.
  useEffect(() => {
    if (modal !== 'optimize') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onModalChange(null)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [modal, onModalChange])

  return (
    <section aria-label="Outils du contexte" data-testid="context-drawer-tools" style={sectionStyle}>
      <ContextSuggestionsPanel source={suggestions} />
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 9 }}>
        <button
          type="button"
          style={{ ...drawerLinkStyle, ...monoCaps(10, '0.08em', redesignText.body) }}
          onClick={() => {
            setApplied(false)
            onModalChange('optimize')
          }}
        >
          OPTIMISER
        </button>
        <button type="button" style={drawerLinkStyle} onClick={() => onModalChange('rules')}>
          Règles de contexte
        </button>
        {applied && <span style={monoCaps(10, '0.06em')}>OPTIMISATION APPLIQUÉE</span>}
      </div>
      {diagnosticsNodeId && (
        <div data-testid="context-drawer-diagnostics" style={{ marginTop: 9 }}>
          <ContextRelevancePanel embedded />
          <ContextUsagePanel />
        </div>
      )}
      <ContextOptimizeModal
        open={modal === 'optimize'}
        onClose={() => onModalChange(null)}
        onApplied={() => setApplied(true)}
        source={optimize}
      />
      {modal === 'rules' && (
        <SceneDrawerModal title="RÈGLES DE CONTEXTE" onClose={() => onModalChange(null)} testId="context-rules-modal">
          <ContextRulesEditor />
        </SceneDrawerModal>
      )}
    </section>
  )
}
