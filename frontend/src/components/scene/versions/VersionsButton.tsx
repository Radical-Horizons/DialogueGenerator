/**
 * Pastille « VERSIONS · n » (story 20.17, board `Versions`) à droite de l'en-tête d'un bloc du
 * Script : n'existe que si la réplique a des versions et que le tiroir peut s'ouvrir (ni téléphone,
 * ni scène absente). Ouvre ou referme le tiroir Versions sur la réplique.
 */
import { drawerNodeId, useDrawerStore } from '../../../store/drawerStore'
import { redesignAccent, redesignFont, redesignHairline, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { useVersionCount } from './useNodeVersions'
import { VERSIONS_DRAWER_ID, VERSIONS_LABELS as L } from './versionsLabels'

export interface VersionsButtonProps {
  nodeId: string
  /** Attributs de l'hôte (carte : hors chaîne de TAB, `nodrag`). */
  buttonProps?: Record<string, unknown>
}

export function VersionsButton({ nodeId, buttonProps }: VersionsButtonProps) {
  const allowed = useDrawerStore((s) => s.allowed.versions)
  const open = useDrawerStore((s) => drawerNodeId(s, 'versions') === nodeId)
  const count = useVersionCount(nodeId)
  if (!allowed || count === 0) return null
  return (
    <button
      type="button"
      data-testid="versions-button"
      aria-expanded={open}
      aria-controls={VERSIONS_DRAWER_ID}
      aria-haspopup="dialog"
      {...buttonProps}
      onClick={(event) => {
        event.stopPropagation()
        useDrawerStore.getState().toggleDrawer({ kind: 'versions', nodeId })
      }}
      style={{
        height: 22,
        flex: 'none',
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        padding: '0 9px',
        borderRadius: 99,
        border: `1px solid ${open ? redesignAccent.base : redesignHairline.chip}`,
        background: open ? redesignSurface.nodeHeader : 'transparent',
        color: open ? redesignText.strong : redesignText.muted,
        fontFamily: redesignFont.mono,
        fontSize: '10px',
        letterSpacing: '0.06em',
        cursor: 'pointer',
        whiteSpace: 'nowrap',
      }}
    >
      {L.pill(count)}
    </button>
  )
}
