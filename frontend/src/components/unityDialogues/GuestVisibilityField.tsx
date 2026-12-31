/** « Visible par les invités » : ouvre la scène à tout visiteur du site, ou la referme, sur-le-champ. */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import {
  getDialoguePermissions,
  putGuestVisibility,
  type DialoguePermissions,
} from '../../api/dialoguePermissions'
import { InactiveAction } from '../shared/InactiveAction'
import { RetryNotice } from '../shared/RetryNotice'
import { theme } from '../../theme'
import { failureMessage, getErrorMessage } from '../../types/errors'
import { OWNER_ONLY_REASON } from '../../utils/inactiveReasons'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'
import { useHeldFailure } from '../../hooks/useHeldFailure'

export function GuestVisibilityField({ documentId }: { documentId: string }) {
  const queryClient = useQueryClient()
  /** `null` : pas encore lues. */
  const [permissions, setPermissions] = useState<DialoguePermissions | null>(null)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reading = permissions === null && loadFailure === null
  const shownFailure = useHeldFailure(loadFailure, reading, documentId)
  const saving = useRef(false)

  useEffect(() => {
    let current = true
    setPermissions(null)
    setLoadFailure(null)
    setError(null)
    getDialoguePermissions(documentId).then(
      (read) => current && setPermissions(read),
      (reason: unknown) => current && setLoadFailure(failureMessage('Visibilité illisible', reason)),
    )
    return () => {
      current = false
    }
  }, [documentId, attempt])

  const change = async (next: boolean) => {
    // Pas de `disabled` pendant l'envoi : la case perdrait le focus.
    if (saving.current || !permissions) return
    saving.current = true
    setError(null)
    setPermissions({ ...permissions, guest_visible: next })
    try {
      setPermissions(await putGuestVisibility(documentId, next))
      void queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY })
    } catch (reason) {
      setPermissions(permissions)
      setError(getErrorMessage(reason))
    } finally {
      saving.current = false
    }
  }

  return (
    <div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
        <InactiveAction reason={permissions && !permissions.can_manage ? OWNER_ONLY_REASON : null}>
          <input
            type="checkbox"
            role="switch"
            checked={permissions?.guest_visible ?? false}
            disabled={permissions === null}
            onChange={(event) => void change(event.target.checked)}
            aria-describedby="guest-visibility-hint"
          />
        </InactiveAction>
        Visible par les invités
      </label>
      <p
        id="guest-visibility-hint"
        style={{ color: theme.text.secondary, fontSize: '0.9rem', margin: '0.4rem 0 0' }}
      >
        Tout visiteur du site peut la lire, sans compte.
      </p>
      {shownFailure ? (
        <RetryNotice message={shownFailure} onRetry={() => setAttempt((n) => n + 1)} busy={reading} />
      ) : null}
      {error ? (
        <p role="alert" style={{ color: theme.state.error.color, margin: '0.4rem 0 0' }}>
          {error}
        </p>
      ) : null}
    </div>
  )
}
