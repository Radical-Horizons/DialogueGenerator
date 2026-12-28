import { useState } from 'react'
import { updateAccountBudget, type BudgetResponse } from '../../api/costs'
import { useSaveStateAnnouncement } from '../../hooks/useSaveStateAnnouncement'
import { formatCost, formatPercent } from '../../utils/formatCurrency'
import { settingsSaveLabel, type SettingsSaveState } from '../../utils/settingsModel'
import { QuotaField } from '../settings/QuotaField'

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
    <QuotaField
      label={`Quota mensuel de ${username} (USD)`}
      hint={saveState.status === 'idle' ? spent : `${spent} · ${settingsSaveLabel(saveState)}`}
      initialQuota={budget.quota}
      save={(quota) => updateAccountBudget(username, quota)}
      onSaved={onChanged}
      onSaveStateChange={setSaveState}
    />
  )
}
