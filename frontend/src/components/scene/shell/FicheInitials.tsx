/** Pastille d'initiales d'une ligne du tiroir Contexte ; le nom est écrit à côté. */
import { redesignFont, redesignRadius, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { entityInitials } from '../../../utils/entityInitials'

export function FicheInitials({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      style={{
        width: 18,
        height: 18,
        flex: 'none',
        borderRadius: redesignRadius.chip,
        background: redesignSurface.nodeHeader,
        color: redesignText.body,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '10px',
      }}
    >
      {entityInitials(name)}
    </span>
  )
}
