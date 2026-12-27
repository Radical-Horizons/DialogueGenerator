import { useCallback, useEffect, useState } from 'react'
import axios from 'axios'
import { useNavigate } from 'react-router-dom'
import * as usersApi from '../../api/users'
import { useAuthStore } from '../../store/authStore'
import type { UserResponse } from '../../types/api'

const ACCOUNT_FIELDS = ['username', 'email', 'password'] as const
export type AccountField = (typeof ACCOUNT_FIELDS)[number]
export type AccountFieldErrors = Partial<Record<AccountField, string>>

interface ApiErrorInfo {
  message: string
  fieldErrors: AccountFieldErrors
}

function apiErrorInfo(error: unknown): ApiErrorInfo {
  if (!axios.isAxiosError(error)) {
    return { message: 'Une erreur est survenue. Réessayez.', fieldErrors: {} }
  }
  const { message, details } = error.response?.data?.error ?? {}
  const fieldErrors: AccountFieldErrors = {}
  for (const field of ACCOUNT_FIELDS) {
    if (typeof details?.[field] === 'string') fieldErrors[field] = details[field]
  }
  return { message: typeof message === 'string' ? message : 'Erreur de validation.', fieldErrors }
}

function sortUsers(users: UserResponse[]): UserResponse[] {
  return [...users].sort((left, right) =>
    left.username.localeCompare(right.username, 'fr', { sensitivity: 'base' }),
  )
}

/** Comptes de l'application, triés par nom. Un 403 dit que la session n'est plus admin : retour à l'accueil. */
export function useUserAccounts() {
  const navigate = useNavigate()
  const { user: currentUser, fetchCurrentUser } = useAuthStore()
  const [users, setUsers] = useState<UserResponse[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [updatingIds, setUpdatingIds] = useState<ReadonlySet<string>>(new Set())

  /** Relit l'identité ; en échec, `fetchCurrentUser` a déjà basculé la session en invité. */
  const refreshIdentity = useCallback(() => fetchCurrentUser().catch(() => undefined), [fetchCurrentUser])

  const report = useCallback(
    async (failure: unknown): Promise<AccountFieldErrors> => {
      if (axios.isAxiosError(failure) && failure.response?.status === 403) {
        await refreshIdentity()
        navigate('/', { replace: true })
        return {}
      }
      const { message, fieldErrors } = apiErrorInfo(failure)
      setError(message)
      return fieldErrors
    },
    [refreshIdentity, navigate],
  )

  useEffect(() => {
    const load = async () => {
      setIsLoading(true)
      setError(null)
      try {
        setUsers(sortUsers(await usersApi.listUsers()))
      } catch (failure) {
        await report(failure)
      } finally {
        setIsLoading(false)
      }
    }
    void load()
  }, [report])

  /** Rend `null` une fois le compte créé, sinon les erreurs par champ. */
  const createUser = async (account: Record<AccountField, string>): Promise<AccountFieldErrors | null> => {
    setError(null)
    try {
      const created = await usersApi.createUser(account)
      setUsers((current) => sortUsers([...current, created]))
      return null
    } catch (failure) {
      return report(failure)
    }
  }

  const updateUser = async (
    userId: string,
    patch: { role?: 'admin' | 'writer'; is_active?: boolean },
  ): Promise<void> => {
    setUpdatingIds((current) => new Set(current).add(userId))
    setError(null)
    try {
      const updated = await usersApi.updateUser(userId, patch)
      setUsers((current) => sortUsers(current.map((user) => (user.id === updated.id ? updated : user))))
      if (currentUser?.id === updated.id) await refreshIdentity()
    } catch (failure) {
      await report(failure)
    } finally {
      setUpdatingIds((current) => new Set([...current].filter((id) => id !== userId)))
    }
  }

  return { users, isLoading, error, updatingIds, createUser, updateUser }
}
