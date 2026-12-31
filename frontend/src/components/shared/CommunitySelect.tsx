/** Communauté d'une condition ou d'un effet de réputation, lue au catalogue de la scène. */
import { useEffect, type CSSProperties } from 'react'
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'

export function CommunitySelect({
  label,
  value,
  onChange,
  style,
}: {
  label: string
  value: string
  onChange: (name: string) => void
  style?: CSSProperties
}) {
  const communities = useSceneCatalogStore((s) => s.communities)
  const revision = useGddRevisionStore((s) => s.revision)
  // D'ordinaire déjà lu par la fiche de scène : `load` ne redemande alors rien.
  useEffect(() => void useSceneCatalogStore.getState().load(revision), [revision])
  const listed = communities.some((community) => community.name === value)
  return (
    <select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} style={style}>
      <option value="">— communauté —</option>
      {/* Liste non lue, ou communauté sortie du GDD : la valeur écrite reste lisible. */}
      {value && !listed && <option value={value}>{value}</option>}
      {communities.map((community) => (
        <option key={community.name} value={community.name}>
          {community.name}
        </option>
      ))}
    </select>
  )
}
