import { useState } from 'react'
import { updateAccountBudget, type BudgetResponse } from '../../api/costs'
import { useSaveStateAnnouncement } from '../../hooks/useSaveStateAnnouncement'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import { settingsSaveLabel, type SettingsSaveState } from '../../utils/settingsModel'
import { OwnQuotaField } from '../settings/OwnQuotaField'
import { adminMeta } from './adminStyles'

/** Plafond mensuel d'un compte, avec sa dépense du mois puis l'état de l'enregistrement. */
export function AccountQuota({
  username,
  budget,
  onChanged,
}: {
  username: string
  budget: BudgetResponse
  onChanged: (budget: BudgetResponse) => void
}) {
  const [saveState, setSaveState] = useState<SettingsSaveState>({ status: 'idle' })
  useSaveStateAnnouncement(saveState)
  const spent = `Dépensé ce mois : ${formatCost(budget.amount, 'USD')} · ${formatPercent(budget.percentage)}`

  return (
    <OwnQuotaField
      label={`Quota mensuel de ${username} (USD)`}
      hint={
        <span style={adminMeta}>{saveState.status === 'idle' ? spent : `${spent} · ${settingsSaveLabel(saveState)}`}</span>
      }
      budget={budget}
      save={(quota) => updateAccountBudget(username, quota)}
      onSaved={onChanged}
      onSaveStateChange={setSaveState}
    />
  )
}
