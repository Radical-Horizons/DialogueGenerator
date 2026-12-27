/** Lien vers l'aide qui retient l'écran quitté (story 11.2) ; sans guide, « Premiers pas ». Rien pour l'invité : l'aide demande un compte. */
import { Link, type LinkProps } from 'react-router-dom'
import { useHelpLinkState } from '../../hooks/useOpenHelp'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { helpHref } from '../../utils/helpRoute'

export interface HelpLinkProps extends Omit<LinkProps, 'to' | 'state'> {
  guideId?: string | null
  sectionId?: string | null
}

export function HelpLink({ guideId, sectionId, ...rest }: HelpLinkProps) {
  const state = useHelpLinkState()
  const isGuest = useAuthStore(selectIsGuest)
  if (isGuest) return null
  return <Link {...rest} to={helpHref(guideId, sectionId)} state={state} />
}
