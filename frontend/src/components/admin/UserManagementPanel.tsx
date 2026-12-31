import { useAppPageSize } from '../../hooks/useAppPageSize'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { redesignSpacing } from '../../theme/redesignTokens'
import { adminBlock, adminBlockTitle, adminError } from './adminStyles'
import { CreateUserForm } from './CreateUserForm'
import { UserAccountRow, type AccountRowLayout } from './UserAccountRow'
import { useAccountBudgets } from './useAccountBudgets'
import { useUserAccounts } from './useUserAccounts'

/** Colonne de l'écran déduite, il reste alors 890 px : la largeur d'un compte sur une rangée. */
const ONE_LINE_QUERY = '(min-width: 1280px)'

export function UserManagementPanel() {
  const { compact } = useAppPageSize()
  const oneLine = useMediaQuery(ONE_LINE_QUERY)
  const layout: AccountRowLayout = compact ? 'phone' : oneLine ? 'wide' : 'medium'
  const { users, isLoading, error, updatingIds, createUser, updateUser } = useUserAccounts()
  const activeUsernames = users.filter((user) => user.is_active).map((user) => user.username).join('\n')
  const { budgets, failed: budgetsFailed, setBudget } = useAccountBudgets(activeUsernames)

  return (
    <>
      <CreateUserForm disabled={isLoading} onCreate={createUser} />

      {error && (
        <p role="alert" style={adminError}>
          {error}
        </p>
      )}

      {budgetsFailed && <p role="status">Quotas des comptes illisibles. Recharger la page.</p>}

      {isLoading ? (
        <p role="status">Chargement des utilisateurs…</p>
      ) : users.length === 0 ? (
        <p>Aucun utilisateur.</p>
      ) : (
        <section aria-labelledby="user-accounts-title" style={{ ...adminBlock, display: 'grid', gap: redesignSpacing.sm }}>
          <h2 id="user-accounts-title" style={{ ...adminBlockTitle, margin: 0 }}>
            COMPTES
          </h2>
          {users.map((user) => (
            <UserAccountRow
              key={user.id}
              user={user}
              budget={budgets[user.username]}
              budgetPending={!budgetsFailed && !budgets[user.username]}
              layout={layout}
              updating={updatingIds.has(user.id)}
              onUpdate={(patch) => void updateUser(user.id, patch)}
              onBudgetChanged={(budget) => setBudget(user.username, budget)}
            />
          ))}
        </section>
      )}
    </>
  )
}
