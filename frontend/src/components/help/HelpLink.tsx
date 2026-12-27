/** Lien vers l'aide qui retient l'écran quitté (story 11.2) ; sans guide, « Premiers pas ». Rien pour l'invité : l'aide demande un compte. */
import { Link, type LinkProps } from 'react-router-dom'
import { useHelpLinkState } from '../../hooks/useOpenHelp'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { helpHref } from '../../utils/helpRoute'
import { srOnlyStyle } from '../../utils/srOnlyStyle'

export interface HelpLinkProps extends Omit<LinkProps, 'to' | 'state'> {
  guideId?: string | null
  sectionId?: string | null
  /** Depuis un champ : la scène, le popover et la saisie restent en place. */
  newTab?: boolean
}

export function HelpLink({ guideId, sectionId, newTab = false, children, ...rest }: HelpLinkProps) {
  const state = useHelpLinkState()
  const isGuest = useAuthStore(selectIsGuest)
  if (isGuest) return null
  const to = helpHref(guideId, sectionId)
  if (newTab) {
    return (
      <Link {...rest} to={to} target="_blank" rel="noopener">
        {children} <span aria-hidden="true">↗</span>
        <span style={srOnlyStyle}>(nouvel onglet)</span>
      </Link>
    )
  }
  return (
    <Link {...rest} to={to} state={state}>
      {children}
    </Link>
  )
}
