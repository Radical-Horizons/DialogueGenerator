/**
 * Section « Templates » de `/profils` : le catalogue, ses fenêtres à la largeur du téléphone
 * (`narrow`). La création reste « fiche de scène ▾ › Enregistrer comme template ».
 */
import { TemplateCatalog } from '../generation/TemplateCatalog'
import { TemplatesNarrowProvider } from '../generation/TemplatesNarrowContext'
import { redesignText } from '../../theme/redesignTokens'
import { settingsHairline } from '../settings/settingsStyles'

/** Espaces insécables : au téléphone, un guillemet passait seul à la ligne. */
const CREATE_HINT =
  'Pour créer un template\u00a0: dans une scène, «\u00a0fiche de scène\u00a0», puis «\u00a0Enregistrer comme template\u00a0».'

/** Liste (400) et détail (754) : au-delà, la barre et les filets couraient seuls jusqu'au bord de l'écran. */
const SECTION_MAX_WIDTH = 1154

export function TemplatesSection({ stacked, narrow }: { stacked: boolean; narrow: boolean }) {
  return (
    <div data-testid="templates-section" style={{ maxWidth: SECTION_MAX_WIDTH, borderTop: settingsHairline, paddingTop: 14 }}>
      <p style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
        {CREATE_HINT}
      </p>
      <TemplatesNarrowProvider value={narrow}>
        <TemplateCatalog stacked={stacked} />
      </TemplatesNarrowProvider>
    </div>
  )
}
