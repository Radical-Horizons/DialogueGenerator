import { theme } from '../../theme'
import type { BudgetResponse } from '../../api/costs'
import type { UserResponse } from '../../types/api'
import { AccountQuota } from './AccountQuota'
import { accountField } from './userAccountStyles'

/** Un compte : rôle, activation et plafond du mois. Promouvoir et désactiver demandent confirmation. */
export function UserAccountRow({
  user,
  budget,
  updating,
  onUpdate,
  onBudgetChanged,
}: {
  user: UserResponse
  /** Absent pour un compte inactif, ou tant que les budgets ne sont pas lus. */
  budget: BudgetResponse | undefined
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

  return (
    <article
      aria-busy={updating}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
        gap: '0.75rem',
        alignItems: 'center',
        padding: '0.9rem',
        background: theme.background.panel,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: 8,
      }}
    >
      <div>
        <strong>{user.username}</strong>
        <div style={{ color: theme.text.secondary }}>{user.email}</div>
      </div>
      <label>
        Rôle
        <select
          aria-label={`Rôle de ${user.username}`}
          value={user.role}
          disabled={updating}
          onChange={(event) => changeRole(event.target.value as 'admin' | 'writer')}
          style={{ ...accountField, display: 'block', width: '100%' }}
        >
          <option value="writer">Auteur</option>
          <option value="admin">Administrateur</option>
        </select>
      </label>
      <span>{user.is_active ? 'Actif' : 'Inactif'}</span>
      <button
        type="button"
        disabled={updating}
        onClick={toggleActive}
        style={{ ...accountField, cursor: 'pointer' }}
      >
        {user.is_active ? 'Désactiver' : 'Réactiver'}
      </button>
      {user.is_active && budget && (
        <AccountQuota username={user.username} budget={budget} onChanged={onBudgetChanged} />
      )}
    </article>
  )
}
