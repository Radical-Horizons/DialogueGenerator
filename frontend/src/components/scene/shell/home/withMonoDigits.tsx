import type { ReactNode } from 'react'
import { redesignFont } from '../../../../theme/redesignTokens'

/** Chiffres de la position en mono (board : « réponse <mono>01</mono> · Réussite »). */
export function withMonoDigits(text: string): ReactNode[] {
  return text.split(/(\d+)/).map((part, index) =>
    /^\d+$/.test(part) ? (
      <span key={index} style={{ fontFamily: redesignFont.mono, fontSize: '11.5px' }}>
        {part}
      </span>
    ) : (
      part
    ),
  )
}
