/** « Visible par les invités » : ouvre la scène à tout visiteur du site, ou la referme, sur-le-champ. */
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'

import { getDialoguePermissions, putGuestVisibility } from '../../api/dialoguePermissions'
import { RetryNotice } from '../shared/RetryNotice'
import { theme } from '../../theme'
import { failureMessage, getErrorMessage } from '../../types/errors'
import { SCENE_BINDER_QUERY_KEY } from '../../utils/sceneBinderQuery'
import { useHeldFailure } from '../../hooks/useHeldFailure'

export function GuestVisibilityField({ documentId }: { documentId: string }) {
  const queryClient = useQueryClient()
  /** `null` : pas encore lue. */
  const [visible, setVisible] = useState<boolean | null>(null)
  const [loadFailure, setLoadFailure] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const reading = visible === null && loadFailure === null
  const shownFailure = useHeldFailure(loadFailure, reading, documentId)
  const saving = useRef(false)

  useEffect(() => {
    let current = true
    setVisible(null)
    setLoadFailure(null)
    setError(null)
    getDialoguePermissions(documentId).then(
      (permissions) => current && setVisible(permissions.guest_visible),
      (reason: unknown) => current && setLoadFailure(failureMessage('Visibilité illisible', reason)),
    )
    return () => {
      current = false
    }
  }, [documentId, attempt])

  const change = async (next: boolean) => {
    // Pas de `disabled` pendant l'envoi : la case perdrait le focus.
    if (saving.current) return
    saving.current = true
    setError(null)
    setVisible(next)
    try {
      setVisible((await putGuestVisibility(documentId, next)).guest_visible)
      void queryClient.invalidateQueries({ queryKey: SCENE_BINDER_QUERY_KEY })
    } catch (reason) {
      setVisible(!next)
      setError(getErrorMessage(reason))
    } finally {
      saving.current = false
    }
  }

  return (
    <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: `1px solid ${theme.border.primary}` }}>
      <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
        <input
          type="checkbox"
          role="switch"
          checked={visible ?? false}
          disabled={visible === null}
          onChange={(event) => void change(event.target.checked)}
          aria-describedby="guest-visibility-hint"
        />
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
