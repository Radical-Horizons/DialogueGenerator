/** « Connexion » depuis un écran d'invité ; le formulaire (`LoginForm`) ramène à l'adresse quittée. */
import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { LOGIN_PATH, useLoginReturn } from './loginReturn'

export function LoginLink({
  children = 'Connexion',
  className,
  style,
}: {
  children?: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <Link to={LOGIN_PATH} state={useLoginReturn()} className={className} style={{ textDecoration: 'none', ...style }}>
      {children}
    </Link>
  )
}
