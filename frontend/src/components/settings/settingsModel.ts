/**
 * Écran « Réglages » (story 20.27, lot A ; board `Reglages`) : `/reglages?section=<id>`.
 * Source unique des sections et des liens qui y mènent. L'id d'une section est aussi son
 * slug d'URL. Apparence arrive avec 20.16, Profils d'auteur avec le lot B.
 */
import { formatCurrency } from '../../utils/formatCurrency'

export const SETTINGS_PATH = '/reglages'
export const SETTINGS_SECTION_PARAM = 'section'

export type SettingsSectionId = 'modeles' | 'notion' | 'raccourcis' | 'compte'

export interface SettingsSection {
  id: SettingsSectionId
  label: string
}

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  { id: 'modeles', label: 'Modèles et budget' },
  { id: 'notion', label: 'Notion et GDD' },
  { id: 'raccourcis', label: 'Raccourcis' },
  { id: 'compte', label: 'Compte' },
]

export const DEFAULT_SETTINGS_SECTION: SettingsSectionId = 'modeles'

/** Section absente ou inconnue : Modèles et budget. */
export function resolveSettingsSection(raw: string | null | undefined): SettingsSection {
  return SETTINGS_SECTIONS.find((s) => s.id === raw) ?? SETTINGS_SECTIONS[0]
}

export function settingsHref(section: SettingsSectionId = DEFAULT_SETTINGS_SECTION): string {
  return `${SETTINGS_PATH}?${SETTINGS_SECTION_PARAM}=${section}`
}

/** État d'enregistrement remonté à la barre d'état (le quota est le seul réglage envoyé au serveur). */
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
