/** Fiches écartées par l'auteur (board `Contexte`, story 15.5) : la recherche ne les propose plus. */
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../store/graphStore'
import { redesignText } from '../../../theme/redesignTokens'
import type { PromptPreviewItem } from '../../../types/graph'
import { listFiches, restoreFiche, sceneDroppedFiches } from '../../../utils/sceneFicheChoices'
import { pageKey } from '../../../utils/sceneSearch'
import { speakerKey } from '../../../utils/sceneDramatis'
import type { SceneSheet } from '../../../utils/sceneSheet'
import { isPlaceRegion } from './contextFicheRows'
import { CATEGORY_TAGS, drawerLinkStyle, monoCaps } from './contextDrawerStyles'

export function DroppedFiches({ sheet, sent }: { sheet: SceneSheet; sent: PromptPreviewItem[] }) {
  const readOnly = useSceneReadOnly()
  const updateScene = useGraphStore((s) => s.updateScene)
  const region = sent.find((item) => isPlaceRegion(item, sheet))
  // La région du lieu part quand même : la dire écartée serait faux tant que le lieu ne change pas.
  const dropped = listFiches(sceneDroppedFiches(sheet)).filter(
    ({ type, name, element }) =>
      type !== 'locations' ||
      !region ||
      (region.fiche_id
        ? pageKey(region.fiche_id) !== pageKey(element.id)
        : speakerKey(region.name) !== speakerKey(name)),
  )
  if (dropped.length === 0) return null
  return (
    <div role="group" aria-label="Fiches écartées" style={{ margin: '9px 0 0 17px' }}>
      <div style={{ ...monoCaps(10, '0.08em'), paddingBottom: 2 }}>ÉCARTÉES · {dropped.length}</div>
      <p style={{ margin: '0 0 2px', fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
        La recherche ne les proposera plus pour cette scène.
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {dropped.map(({ type, name, element }) => (
          <li key={element.id} style={{ display: 'flex', alignItems: 'center', gap: 9, minHeight: 25 }}>
            <span
              style={{
                minWidth: 0,
                fontSize: '13px',
                color: redesignText.secondary,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {name}
            </span>
            <span style={monoCaps(10, '0.06em')}>{CATEGORY_TAGS[type] ?? ''}</span>
            <span style={{ flex: 1 }} />
            {!readOnly && (
              <button
                type="button"
                style={{ ...drawerLinkStyle, minHeight: 24 }}
                aria-label={`Remettre ${name}`}
                onClick={() => updateScene((current) => restoreFiche(current, element.id))}
              >
                remettre
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
