/** Lien vers l'aide qui retient l'écran quitté (story 11.2) ; sans guide, « Premiers pas ». */
import { Link, type LinkProps } from 'react-router-dom'
import { useHelpLinkState } from '../../hooks/useOpenHelp'
import { helpHref } from '../../utils/helpRoute'

export interface HelpLinkProps extends Omit<LinkProps, 'to' | 'state'> {
  guideId?: string | null
  sectionId?: string | null
}

export function HelpLink({ guideId, sectionId, ...rest }: HelpLinkProps) {
  const state = useHelpLinkState()
  return <Link {...rest} to={helpHref(guideId, sectionId)} state={state} />
}
