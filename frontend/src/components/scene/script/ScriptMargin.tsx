/**
 * Marge des répliques du Script (story 20.20, board `Ambiance`) : dans une colonne de 44 px à 20 px
 * du texte, le portrait du locuteur (lot B, Ambiance Pleine) cerné d'un anneau à la teinte du lieu ;
 * sans portrait, la pastille de 44 px à ses initiales (lot A), de même taille.
 */
import { redesignFont, redesignHairline, redesignRadius, redesignSurface } from '../../../theme/redesignTokens'
import { GddPortrait } from '../../shared/GddPortrait'
import { SCRIPT_MARGIN_WIDTH, type ScriptMargin } from './scriptMarginModel'

export function ScriptMarginPastille({ margin }: { margin: ScriptMargin }) {
  const pastille = (
    <span
      aria-hidden="true"
      data-testid="script-margin-pastille"
      style={{
        width: SCRIPT_MARGIN_WIDTH,
        height: SCRIPT_MARGIN_WIDTH,
        borderRadius: redesignRadius.chip,
        background: margin.background,
        color: margin.color,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: redesignFont.mono,
        fontSize: '12px',
        boxShadow: `0 0 0 3px ${redesignSurface.base}, 0 0 0 4px ${margin.ring}`,
      }}
    >
      {margin.initials}
    </span>
  )
  return (
    <div>
      <GddPortrait
        entryId={margin.entryId}
        size={44}
        ariaHidden
        fallback={pastille}
        testId="script-margin-portrait"
        style={{
          boxShadow: `0 0 0 1px ${redesignHairline.chip}, 0 0 0 3px ${redesignSurface.base}, 0 0 0 4px ${margin.ring}`,
        }}
      />
    </div>
  )
}
