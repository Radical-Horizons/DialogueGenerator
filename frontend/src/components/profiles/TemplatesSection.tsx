/**
 * Section « Templates » de `/profils` (story 20.27 lot B). La création reste « fiche de scène ▾ ›
 * Enregistrer comme template ».
 */
import { TemplateCatalog } from '../generation/TemplateCatalog'
import { TemplatesNarrowProvider } from '../generation/TemplatesNarrowContext'
import { redesignText } from '../../theme/redesignTokens'
import { settingsHairline } from '../settings/settingsStyles'

export function TemplatesSection({ narrow }: { narrow: boolean }) {
  return (
    <div data-testid="templates-section" style={{ borderTop: settingsHairline, paddingTop: 14, maxWidth: 960 }}>
      <p style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
        Un template se crée depuis une scène : fiche de scène ▾ › Enregistrer comme template.
      </p>
      <TemplatesNarrowProvider value={narrow}>
        <TemplateCatalog />
      </TemplatesNarrowProvider>
    </div>
  )
}
