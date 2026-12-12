/**
 * Ouvrir les Réglages (story 20.27). Simple navigation : quitter une scène démonte le graphe,
 * dont `useDialogueLoader` enregistre ce qui reste (une seule voie, story 20.27 lot B).
 */
import { useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { settingsHref, type SettingsSectionId } from '../components/settings/settingsModel'

export function useOpenSettings(section?: SettingsSectionId) {
  const navigate = useNavigate()

  const openSettings = useCallback(() => {
    navigate(settingsHref(section))
  }, [navigate, section])

  return { openSettings }
}
