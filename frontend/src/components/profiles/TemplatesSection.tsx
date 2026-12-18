/**
 * Section « Templates » de `/profils` (story 20.27 lot B) : le catalogue de `PresetSelector` en
 * mode gestion (statut, filtres, édition, suppression, Suggestions, Essai A/B), sans rien
 * appliquer. La création reste « fiche de scène ▾ › Enregistrer comme template ».
 */
import { useNavigate } from 'react-router-dom'
import { PresetSelector } from '../generation/PresetSelector'
import { TemplatesNarrowProvider } from '../generation/TemplatesNarrowContext'
import { redesignText } from '../../theme/redesignTokens'
import { settingsHairline } from '../settings/settingsStyles'

/**
 * Un arbre de l'essai A/B s'ouvre dans la section Graphe de `/`, réglage « Ancien éditeur »
 * masqué compris (`ab=1`, `DashboardRoute`) : ce n'est pas une scène.
 */
export const AB_TREE_HREF = '/?section=graph&ab=1'

export function TemplatesSection({ narrow }: { narrow: boolean }) {
  const navigate = useNavigate()
  return (
    <div data-testid="templates-section" style={{ borderTop: settingsHairline, paddingTop: 14, maxWidth: 960 }}>
      <p style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
        Un template se crée depuis une scène : fiche de scène ▾ › Enregistrer comme template.
      </p>
      <TemplatesNarrowProvider value={narrow}>
        <PresetSelector mode="manage" onAbGraphOpened={() => navigate(AB_TREE_HREF)} />
      </TemplatesNarrowProvider>
    </div>
  )
}
