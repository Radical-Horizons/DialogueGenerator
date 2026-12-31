/** Fiches du GDD qui n'ont pas pu être lues : un seul message pour toutes les catégories, et « Réessayer ». */
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import { useSceneCatalogStore, type CatalogKey } from '../../store/sceneCatalogStore'
import { failureMessage } from '../../types/errors'
import { RetryNotice } from './RetryNotice'

const CATALOG_NAMES: Record<CatalogKey, string> = {
  characters: 'personnages',
  places: 'lieux',
  items: 'objets',
  species: 'espèces',
  communities: 'communautés',
}
const NARRATIVE_NAMES = 'structures, chapitres, scènes'

export function CatalogFailureNotice({
  only,
  narrative = false,
}: {
  /** La seule catégorie que l'écran propose ; sans elle, toutes. */
  only?: CatalogKey
  /** L'écran propose aussi structures, chapitres et scènes. */
  narrative?: boolean
}) {
  const failures = useSceneCatalogStore((s) => s.failures)
  const narrativeFailure = useSceneCatalogStore((s) => (narrative ? s.narrativeFailure : null))
  const busy = useSceneCatalogStore((s) => s.loadingRevision !== null || s.loadingNarrativeRevision !== null)

  const failed = (Object.keys(CATALOG_NAMES) as CatalogKey[]).filter(
    (key) => key in failures && (only === undefined || key === only),
  )
  const names = [...failed.map((key) => CATALOG_NAMES[key]), ...(narrativeFailure !== null ? [NARRATIVE_NAMES] : [])]
  if (names.length === 0) return null

  const retry = () => {
    const { revision } = useGddRevisionStore.getState()
    const { load, loadNarrative } = useSceneCatalogStore.getState()
    void load(revision)
    if (narrative) void loadNarrative(revision)
  }
  return (
    <RetryNotice
      testId="catalog-failure"
      message={failureMessage(
        `Fiches du GDD non chargées (${names.join(', ')})`,
        failed.length > 0 ? failures[failed[0]] : narrativeFailure,
      )}
      onRetry={retry}
      busy={busy}
    />
  )
}
