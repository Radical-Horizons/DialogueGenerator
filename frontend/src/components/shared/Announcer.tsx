/**
 * Zones d'annonce de l'application, montées une fois dans `App` : elles existent avant leur contenu,
 * sinon un lecteur d'écran ne lit pas ce qui y arrive. Chaque message s'ajoute aux précédents
 * (`aria-atomic` faux) : deux événements rapprochés se lisent l'un après l'autre.
 */
import { useEffect } from 'react'
import { forgetAnnouncement, useAnnouncerStore, type Announcement } from '../../store/announcerStore'
import { visuallyHidden } from '../../theme/visuallyHidden'

/** Assez pour être lu ; ensuite, qui parcourt la page ne doit plus tomber dessus. */
export const ANNOUNCEMENT_MS = 10_000

function Spoken({ id, message }: Pick<Announcement, 'id' | 'message'>) {
  useEffect(() => {
    const timer = window.setTimeout(() => forgetAnnouncement(id), ANNOUNCEMENT_MS)
    return () => window.clearTimeout(timer)
  }, [id])
  return <p style={{ margin: 0 }}>{message}</p>
}

export function Announcer() {
  const announcements = useAnnouncerStore((state) => state.announcements)
  const spoken = (urgent: boolean) =>
    announcements.filter((one) => one.urgent === urgent).map((one) => <Spoken key={one.id} id={one.id} message={one.message} />)
  return (
    <>
      <div role="status" aria-live="polite" aria-atomic="false" data-testid="announcer" style={visuallyHidden}>
        {spoken(false)}
      </div>
      <div role="alert" aria-atomic="false" data-testid="announcer-urgent" style={visuallyHidden}>
        {spoken(true)}
      </div>
    </>
  )
}
