/**
 * Écran « Réglages » (story 20.27, lot A ; board `Reglages`) : `/reglages?section=<id>`.
 * Source unique des sections et des liens qui y mènent. L'id d'une section est aussi son
 * slug d'URL. Apparence (20.16) en tête, ouverte à l'invité ; Profils d'auteur a son écran (lot B).
 */
import { formatCurrency } from '../../utils/formatCurrency'

export const SETTINGS_PATH = '/reglages'
export const SETTINGS_SECTION_PARAM = 'section'

export type SettingsSectionId = 'apparence' | 'modeles' | 'notion' | 'sauvegardes' | 'raccourcis' | 'compte'

export interface SettingsSection {
  id: SettingsSectionId
  label: string
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'apparence', label: 'Apparence' },
  { id: 'modeles', label: 'Modèles et budget' },
  { id: 'notion', label: 'Notion et GDD' },
  { id: 'sauvegardes', label: 'Sauvegardes' },
  { id: 'raccourcis', label: 'Raccourcis' },
  { id: 'compte', label: 'Compte' },
]

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = 'modeles'

/** Section absente ou inconnue : Modèles et budget. */
export function resolveSettingsSection(raw: string | null | undefined): SettingsSection {
  return (
    SETTINGS_SECTIONS.find((s) => s.id === raw) ??
    SETTINGS_SECTIONS.find((s) => s.id === DEFAULT_SETTINGS_SECTION) ??
    SETTINGS_SECTIONS[0]
  )
}

/** Sections lisibles sans compte : rien de partagé n'y est écrit. */
export const GUEST_OPEN_SETTINGS_SECTIONS: ReadonlySet<SettingsSectionId> = new Set(['apparence', 'raccourcis'])

/** Sections de la colonne : l'invité n'a pas accès aux archives, qui portent les scènes de tous. */
export function visibleSettingsSections(isGuest: boolean): readonly SettingsSection[] {
  return isGuest ? SETTINGS_SECTIONS.filter((s) => s.id !== 'sauvegardes') : SETTINGS_SECTIONS
}

/** Phrase sous le titre ; aucune pour les raccourcis, qui ne se règlent pas. */
export function settingsSectionHint(section: SettingsSectionId): string | null {
  if (section === 'raccourcis') return null
  return section === 'sauvegardes'
    ? 'Toutes les scènes, chaque nuit, sans rien faire.'
    : "Chaque réglage s'applique aussitôt et s'enregistre seul."
}

export function settingsHref(section: SettingsSectionId = DEFAULT_SETTINGS_SECTION): string {
  return `${SETTINGS_PATH}?${SETTINGS_SECTION_PARAM}=${section}`
}

/** État d'enregistrement remonté à la barre d'état (quota, réglages de génération, apparence). */
export type SettingsSaveState =
  | { status: 'idle' }
  | { status: 'saving' }
  | { status: 'saved'; at: Date }
  | { status: 'error'; reason: string }

function clock(at: Date): string {
  return `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
}

/** Libellé mono de la barre d'état. Au repos, rien n'attend d'être enregistré. */
export function settingsSaveLabel(state: SettingsSaveState): string {
  switch (state.status) {
    case 'saving':
      return 'ENREGISTREMENT…'
    case 'saved':
      return `ENREGISTRÉ · ${clock(state.at)}`
    case 'error':
      return `NON ENREGISTRÉ · ${state.reason}`
    default:
      return 'ENREGISTRÉ'
  }
}

/** Quota mensuel en dollars : message à dire sous le champ, ou null s'il est valide. */
export function validateQuota(quotaValue: number): string | null {
  if (isNaN(quotaValue) || !isFinite(quotaValue)) {
    return 'Le quota doit être un nombre valide'
  }
  if (quotaValue < 0) {
    return 'Le quota doit être un nombre positif ou zéro'
  }
  const MIN_QUOTA = 0.01
  if (quotaValue > 0 && quotaValue < MIN_QUOTA) {
    return `Le quota minimum est ${formatCurrency(MIN_QUOTA, 'USD')} (1 centime)`
  }
  const MAX_QUOTA = 10000.0
  if (quotaValue > MAX_QUOTA) {
    return `Le quota maximum est ${formatCurrency(MAX_QUOTA, 'USD')} par mois. Contactez l'administrateur pour un quota supérieur.`
  }
  return null
}
