/** Colonne gauche de `/profils` : sections avec leur sous-titre mono. */
import { AppSectionLinks, AppSideColumn } from '../layout/AppSideColumn'
import { PROFILES_SECTIONS, profilesHref, type ProfilesSectionId } from './profilesModel'

export interface ProfilesSectionsColumnProps {
  currentId: ProfilesSectionId
  /** Sous-titre mono par section (« n VOIX », « n TEMPLATES »). */
  subtitles: Partial<Record<ProfilesSectionId, string>>
  stacked: boolean
}

export function ProfilesSectionsColumn({ currentId, subtitles, stacked }: ProfilesSectionsColumnProps) {
  return (
    <AppSideColumn label="Sections des profils d'auteur" title="PROFILS D'AUTEUR" stacked={stacked}>
      <AppSectionLinks
        label="Profils d'auteur"
        testIdPrefix="profiles-nav"
        currentId={currentId}
        stacked={stacked}
        sections={PROFILES_SECTIONS.map(({ id, label }) => ({ id, label, to: profilesHref(id), sub: subtitles[id] }))}
      />
    </AppSideColumn>
  )
}
