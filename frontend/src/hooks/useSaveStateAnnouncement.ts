import { useEffect, useRef } from 'react'
import { announce } from '../store/announcerStore'
import { settingsSaveAnnouncement, type SettingsSaveState } from '../utils/settingsModel'

/**
 * Lit l'échec d'enregistrement d'un réglage, puis sa reprise ; jamais une sauvegarde ordinaire. Le même
 * échec répété à chaque frappe ne se lit qu'une fois : l'erreur affichée sous le champ n'a donc pas de rôle `alert`.
 */
export function useSaveStateAnnouncement(state: SettingsSaveState): void {
  const failure = useRef<string | null>(null)
  useEffect(() => {
    const message = settingsSaveAnnouncement(state, failure.current !== null)
    if (message && message !== failure.current) announce(message, 'save', { urgent: state.status === 'error' })
    if (state.status !== 'saving') failure.current = state.status === 'error' ? message : null
  }, [state])
}
