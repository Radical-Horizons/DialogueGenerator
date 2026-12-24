/** Fiche choisie ou gardée que le GDD n'a plus (board `Contexte`, `perime`, story 15.6). */
import { useGraphStore } from '../../../store/graphStore'
import { redesignState, redesignText } from '../../../theme/redesignTokens'
import { removeLostFiche, type FicheEntry } from '../../../utils/sceneFicheChoices'
import { FicheInitials } from './FicheInitials'
import { drawerLinkStyle, itemNoteStyle, itemRowStyle, monoCaps } from './contextDrawerStyles'

export function LostFicheRow({ fiche: { name, element }, readOnly }: { fiche: FicheEntry; readOnly: boolean }) {
  const updateScene = useGraphStore((s) => s.updateScene)
  return (
    <li data-testid="context-lost-fiche" style={itemRowStyle}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <FicheInitials name={name} />
        <span
          style={{
            fontSize: '13px',
            color: redesignText.secondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {name}
        </span>
      </span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 9, justifyContent: 'flex-end' }}>
        <span style={monoCaps(10, '0.08em', redesignState.pending)}>INTROUVABLE</span>
        {!readOnly && (
          <button
            type="button"
            style={{ ...drawerLinkStyle, minHeight: 24 }}
            aria-label={`Retirer ${name}`}
            onClick={() => updateScene((sheet) => removeLostFiche(sheet, element.id))}
          >
            retirer
          </button>
        )}
      </span>
      <span style={{ ...monoCaps(10.5, '0'), textAlign: 'right' }}>—</span>
      <p style={itemNoteStyle}>Cette fiche n’existe plus dans le GDD : elle n’est pas envoyée.</p>
    </li>
  )
}
