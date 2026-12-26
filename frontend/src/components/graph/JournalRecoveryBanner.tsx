/**
 * Story 20.28 : enregistrement perdu (onglet fermé ou planté avant l'acquittement) retrouvé dans
 * le journal local. Carte `raised` ancrée en bas de la vue ouverte (board `Etats` 04) ; l'auteur
 * choisit, rien ne change avant.
 */
import { useAuthStore } from '../../store/authStore'
import { useGraphStore } from '../../store/graphStore'
import { useViewportMode } from '../../hooks/useViewportMode'
import { SCENE_TOUCH_TARGET_PX } from '../scene/shell/binderStyles'
import { theme } from '../../theme'
import { layer } from '../../theme/layers'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignRadius,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { formatSaveClock } from '../../utils/graphSaveStatus'

const monoStyle = {
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.06em',
  lineHeight: 1.6,
} as const

/** Hauteur des boutons au-dessus de 1024 px ; en dessous, la cible tactile de la scène. */
const DESKTOP_BUTTON_HEIGHT_PX = 28

const buttonBase = {
  padding: '0 14px',
  borderRadius: `${redesignRadius.control}px`,
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.08em',
  textTransform: 'uppercase',
  cursor: 'pointer',
  flex: 'none',
} as const

export function JournalRecoveryBanner() {
  const recovery = useGraphStore((s) => s.journalRecovery)
  const documentId = useGraphStore((s) => s.documentId)
  const userId = useAuthStore((s) => s.user?.id)
  const resumeJournal = useGraphStore((s) => s.resumeJournal)
  const discardJournalRecovery = useGraphStore((s) => s.discardJournalRecovery)
  const buttonHeight =
    useViewportMode() === 'desktop' ? DESKTOP_BUTTON_HEIGHT_PX : SCENE_TOUCH_TARGET_PX
  if (!recovery || recovery.documentId !== documentId) return null
  // Déconnexion puis autre compte sans recharger : la scène restée ouverte tient encore l'entrée du précédent.
  if (recovery.entry.userId !== userId) return null

  const clock = formatSaveClock(recovery.entry.savedAt)
  return (
    <div
      role="region"
      aria-label="Modifications retrouvées"
      data-testid="journal-recovery-banner"
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: 14,
        zIndex: layer.sceneNotice,
        display: 'flex',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 14,
        padding: '9px 14px',
        borderRadius: 8,
        background: redesignSurface.nodeHeader,
        border: `1px solid ${redesignHairline.strong}`,
      }}
    >
      <span
        aria-hidden="true"
        style={{
          flex: 'none',
          width: 6,
          height: 6,
          borderRadius: 99,
          background: redesignAccent.base,
        }}
      />
      <span
        role="status"
        style={{ ...monoStyle, flex: '1 1 220px', minWidth: 0, color: redesignText.strong }}
      >
        MODIFICATIONS NON ENREGISTRÉES RETROUVÉES{clock ? ` · ${clock}` : ''}
        {recovery.recovered || recovery.conflict ? (
          <>
            <br />
            <span data-testid="journal-recovery-conflict" style={{ color: redesignText.secondary }}>
              {recovery.recovered
                ? `SCÈNE RÉCUPÉRÉE D’UNE SAUVEGARDE DEPUIS${recovery.recovered.isWorkedOn ? ', PUIS MODIFIÉE' : ''} · REPRENDRE REMET LA VÔTRE`
                : 'MODIFIÉ AILLEURS DEPUIS · REPRENDRE RÉUNIT LES DEUX'}
            </span>
          </>
        ) : null}
      </span>
      <span style={{ display: 'flex', gap: 9, flex: 'none' }}>
        <button
          type="button"
          onClick={discardJournalRecovery}
          style={{
            ...buttonBase,
            height: buttonHeight,
            background: 'transparent',
            border: `1px solid ${redesignControl.border}`,
            color: redesignText.body,
          }}
        >
          Écarter
        </button>
        <button
          type="button"
          onClick={resumeJournal}
          style={{
            ...buttonBase,
            height: buttonHeight,
            border: 'none',
            background: redesignAccent.fill,
            color: theme.button.primary.color,
          }}
        >
          Reprendre
        </button>
      </span>
    </div>
  )
}
