/** Quota propre d'un compte, et le retour au quota de l'équipe (`save(null)`). */
import type { BudgetResponse } from '../../types/costs'
import { getErrorMessage } from '../../types/errors'
import { redesignSpacing } from '../../theme/redesignTokens'
import { FOLLOWS_TEAM_QUOTA_REASON } from '../../utils/inactiveReasons'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { InactiveAction } from '../shared/InactiveAction'
import { QuotaField } from './QuotaField'

interface OwnQuotaFieldProps {
  label: string
  hint: string
  budget: BudgetResponse
  save: (quota: number | null) => Promise<BudgetResponse>
  onSaved: (budget: BudgetResponse) => void
  onSaveStateChange?: (state: SettingsSaveState) => void
}

export function OwnQuotaField({ label, hint, budget, save, onSaved, onSaveStateChange }: OwnQuotaFieldProps) {
  const followTeam = async () => {
    onSaveStateChange?.({ status: 'saving' })
    try {
      onSaved(await save(null))
      onSaveStateChange?.({ status: 'saved', at: new Date() })
    } catch (err: unknown) {
      onSaveStateChange?.({ status: 'error', reason: getErrorMessage(err) })
    }
  }

  return (
    <div>
      <QuotaField
        label={label}
        hint={hint}
        savedQuota={budget.quota}
        inherited={!budget.own_quota}
        save={save}
        onSaved={onSaved}
        onSaveStateChange={onSaveStateChange}
      />
      <InactiveAction reason={budget.own_quota ? null : FOLLOWS_TEAM_QUOTA_REASON}>
        <button type="button" onClick={() => void followTeam()} style={{ marginTop: redesignSpacing.sm }}>
          Suivre le quota de l&apos;équipe
        </button>
      </InactiveAction>
    </div>
  )
}
