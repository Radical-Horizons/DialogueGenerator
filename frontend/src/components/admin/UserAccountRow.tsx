import { theme } from '../../theme'
import type { UserResponse } from '../../types/api'
import { accountField } from './userAccountStyles'

/** Un compte : rôle et activation. Promouvoir et désactiver demandent confirmation. */
export function UserAccountRow({
  user,
  updating,
  onUpdate,
}: {
  user: UserResponse
  updating: boolean
  onUpdate: (patch: { role?: 'admin' | 'writer'; is_active?: boolean }) => void
}) {
  const changeRole = (role: 'admin' | 'writer') => {
    if (role === 'admin' && !window.confirm(`Promouvoir ${user.username} administrateur ?`)) return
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
          <option value="writer">Writer</option>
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
    </article>
  )
}
