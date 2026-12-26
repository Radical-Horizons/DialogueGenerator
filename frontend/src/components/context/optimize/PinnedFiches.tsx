import { useMemo, useState } from 'react'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { theme } from '../../../theme'
import { remSize } from '../../../theme/uiTypography'
import type { ContextSelection } from '../../../types/api'
import { StyledSelect } from '../../shared/StyledSelect'
import { InfoIcon } from '../../shared/Tooltip'
import { ENTITY_LABELS, ruleField } from './optimizeStyles'

interface PinOption {
  key: string
  label: string
}

/** Fiches envoyées, complètes ou en extrait, sous la clé `type:nom` que lit le serveur. */
function pinOptionsOf(selections: ContextSelection): PinOption[] {
  const labels = new Map<string, string>()
  for (const type of ['characters', 'locations', 'items', 'species', 'communities'] as const) {
    for (const name of [...selections[`${type}_full`], ...selections[`${type}_excerpt`]]) {
      labels.set(`${type}:${name}`, `${ENTITY_LABELS[type]} — ${name}`)
    }
  }
  return [...labels]
    .map(([key, label]) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'fr', { sensitivity: 'base' }))
}

/** Fiches que l'optimisation garde en Complet : choisir dans la sélection, retirer de la liste. */
export function PinnedFiches({ selections }: { selections: ContextSelection }) {
  const pinnedKeys = useContextConfigStore((s) => s.contextOptimizationPinnedKeys)
  const setPinnedKeys = useContextConfigStore((s) => s.setContextOptimizationPinnedKeys)
  const [chosenKey, setChosenKey] = useState('')
  const options = useMemo(() => pinOptionsOf(selections), [selections])

  const pin = () => {
    setPinnedKeys([...pinnedKeys, chosenKey])
    setChosenKey('')
  }

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
        <label style={{ color: theme.text.secondary }}>Épingler une fiche sélectionnée</label>
        <InfoIcon
          content={
            <div style={{ fontSize: remSize('body'), maxWidth: '18rem' }}>
              Protège une fiche active contre la réduction automatique : elle reste en mode{' '}
              <strong>Complet</strong> pendant l&apos;optimisation sous budget tokens. Les autres
              fiches pourront passer en <strong>Extrait</strong> selon la stratégie choisie.
            </div>
          }
          position="right"
        />
      </div>
      <div style={{ display: 'flex', gap: 6 }}>
        <StyledSelect value={chosenKey} onChange={(e) => setChosenKey(e.target.value)} style={{ flex: 1, ...ruleField }}>
          <option value="">Choisir une fiche active…</option>
          {options.map((option) => (
            <option key={option.key} value={option.key} disabled={pinnedKeys.includes(option.key)}>
              {option.label}
            </option>
          ))}
        </StyledSelect>
        <button
          type="button"
          onClick={pin}
          disabled={!chosenKey}
          style={{
            padding: '0.25rem 0.5rem',
            borderRadius: 4,
            border: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.button.secondary.background,
            color: theme.button.secondary.color,
            cursor: chosenKey ? 'pointer' : 'not-allowed',
          }}
        >
          Ajouter
        </button>
      </div>
      {options.length === 0 && (
        <p style={{ margin: '0.35rem 0 0', color: theme.text.secondary, fontSize: remSize('caption') }}>
          Sélectionnez d’abord une fiche dans le contexte pour pouvoir l’épingler.
        </p>
      )}
      {pinnedKeys.length > 0 && (
        <ul style={{ margin: '0.35rem 0 0', paddingLeft: '1.1rem', fontSize: remSize('small') }}>
          {pinnedKeys.map((k) => (
            <li key={k}>
              {k}{' '}
              <button
                type="button"
                onClick={() => setPinnedKeys(pinnedKeys.filter((p) => p !== k))}
                style={{
                  border: 'none',
                  background: 'none',
                  color: theme.state.error.color,
                  cursor: 'pointer',
                  padding: 0,
                  fontSize: remSize('caption'),
                }}
              >
                retirer
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
