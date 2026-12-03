/**
 * Barre d'état 28 px d'une scène (boards `Main`, `Problemes`, `Etats`), story 20.5 :
 * ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE ··· MOTS · LECTURE · ? RACCOURCIS.
 * Invité : LECTURE SEULE · CONTEXTE ··· MOTS · LECTURE, rien d'autre et aucune estimation.
 * Sous 768 px (`compact`, lot D) : ENREGISTRÉ · PROBLÈMES · MODÈLE ··· ?.
 */
import { useCallback, useMemo, useState } from 'react'
import { useAuthStore } from '../../../store/authStore'
import { useGraphStore } from '../../../store/graphStore'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { countDocumentWords, formatSceneReading } from '../../../utils/sceneWordCount'
import { useSceneReplyEstimate } from '../../../hooks/useSceneReplyEstimate'
import { GraphSaveStatusIndicator } from '../../graph/GraphToolbarStatusRow'
import { SceneHealthPopover } from './SceneHealthPopover'
import { SceneModelPopover } from './SceneModelPopover'
import { SceneShortcutsPopover } from './SceneShortcutsPopover'
import { formatContextFiches, formatTokensPerReply } from './statusBarStyles'

type StatusPopover = 'health' | 'model' | 'shortcuts'

export function SceneStatusBar({ hasScene, compact = false }: { hasScene: boolean; compact?: boolean }) {
  // Nœuds du document, pas ceux du canvas : leurs positions changent à chaque image d'un glisser.
  const documentNodes = useGraphStore((s) => s.document?.nodes)
  const isSaving = useGraphStore((s) => s.isSaving)
  const hasUnsavedChanges = useGraphStore((s) => s.hasUnsavedChanges)
  const lastSaveError = useGraphStore((s) => s.lastSaveError)
  const lastSavedAt = useGraphStore((s) => s.lastSavedAt)
  const syncStatus = useGraphStore((s) => s.syncStatus)
  const filename = useGraphStore((s) => s.dialogueMetadata?.filename || s.documentId || null)
  // Même règle que `SceneShell` : sans session écrivain, lecture seule.
  const isGuest = useAuthStore((s) => !(s.isAuthenticated && s.user && s.user.role !== 'guest'))

  const words = useMemo(() => countDocumentWords(documentNodes), [documentNodes])
  const shown = hasScene && Boolean(filename)
  const writer = shown && !isGuest

  const { ficheCount, tokensPerReply } = useSceneReplyEstimate({ enabled: writer && !compact })

  const [openPopover, setOpenPopover] = useState<StatusPopover | null>(null)
  const toggle = useCallback(
    (which: StatusPopover) => setOpenPopover((current) => (current === which ? null : which)),
    [],
  )
  const close = useCallback(() => setOpenPopover(null), [])
  const toggleHealth = useCallback(() => toggle('health'), [toggle])
  const toggleModel = useCallback(() => toggle('model'), [toggle])
  const toggleShortcuts = useCallback(() => toggle('shortcuts'), [toggle])

  return (
    <footer
      aria-label="État de la scène"
      data-testid="scene-status-bar"
      style={{
        height: 28,
        flex: 'none',
        boxSizing: 'border-box',
        display: 'flex',
        alignItems: 'center',
        gap: compact ? 14 : 20,
        padding: compact ? '0 14px' : '0 20px',
        borderTop: `1px solid ${redesignHairline.standard}`,
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        color: redesignText.muted,
        whiteSpace: 'nowrap',
      }}
    >
      {shown && isGuest && (
        <span
          data-testid="scene-read-only"
          style={{ display: 'flex', alignItems: 'center', gap: 7, color: redesignText.body }}
        >
          <span
            aria-hidden="true"
            style={{
              width: 6,
              height: 6,
              boxSizing: 'border-box',
              borderRadius: 99,
              border: `1.5px solid ${redesignText.secondary}`,
            }}
          />
          LECTURE SEULE
        </span>
      )}
      {writer && (
        <GraphSaveStatusIndicator
          activeDialogueFilename={filename}
          lastSaveError={lastSaveError}
          isGraphSaving={isSaving}
          hasUnsavedChanges={hasUnsavedChanges}
          lastSavedAt={lastSavedAt}
          syncStatus={syncStatus}
        />
      )}
      {writer && (
        <SceneHealthPopover
          open={openPopover === 'health'}
          onToggle={toggleHealth}
          onClose={close}
          compact={compact}
        />
      )}
      {shown && !compact && <span data-testid="scene-context-count">{formatContextFiches(ficheCount)}</span>}
      {writer && !compact && tokensPerReply !== null && (
        <span data-testid="scene-tokens-per-reply">{formatTokensPerReply(tokensPerReply)}</span>
      )}
      {writer && (
        <SceneModelPopover
          open={openPopover === 'model'}
          onToggle={toggleModel}
          onClose={close}
          compact={compact}
        />
      )}
      <span style={{ flex: 1 }} />
      {shown && !compact && <span data-testid="scene-word-count">{formatSceneReading(words)}</span>}
      {writer && (
        <SceneShortcutsPopover
          open={openPopover === 'shortcuts'}
          onToggle={toggleShortcuts}
          onClose={close}
          compact={compact}
        />
      )}
    </footer>
  )
}
