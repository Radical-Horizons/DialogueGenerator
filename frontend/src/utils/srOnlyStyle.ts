import type { CSSProperties } from 'react'

/** Lu par un lecteur d'écran, invisible à l'écran. */
export const srOnlyStyle: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
}
