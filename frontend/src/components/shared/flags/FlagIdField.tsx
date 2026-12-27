import { useEffect } from 'react'
import { useCatalogField } from '../../../hooks/useCatalogField'
import { redesignState } from '../../../theme/redesignTokens'
import { resolveFlag } from '../../../utils/mechanicsCatalog'
import { CatalogRefusal } from '../CatalogRefusal'
import { natureOf, type FlagChoices, type FlagNature } from './useFlagChoices'

export interface FlagIdFieldProps {
  value: string
  onCommit: (flagId: string) => void
  flagChoices: FlagChoices
  nature: FlagNature
  listId: string
  label: string
  /** Suivi des saisies en attente par le pied du popover. */
  pendingKey?: string
  onPending?: (key: string, pending: boolean) => void
  onRefused?: (key: string, refused: boolean) => void
}

const NATURE_LABELS: Record<FlagNature, string> = {
  bool: 'flag vrai ou faux',
  compteur: 'compteur',
  enum: 'flag à états',
}

/** Champ flag autocomplété : seul un flag connu, de la bonne nature, s'écrit au formulaire. */
export function FlagIdField({
  value,
  onCommit,
  flagChoices,
  nature,
  listId,
  label,
  pendingKey = listId,
  onPending,
  onRefused,
}: FlagIdFieldProps) {
  const ids = flagChoices.idsByNature[nature]
  const field = useCatalogField({
    stored: value,
    mode: flagChoices.mode,
    resolve: (raw) => resolveFlag(raw, ids, []),
    onCommit,
  })
  const refusedNow = Boolean(field.refused)
  useEffect(() => onPending?.(pendingKey, field.pending), [pendingKey, field.pending, onPending])
  useEffect(() => onRefused?.(pendingKey, refusedNow), [pendingKey, refusedNow, onRefused])
  useEffect(
    () => () => {
      onPending?.(pendingKey, false)
      onRefused?.(pendingKey, false)
    },
    [pendingKey, onPending, onRefused],
  )
  const notice = field.refused ?? field.storedUnknown
  const noticed = (field.refused ? field.shown : value).trim()
  const known = flagChoices.catalogById[noticed]
  const actual = known ? natureOf(known) : null
  const wrongNature =
    actual && `« ${noticed} » est un ${NATURE_LABELS[actual]}, il faut ici un ${NATURE_LABELS[nature]}.`
  return (
    <div style={{ width: '100%' }}>
      <input
        placeholder={NATURE_LABELS[nature]}
        aria-label={label}
        aria-invalid={refusedNow}
        autoComplete="off"
        spellCheck={false}
        value={field.shown}
        onChange={(e) => field.change(e.target.value)}
        onBlur={field.settle}
        onKeyDown={(e) => {
          if (e.key === 'Enter') field.settle()
        }}
        style={{
          width: '100%',
          marginBottom: 4,
          fontSize: '0.75rem',
          padding: 4,
          ...(field.refused ? { border: `1px solid ${redesignState.error}` } : null),
        }}
        list={listId}
      />
      <datalist id={listId}>
        {ids.map((id) => (
          <option key={id} value={id}>
            {flagChoices.catalogById[id]?.label}
          </option>
        ))}
      </datalist>
      {notice && (
        <CatalogRefusal
          kind="flag"
          value={noticed}
          message={wrongNature ?? undefined}
          suggestion={notice.suggestion}
          present={!field.refused}
          onAccept={field.accept}
          onCancel={field.refused ? field.cancel : undefined}
          style={{ marginBottom: 4 }}
        />
      )}
    </div>
  )
}
