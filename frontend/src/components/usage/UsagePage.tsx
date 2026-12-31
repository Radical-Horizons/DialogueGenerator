/**
 * Écran « Usage et coûts » (`/usage`) : le tableau de bord dans la coque commune. La colonne mène aux
 * parties de la page dès qu'il y a des appels ; empilée, elle ne garde que la navigation.
 */
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import type { LLMUsageStatistics } from '../../api/llmUsage'
import { useAppPageSize } from '../../hooks/useAppPageSize'
import { groupThousands } from '../../utils/scriptPath'
import { SCENE_PATH } from '../../utils/sceneRoute'
import { AppPageShell } from '../layout/AppPageShell'
import { AppSectionLinks, AppSideColumn } from '../layout/AppSideColumn'
import { USAGE_PATH } from '../layout/pagePaths'
import { UsageDashboard } from './UsageDashboard'

const PARTS = [
  { id: 'budget', label: 'Budget du mois' },
  { id: 'appels', label: 'Appels de la période' },
  { id: 'evolution', label: 'Évolution par jour' },
  { id: 'durees', label: 'Durées' },
  { id: 'historique', label: 'Historique des appels' },
].map((part) => ({ ...part, to: `${USAGE_PATH}#${part.id}` }))

const day = (iso: string) => iso.split('-').reverse().join('/')

function periodLabel({ start_date, end_date }: LLMUsageStatistics): string {
  return start_date && end_date ? ` · DU ${day(start_date)} AU ${day(end_date)}` : ''
}

export function UsagePage() {
  const { stacked, compact } = useAppPageSize()
  const [statistics, setStatistics] = useState<LLMUsageStatistics | null>(null)
  const calls = statistics?.calls_count ?? 0
  const hasCalls = calls > 0

  // Le lien peut viser une partie qui n'est affichée qu'une fois les appels lus (F5, adresse collée).
  // Une fois par navigation : un filtre qui repasse par zéro appel ne ramène pas l'auteur à cette partie.
  const { hash, key } = useLocation()
  const servedKey = useRef<string | null>(null)
  useEffect(() => {
    if (!hash || !hasCalls || servedKey.current === key) return
    const part = document.getElementById(hash.slice(1))
    if (!part) return
    servedKey.current = key
    part.scrollIntoView({ block: 'start' })
  }, [hash, key, hasCalls])

  return (
    <AppPageShell
      testId="usage-page"
      stacked={stacked}
      compact={compact}
      home={{ label: 'TOUTES LES SCÈNES', to: SCENE_PATH }}
      sectionLabel="Usage et coûts"
      sectionTestId="usage-breadcrumb"
      column={
        <AppSideColumn label="Parties de la page" title={stacked ? undefined : 'USAGE ET COÛTS'} stacked={stacked}>
          {!stacked && hasCalls && (
            <AppSectionLinks label="Dans cette page" testIdPrefix="usage-nav" currentId={null} stacked={false} sections={PARTS} />
          )}
        </AppSideColumn>
      }
      status={
        <span data-testid="usage-status">
          {statistics ? `${groupThousands(calls)} ${calls > 1 ? 'APPELS' : 'APPEL'}${periodLabel(statistics)}` : 'USAGE ET COÛTS'}
        </span>
      }
      askScreen="usage"
      bare
    >
      <UsageDashboard onStatistics={setStatistics} />
    </AppPageShell>
  )
}
