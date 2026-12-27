import { useContextConfigStore } from '../../../store/contextConfigStore'
import type { ContextSelection } from '../../../types/api'
import { StyledSelect } from '../../shared/StyledSelect'
import { ruleField, ruleLabel } from './optimizeStyles'
import { PinnedFiches } from './PinnedFiches'

/** Règles gardées avec la configuration du contexte : en changer une redemande la proposition. */
export function OptimizationRules({ selections, fontSize }: { selections: ContextSelection; fontSize: string }) {
  const strategy = useContextConfigStore((s) => s.contextOptimizationStrategy)
  const setStrategy = useContextConfigStore((s) => s.setContextOptimizationStrategy)
  const proxyThreshold = useContextConfigStore((s) => s.contextOptimizationProxyThreshold)
  const setProxyThreshold = useContextConfigStore((s) => s.setContextOptimizationProxyThreshold)
  return (
    <section aria-label="Règles d'optimisation" style={{ marginBottom: '0.75rem', fontSize }}>
      <div style={{ marginBottom: 6 }}>
        <label style={ruleLabel}>Stratégie</label>
        <StyledSelect
          value={strategy}
          onChange={(e) => setStrategy(e.target.value === 'aggressive' ? 'aggressive' : 'conservative')}
          style={{ width: '100%', ...ruleField }}
        >
          <option value="conservative">Conservatrice (réduit d’abord types périphériques)</option>
          <option value="aggressive">Agressive (réduit d’abord personnages / lieux)</option>
        </StyledSelect>
      </div>
      <div style={{ marginBottom: 6 }}>
        <label style={ruleLabel}>Seuil avertissement proxy pré-génération (1–100)</label>
        <input
          type="number"
          min={1}
          max={100}
          value={proxyThreshold}
          onChange={(e) => setProxyThreshold(Number(e.target.value))}
          style={{ width: '5rem', ...ruleField }}
        />
      </div>
      <PinnedFiches selections={selections} />
    </section>
  )
}
