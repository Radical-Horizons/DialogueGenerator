/**
 * « Relier à… » : la réplique cherchée par son titre, son locuteur, le début de son texte ou son id.
 * La même liste partout où une suite se relie à une réplique déjà écrite.
 */
import { useMemo } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { isConnectionAllowed } from '../../../utils/graphConnectionRules'
import { listTargetPickerOptions } from '../../../utils/targetPickerOptions'
import { Combobox } from '../../shared/Combobox'

export function LinkTargetPicker({
  sourceId,
  value,
  label,
  onPick,
  onClose,
}: {
  /** Réplique d'où part le lien : elle ne se relie pas à elle-même. */
  sourceId: string
  /** Réplique reliée aujourd'hui, marquée dans la liste. */
  value: string | null
  label: string
  onPick: (targetId: string) => void
  onClose: (restoreFocus: boolean) => void
}) {
  const nodes = useGraphStore((s) => s.nodes)
  const options = useMemo(
    () =>
      listTargetPickerOptions(nodes, { includeEnd: false, withDetails: true }).filter((option) =>
        isConnectionAllowed(sourceId, option.value)
      ),
    [nodes, sourceId]
  )
  return (
    <Combobox
      defaultOpen
      options={options}
      value={value}
      aria-label={label}
      placeholder="Titre, locuteur, texte ou id"
      data-testid="link-target-picker"
      onChange={(targetId) => {
        if (targetId !== null) onPick(targetId)
      }}
      onClose={onClose}
    />
  )
}
