import { redesignRadius, redesignText } from '../../theme/redesignTokens'
import type { BudgetResponse } from '../../api/costs'
import type { UserResponse } from '../../types/api'
import { settingsHairline } from '../settings/settingsStyles'
import { StyledSelect } from '../shared/StyledSelect'
import { AccountQuota } from './AccountQuota'
import { adminButton, adminField, adminFieldLabel } from './adminStyles'

/** `wide` : tout sur une rangée ; `medium` : quota dessous, sur toute la largeur ; `phone` : deux colonnes. */
export type AccountRowLayout = 'wide' | 'medium' | 'phone'

// Le nom prend la place libre : les réglages restent alignés d'un compte à l'autre, sans colonne vide.
const COLUMNS: Record<AccountRowLayout, string> = {
  wide: 'minmax(0, 1fr) 160px 60px 120px minmax(330px, 400px)',
  medium: 'minmax(0, 1fr) 160px 60px 120px',
  phone: 'minmax(0, 1fr) 120px',
}

/** Hauteur du quota : tenue pendant sa lecture, sinon la liste descend quand il arrive. */
const QUOTA_MIN_HEIGHT: Record<AccountRowLayout, number> = { wide: 86, medium: 63, phone: 86 }

/** Un compte : rôle, activation et plafond du mois. Promouvoir et désactiver demandent confirmation. */
export function UserAccountRow({
  user,
  budget,
  budgetPending,
  layout,
  updating,
  onUpdate,
  onBudgetChanged,
}: {
  user: UserResponse
  /** Absent pour un compte inactif, ou tant que les budgets ne sont pas lus. */
  budget: BudgetResponse | undefined
  /** Budgets en cours de lecture. */
  budgetPending: boolean
  layout: AccountRowLayout
  updating: boolean
  onUpdate: (patch: { role?: 'admin' | 'writer'; is_active?: boolean }) => void
  onBudgetChanged: (budget: BudgetResponse) => void
}) {
  const changeRole = (role: 'admin' | 'writer') => {
    if (role === 'admin' && !window.confirm(`Donner le rôle Administrateur à ${user.username} ?`)) return
    onUpdate({ role })
  }
  const toggleActive = () => {
    if (user.is_active && !window.confirm(`Désactiver le compte ${user.username} ?`)) return
    onUpdate({ is_active: !user.is_active })
  }

  const phone = layout === 'phone'

  return (
    <article
      aria-busy={updating}
      style={{
        display: 'grid',
        gridTemplateColumns: COLUMNS[layout],
        gap: 14,
        alignItems: 'center',
        padding: 14,
        border: settingsHairline,
        borderRadius: redesignRadius.control,
        fontSize: '13px',
      }}
    >
      <div style={{ minWidth: 0 }}>
        <strong style={{ fontSize: '14px', fontWeight: 500, color: redesignText.strong, overflowWrap: 'anywhere' }}>
          {user.username}
        </strong>
        <div style={{ color: redesignText.secondary, overflowWrap: 'anywhere' }}>{user.email}</div>
      </div>
      <label style={adminFieldLabel}>
        Rôle
        <StyledSelect
          aria-label={`Rôle de ${user.username}`}
          value={user.role}
          disabled={updating}
          onChange={(event) => changeRole(event.target.value as 'admin' | 'writer')}
          style={{ ...adminField, width: '100%' }}
        >
          <option value="writer">Auteur</option>
          <option value="admin">Administrateur</option>
        </StyledSelect>
      </label>
      <span style={phone ? { gridColumn: 2, gridRow: 1, justifySelf: 'end' } : undefined}>
        {user.is_active ? 'Actif' : 'Inactif'}
      </span>
      <button
        type="button"
        disabled={updating}
        onClick={toggleActive}
        style={{ ...adminButton, alignSelf: phone ? 'end' : undefined }}
      >
        {user.is_active ? 'Désactiver' : 'Réactiver'}
      </button>
      {user.is_active && (budget || budgetPending) && (
        <div
          data-testid="account-quota"
          style={{ minWidth: 0, minHeight: QUOTA_MIN_HEIGHT[layout], gridColumn: layout === 'wide' ? undefined : '1 / -1' }}
        >
          {budget && <AccountQuota username={user.username} budget={budget} onChanged={onBudgetChanged} />}
        </div>
      )}
    </article>
  )
}
