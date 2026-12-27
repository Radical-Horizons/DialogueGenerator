import { useSceneHomeStore } from '../../../../store/sceneHomeStore'
import { redesignControl, redesignFont, redesignText } from '../../../../theme/redesignTokens'
import { secondaryText } from './homeStyles'

/** Aucune scène sous les filtres : la recherche du serveur peut encore en trouver, sinon « Retirer les filtres ». */
export function NoSceneMatches({
  searchPending,
  canCreate,
  compact,
}: {
  searchPending: boolean
  canCreate: boolean
  compact: boolean
}) {
  const clearFilters = useSceneHomeStore((s) => s.clearFilters)
  if (searchPending) {
    return (
      <p data-testid="scene-home-searching" role="status" style={{ ...secondaryText, padding: '34px 0' }}>
        Recherche…
      </p>
    )
  }
  return (
    <div
      data-testid="scene-home-no-match"
      style={{ padding: '34px 0', display: 'flex', flexDirection: 'column', gap: 9, maxWidth: 520 }}
    >
      <span style={{ fontFamily: redesignFont.serif, fontSize: '20px', color: redesignText.strong }}>
        Aucune scène ne correspond.
      </span>
      <p style={secondaryText}>
        Les scènes qui répondent à la recherche et aux filtres s'affichent ici.
        {canCreate && ' Retirer un filtre, ou créer une nouvelle scène.'}
      </p>
      <button
        type="button"
        data-testid="scene-home-clear-filters"
        onClick={clearFilters}
        style={{
          alignSelf: 'flex-start',
          marginTop: 5,
          height: compact ? 44 : 30,
          padding: '0 12px',
          borderRadius: 6,
          border: `1px solid ${redesignControl.border}`,
          background: 'transparent',
          color: redesignText.body,
          fontFamily: 'inherit',
          fontSize: '12.5px',
          cursor: 'pointer',
        }}
      >
        Retirer les filtres
      </button>
    </div>
  )
}
