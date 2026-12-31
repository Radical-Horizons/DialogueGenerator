/** Icônes du classeur replié : un trait, 16 px, à la couleur du lien. */
import type { ReactNode } from 'react'

export type AppNavId = 'scenes' | 'fiches' | 'profils' | 'usage' | 'reglages' | 'aide'

const SHAPES: Record<Exclude<AppNavId, 'aide'>, ReactNode> = {
  scenes: <path d="M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5" />,
  fiches: <path d="M3.5 2.5h9v11h-9zM6 5.5h4M6 8h4M6 10.5h2.5" />,
  profils: <path d="M3 13l.8-3L10.7 3.1l2.2 2.2L6 12.2zM9.3 4.5l2.2 2.2" />,
  usage: <path d="M2.5 13.5h11M4.5 11V8M8 11V3.5M11.5 11V6" />,
  reglages: <path d="M2.5 5h6M11.5 5h2M2.5 11h2M7.5 11h6M10 3.5v3M6 9.5v3" />,
}

export function AppNavIcon({ id }: { id: AppNavId }) {
  if (id === 'aide') return <span aria-hidden="true">?</span>
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {SHAPES[id]}
    </svg>
  )
}
