/**
 * Écran « Profils d'auteur » (story 20.27, lot B) : `/profils?section=voix|templates`.
 * Source unique des sections, des liens qui y mènent et des groupes de voix. L'id d'une
 * section est aussi son slug d'URL ; absente ou inconnue → Voix.
 */
import type { AuthorProfile, PrebuiltAuthorProfile } from '../../api/authorProfiles'

export const PROFILES_PATH = '/profils'
export const PROFILES_SECTION_PARAM = 'section'

export type ProfilesSectionId = 'voix' | 'templates'

export interface ProfilesSection {
  id: ProfilesSectionId
  label: string
}

export const PROFILES_SECTIONS: readonly ProfilesSection[] = [
  { id: 'voix', label: "Voix d'écriture" },
  { id: 'templates', label: 'Templates' },
]

export const DEFAULT_PROFILES_SECTION: ProfilesSectionId = 'voix'

export function resolveProfilesSection(raw: string | null | undefined): ProfilesSection {
  return PROFILES_SECTIONS.find((s) => s.id === raw) ?? PROFILES_SECTIONS[0]
}

export function profilesHref(section: ProfilesSectionId = DEFAULT_PROFILES_SECTION): string {
  return `${PROFILES_PATH}?${PROFILES_SECTION_PARAM}=${section}`
}

/** Délai d'enregistrement après la dernière frappe (même modèle que le budget des Réglages). */
export const VOICE_SAVE_DELAY_MS = 800
/** `AUTHOR_PROFILE_CONTENT_MAX_LENGTH` du serveur : au-delà, chaque enregistrement échouerait. */
export const VOICE_CONTENT_MAX_LENGTH = 20_000

export const VOICE_NAME_REQUIRED = 'Le nom ne peut pas être vide : rien n’est enregistré.'

/** Une voix sélectionnée : enregistrée (la mienne ou celle de l'équipe) ou fournie. */
export type VoiceSelection = { kind: 'own'; id: string } | { kind: 'prebuilt'; id: string }

export interface VoiceGroups {
  mine: AuthorProfile[]
  team: AuthorProfile[]
  prebuilt: PrebuiltAuthorProfile[]
}

function byName<T extends { name: string }>(a: T, b: T): number {
  return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' })
}

/**
 * MES VOIX, ÉQUIPE, VOIX FOURNIES. `relation` ne commande aucun droit (qui voit modifie) : il
 * ne sert qu'à ranger. Une voix sans propriétaire (`legacy`) appartient à l'équipe.
 */
export function groupVoices(profiles: AuthorProfile[], prebuilt: PrebuiltAuthorProfile[]): VoiceGroups {
  return {
    mine: profiles.filter((p) => p.relation === 'owned').sort(byName),
    team: profiles.filter((p) => p.relation !== 'owned').sort(byName),
    prebuilt: [...prebuilt].sort(byName),
  }
}

/** Nom de la copie d'une voix fournie. */
export function duplicatedVoiceName(name: string): string {
  return `${name} (copie)`
}
