import { theme } from '../../theme'
import { CreateUserForm } from './CreateUserForm'
import { UserAccountRow } from './UserAccountRow'
import { useUserAccounts } from './useUserAccounts'

export function UserManagementPanel() {
  const { users, isLoading, error, updatingIds, createUser, updateUser } = useUserAccounts()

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
              updating={updatingIds.has(user.id)}
              onUpdate={(patch) => void updateUser(user.id, patch)}
            />
          ))}
        </div>
      )}
    </section>
  )
}
