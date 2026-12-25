/**
 * Éditeur structuré des exigences de traits pour un choix de dialogue.
 *
 * Story 20.19 (R21) : les traits viennent du catalogue Unity (`TraitCatalog.csv`, libellés et alias
 * de genre) ; une saisie inconnue reste dans sa rangée sans être écrite, avec la raison et la
 * suggestion la plus proche ; un alias s'écrit sous le libellé du catalogue (« Loyal » ⇒ `Loyale`).
 * Catalogue injoignable : saisie libre, comme avant.
 */
import { useEffect, useRef } from 'react'
import { theme } from '../../theme'
import { mechanicalFormClass } from '../../theme/fieldTokens'
import { redesignState } from '../../theme/redesignTokens'
import { useTraitCatalog } from '../../hooks/useTraitCatalog'
import { useCatalogField, useFieldFlags, type CatalogFieldMode } from '../../hooks/useCatalogField'
import { resolveTrait, traitDatalistOptions } from '../../utils/mechanicsCatalog'
import type { TraitCatalogEntry } from '../../types/traitCatalog'
import { CatalogCancelButton, CatalogRefusal } from './CatalogRefusal'

export interface TraitRequirementValue {
  trait: string
  minValue: number
}

export interface TraitRequirementsEditorProps {
  value?: TraitRequirementValue[]
  onChange: (value: TraitRequirementValue[] | undefined) => void
  idPrefix: string
  /** Une saisie de trait attend dans une rangée (en cours ou refusée) : rien n'en est écrit. */
  onPendingChange?: (pending: boolean) => void
  /** Une saisie de trait est refusée (hors catalogue), raison affichée. */
  onRefusedChange?: (refused: boolean) => void
}

function TraitRow({
  idPrefix,
  index,
  rowKey,
  row,
  datalistId,
  mode,
  traits,
  onTrait,
  onMinimum,
  onRemove,
  onPending,
  onRefused,
}: {
  idPrefix: string
  index: number
  /** Identité de la rangée : survit au retrait d'une rangée voisine. */
  rowKey: string
  row: TraitRequirementValue
  datalistId: string
  mode: CatalogFieldMode
  traits: TraitCatalogEntry[]
  onTrait: (trait: string) => void
  onMinimum: (minValue: number) => void
  onRemove: () => void
  onPending: (key: string, pending: boolean) => void
  onRefused: (key: string, refused: boolean) => void
}) {
  const field = useCatalogField({
    stored: row.trait ?? '',
    mode,
    resolve: (raw) => resolveTrait(raw, traits),
    onCommit: onTrait,
  })
  const refusedNow = Boolean(field.refused)
  useEffect(() => onPending(rowKey, field.pending), [rowKey, field.pending, onPending])
  useEffect(() => onRefused(rowKey, refusedNow), [rowKey, refusedNow, onRefused])
  useEffect(
    () => () => {
      onPending(rowKey, false)
      onRefused(rowKey, false)
    },
    [rowKey, onPending, onRefused],
  )

  const notice = field.refused ?? field.storedUnknown
  const invalid = Boolean(field.refused)
  const noticeId = `${idPrefix}-trait-${index}-catalog`

  return (
    <div data-testid={`${idPrefix}-row-${index}`} className={mechanicalFormClass.traitRow}>
      <label
        htmlFor={`${idPrefix}-trait-${index}`}
        className={mechanicalFormClass.sublabel}
        style={{ gridColumn: 1, gridRow: 1, color: theme.text.secondary }}
      >
        Trait
      </label>
      <label
        htmlFor={`${idPrefix}-min-${index}`}
        className={mechanicalFormClass.sublabel}
        style={{ gridColumn: 2, gridRow: 1, color: theme.text.secondary }}
      >
        Minimum
      </label>
      <input
        id={`${idPrefix}-trait-${index}`}
        list={datalistId}
        className={mechanicalFormClass.input}
        value={field.shown}
        autoComplete="off"
        spellCheck={false}
        aria-invalid={invalid}
        aria-describedby={notice ? noticeId : undefined}
        onChange={(event) => field.change(event.target.value)}
        onBlur={field.settle}
        onKeyDown={(event) => {
          if (event.key === 'Enter') field.settle()
        }}
        placeholder="Rechercher ou saisir un trait"
        style={{
          gridColumn: 1,
          gridRow: 2,
          border: `1px solid ${invalid ? redesignState.error : theme.input.filetBorder}`,
          backgroundColor: theme.background.tertiary,
          color: theme.text.primary,
        }}
      />
      <input
        id={`${idPrefix}-min-${index}`}
        type="number"
        className={mechanicalFormClass.input}
        value={row.minValue}
        onChange={(event) => {
          const parsed = Number.parseInt(event.target.value, 10)
          onMinimum(Number.isFinite(parsed) ? parsed : 0)
        }}
        style={{
          gridColumn: 2,
          gridRow: 2,
          border: `1px solid ${theme.input.filetBorder}`,
          backgroundColor: theme.background.tertiary,
          color: theme.text.primary,
        }}
      />
      {field.refused ? (
        // Board `Graphe` (prop `inconnu`) : « annuler » prend la place de « Retirer » tant que la saisie est refusée.
        <CatalogCancelButton onCancel={field.cancel} style={{ gridColumn: 3, gridRow: 2, justifySelf: 'start' }} />
      ) : (
        <button
          type="button"
          className={mechanicalFormClass.btn}
          onClick={onRemove}
          style={{
            gridColumn: 3,
            gridRow: 2,
            border: `1px solid ${theme.border.primary}`,
            backgroundColor: theme.background.secondary,
            color: theme.text.primary,
            cursor: 'pointer',
          }}
        >
          Retirer
        </button>
      )}
      {notice && (
        <CatalogRefusal
          id={noticeId}
          kind="trait"
          value={field.refused ? field.shown : row.trait}
          suggestion={notice.suggestion}
          present={!field.refused}
          onAccept={field.accept}
          style={{ gridColumn: '1 / -1', gridRow: 3 }}
        />
      )}
    </div>
  )
}

