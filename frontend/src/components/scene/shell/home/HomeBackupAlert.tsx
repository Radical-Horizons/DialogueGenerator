/**
 * Sauvegarde manquée, copie hors du serveur en échec ou jamais réglée en production, dite à l'administrateur dès l'Accueil :
 * lui seul peut y remédier, et rien d'autre ne l'amènerait à ouvrir Réglages › Sauvegardes.
 */
import type { CSSProperties } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { SCENE_BACKUPS_QUERY_KEY, getSceneBackups } from '../../../../api/sceneBackups'
import { TOUCH_TARGET_MIN_PX } from '../../../../constants'
import { selectIsActiveAdmin } from '../../../../store/authSelectors'
import { useAuthStore } from '../../../../store/authStore'
import { redesignAccent } from '../../../../theme/redesignTokens'
import { BackupAlertBlock } from '../../../settings/BackupAlertBlock'
import { homeBackupAlert } from '../../../settings/backupsModel'

export function HomeBackupAlert({ compact, style }: { compact: boolean; style?: CSSProperties }) {
  const isAdmin = useAuthStore(selectIsActiveAdmin)
  // Une lecture en échec ne se dit pas ici : l'Accueil a déjà sa propre erreur de listing.
  const { data } = useQuery({
    queryKey: SCENE_BACKUPS_QUERY_KEY,
    queryFn: getSceneBackups,
    enabled: isAdmin,
    retry: false,
  })
  const alert = isAdmin && data ? homeBackupAlert(data) : null
  if (!alert) return null
  return (
    <BackupAlertBlock alert={alert} style={style}>
      <Link
        to="/reglages?section=sauvegardes"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          minHeight: compact ? TOUCH_TARGET_MIN_PX : undefined,
          fontSize: '12.5px',
          color: redesignAccent.text,
        }}
      >
        Ouvrir les sauvegardes
      </Link>
    </BackupAlertBlock>
  )
}
