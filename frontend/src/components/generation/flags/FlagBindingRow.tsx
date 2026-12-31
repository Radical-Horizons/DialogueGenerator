import type { CSSProperties } from 'react'
import { theme } from '../../../theme'
import type { DialogueFlagBinding } from '../../../types/dialogueFlags'
import type { FlagDefinition } from '../../../types/flags'
import { flagTypeLabel } from './flagTypeLabel'

const valueRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.35rem' }
const hint: CSSProperties = { fontSize: '0.75rem', color: theme.text.secondary }

interface FlagBindingRowProps {
  binding: DialogueFlagBinding
  /** Absent d'un catalogue pas encore lu, ou qui ne connaît plus ce flag. */
  flag: FlagDefinition | undefined
  readOnly: boolean
  onChange: (binding: DialogueFlagBinding) => void
  onRemove: (flagId: string) => void
}

/** Un flag lié à la scène, avec sa valeur initiale. */
export function FlagBindingRow({ onRemove, ...value }: FlagBindingRowProps) {
  const { binding, flag, readOnly } = value
  return (
    <li
      style={{
        border: `1px solid ${theme.border.primary}`,
        borderRadius: 4,
        padding: '0.5rem',
        marginBottom: '0.35rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem' }}>
        <span>
          <strong>{flag?.label ?? binding.flagId}</strong>{' '}
          <span style={{ color: theme.text.secondary }}>({flagTypeLabel(binding.type)})</span>
        </span>
        {!readOnly && (
          <button type="button" onClick={() => onRemove(binding.flagId)}>
            Retirer
          </button>
        )}
      </div>
      {binding.type === 'bool' && <BoolValue {...value} />}
      {binding.type === 'compteur' && <CounterValue {...value} />}
      {binding.type === 'enum' && <EnumValue {...value} />}
    </li>
  )
}

type ValueProps = Omit<FlagBindingRowProps, 'onRemove'>

function BoolValue({ binding, readOnly, onChange }: ValueProps) {
  return (
    <label style={valueRow}>
      <span>Valeur initiale</span>
      <input
        type="checkbox"
        disabled={readOnly}
        checked={Boolean(binding.initialValue)}
        onChange={(e) => onChange({ ...binding, initialValue: e.target.checked })}
        aria-label={`Valeur initiale de ${binding.flagId}`}
      />
    </label>
  )
}

function CounterValue({ binding, flag, readOnly, onChange }: ValueProps) {
  const min = flag?.minValue
  const max = flag?.maxValue
  return (
    <label style={{ ...valueRow, flexWrap: 'wrap' }}>
      <span>Valeur initiale</span>
      {min != null && max != null && (
        <span style={hint}>
          (de {String(min)} à {String(max)})
        </span>
      )}
      <input
        type="number"
        disabled={readOnly}
        value={typeof binding.initialValue === 'number' ? binding.initialValue : 0}
        min={min != null ? Number(min) : undefined}
        max={max != null ? Number(max) : undefined}
        onChange={(e) => onChange({ ...binding, initialValue: Number(e.target.value) })}
        aria-label={`Valeur initiale de ${binding.flagId}`}
      />
    </label>
  )
}

function EnumValue({ binding, flag, readOnly, onChange }: ValueProps) {
  if (!flag?.enumValues?.length) return null
  return (
    <label style={{ ...valueRow, flexWrap: 'wrap' }}>
      <span style={hint}>
        Par défaut : <strong>{String(flag.defaultValueParsed ?? flag.defaultValue)}</strong>
        {' · '}
        Valeurs : {flag.enumValues.join(' → ')}
      </span>
      <span>Valeur initiale</span>
      <select
        disabled={readOnly}
        value={String(binding.initialValue)}
        onChange={(e) => onChange({ ...binding, initialValue: e.target.value })}
        aria-label={`Valeur initiale de ${binding.flagId}`}
      >
        {flag.enumValues.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}
