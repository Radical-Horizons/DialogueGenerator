/** Prompt système ou catalogues absents : une génération est refusée ou moins bien renseignée, Réglages le dit. */
import { useQuery } from '@tanstack/react-query'
import { getServerProblems, SERVER_HEALTH_QUERY_KEY } from '../../api/serverHealth'
import { BackupAlertBlock } from './BackupAlertBlock'

export function ServerProblemsAlert() {
  const { data: problems = [] } = useQuery({ queryKey: SERVER_HEALTH_QUERY_KEY, queryFn: getServerProblems })
  if (problems.length === 0) return null
  return (
    <div style={{ marginBottom: 14 }}>
      <BackupAlertBlock
        alert={{ title: 'Problème sur le serveur', text: `${problems.join('. ')}. Prévenir l’administrateur.` }}
      />
    </div>
  )
}