export function TraitRequirementsEditor({
  value,
  onChange,
  idPrefix,
  onPendingChange,
  onRefusedChange,
}: TraitRequirementsEditorProps) {
  const { traits, status, error } = useTraitCatalog()
  const mode: CatalogFieldMode =
    status === 'ready' ? (traits.length > 0 ? 'check' : 'free') : status === 'error' ? 'free' : 'wait'
  const options = traitDatalistOptions(traits)

  const rows = value ?? []
  const rowsRef = useRef(rows)
  rowsRef.current = rows
  const datalistId = `${idPrefix}-trait-options`

  const commitRows = (nextRows: TraitRequirementValue[]) => {
    onChange(nextRows.length > 0 ? nextRows : undefined)
  }

  // Écritures lues sur les rangées courantes : deux frappes dans le même rendu ne s'écrasent pas.
  const updateRow = (index: number, patch: Partial<TraitRequirementValue>) => {
    commitRows(rowsRef.current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)))
  }

  const onPending = useFieldFlags(onPendingChange)
  const onRefused = useFieldFlags(onRefusedChange)

  // Identité de chaque rangée, gardée au retrait d'une autre : le brouillon d'une rangée retirée
  // ne passe jamais à sa voisine. Une liste changée ailleurs (undo) ne garde que sa longueur.
  const rowKeys = useRef<string[]>([])
  const nextRowKey = useRef(0)
  while (rowKeys.current.length < rows.length) rowKeys.current.push(`row-${nextRowKey.current++}`)
  if (rowKeys.current.length > rows.length) rowKeys.current = rowKeys.current.slice(0, rows.length)

  return (
    <div>
      <datalist id={datalistId}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </datalist>

      {rows.length === 0 && (
        <div style={{ marginBottom: '0.5rem', color: theme.text.secondary, fontSize: '0.8rem' }}>
          Aucun trait requis.
        </div>
      )}

      {rows.map((row, index) => (
        <TraitRow
          key={rowKeys.current[index]}
          idPrefix={idPrefix}
          index={index}
          rowKey={rowKeys.current[index]}
          row={row}
          datalistId={datalistId}
          mode={mode}
          traits={traits}
          onTrait={(trait) => updateRow(index, { trait })}
          onMinimum={(minValue) => updateRow(index, { minValue })}
          onRemove={() => {
            rowKeys.current = rowKeys.current.filter((_, rowIndex) => rowIndex !== index)
            commitRows(rowsRef.current.filter((_, rowIndex) => rowIndex !== index))
          }}
          onPending={onPending}
          onRefused={onRefused}
        />
      ))}

      <button
        type="button"
        onClick={() => commitRows([...rowsRef.current, { trait: '', minValue: 0 }])}
        style={{
          padding: '0.4rem 0.65rem',
          border: `1px solid ${theme.border.primary}`,
          borderRadius: 4,
          backgroundColor: theme.button.default.background,
          color: theme.button.default.color,
          cursor: 'pointer',
          fontSize: '0.8rem',
        }}
      >
        Ajouter un trait requis
      </button>

      {error && (
        <div role="alert" style={{ marginTop: '0.5rem', color: theme.state.warning.color, fontSize: '0.75rem' }}>
          Catalogue indisponible, saisie libre active : {error}
        </div>
      )}
    </div>
  )
}
