/**
 * Marge des répliques du Script (story 20.20 lot A, board `Ambiance`) : pastille de 44 px aux
 * initiales du locuteur, dans une colonne de 44 px à 20 px du texte, cernée d'un anneau à la teinte
 * du lieu. Le portrait viendra s'y poser au lot B ; sans lui, la pastille reste.
 */
import { redesignFont, redesignRadius, redesignSurface } from '../../../theme/redesignTokens'
import { SCRIPT_MARGIN_WIDTH, type ScriptMargin } from './scriptMarginModel'

export function ScriptMarginPastille({ margin }: { margin: ScriptMargin }) {
  return (
    <div>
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
    </div>
  )
}
