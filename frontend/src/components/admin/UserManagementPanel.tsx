import { theme } from '../../theme'
import { CreateUserForm } from './CreateUserForm'
import { UserAccountRow } from './UserAccountRow'
import { useAccountBudgets } from './useAccountBudgets'
import { useUserAccounts } from './useUserAccounts'

export function UserManagementPanel() {
  const { users, isLoading, error, updatingIds, createUser, updateUser } = useUserAccounts()
  const activeUsernames = users.filter((user) => user.is_active).map((user) => user.username).join('\n')
  const { budgets, failed: budgetsFailed, setBudget } = useAccountBudgets(activeUsernames)

  return (
    <section aria-labelledby="user-management-title" style={{ boxSizing: 'border-box', color: theme.text.primary }}>
      <h2 id="user-management-title" style={{ marginTop: 0, fontSize: '1.15rem' }}>
        Gestion des utilisateurs
      </h2>

      <CreateUserForm disabled={isLoading} onCreate={createUser} />

      {error && (
        <div
          role="alert"
          style={{
            padding: '0.75rem',
            marginBottom: '1rem',
            color: theme.state.error.color,
            background: theme.state.error.background,
            border: `1px solid ${theme.state.error.border}`,
          }}
        >
          {error}
        </div>
      )}

      {budgetsFailed && <p role="status">Les quotas des comptes n’ont pas pu être lus. Rechargez la page.</p>}

      {isLoading ? (
        <p role="status">Chargement des utilisateurs…</p>
      ) : users.length === 0 ? (
        <p>Aucun utilisateur.</p>
      ) : (
        <div aria-label="Comptes utilisateurs" style={{ display: 'grid', gap: '0.75rem' }}>
          {users.map((user) => (
            <UserAccountRow
              key={user.id}
              user={user}
              budget={budgets[user.username]}
              updating={updatingIds.has(user.id)}
              onUpdate={(patch) => void updateUser(user.id, patch)}
              onBudgetChanged={(budget) => setBudget(user.username, budget)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
