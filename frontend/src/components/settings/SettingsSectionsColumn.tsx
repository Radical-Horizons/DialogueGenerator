/** Colonne gauche du board `Reglages` : sections avec leur sous-titre mono. */
import { SETTINGS_SECTIONS, settingsHref, type SettingsSectionId } from '../../utils/settingsModel'
import { AppSectionLinks, AppSideColumn } from '../layout/AppSideColumn'

export interface SettingsSectionsColumnProps {
  currentId: SettingsSectionId
  /** Sous-titre mono par section (nom du modèle, « n FICHES », « REPRISE »). */
  subtitles: Partial<Record<SettingsSectionId, string>>
  stacked: boolean
}

export function SettingsSectionsColumn({ currentId, subtitles, stacked }: SettingsSectionsColumnProps) {
  return (
    <AppSideColumn label="Sections des réglages" title="RÉGLAGES" stacked={stacked}>
      <AppSectionLinks
        label="Réglages"
        testIdPrefix="settings-nav"
        currentId={currentId}
        stacked={stacked}
        sections={SETTINGS_SECTIONS.map(({ id, label }) => ({ id, label, to: settingsHref(id), sub: subtitles[id] }))}
      />
    </AppSideColumn>
  )
}
