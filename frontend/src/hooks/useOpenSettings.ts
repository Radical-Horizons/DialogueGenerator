/**
 * Ouvrir les Réglages depuis une scène (story 20.27) : l'écran remplace la scène et démonte le
 * graphe avec son minuteur d'enregistrement. La saisie encore en attente est donc enregistrée
 * avant de partir (même voie que « Nouvelle scène »).
 */
import { useCallback, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { saveGraphBeforeLeaving } from '../store/utils/saveGraphBeforeLeaving'
import { settingsHref, type SettingsSectionId } from '../components/settings/settingsModel'

export function useOpenSettings(section?: SettingsSectionId) {
  const navigate = useNavigate()

  const openSettings = useCallback(async () => {
    try {
      await saveGraphBeforeLeaving()
    } catch (err) {
      // L'échec est déjà dit par l'indicateur d'enregistrement ; on part quand même.
      console.warn('Enregistrement avant les Réglages incomplet :', err)
    }
    navigate(settingsHref(section))
  }, [navigate, section])

  /** Pour un `<Link>` : un clic gauche simple enregistre d'abord ; CTRL+clic, etc. restent natifs. */
  const onLinkClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      event.preventDefault()
      void openSettings()
    },
    [openSettings],
  )

  return { openSettings, onLinkClick }
}
