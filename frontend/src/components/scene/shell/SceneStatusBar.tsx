/**
 * Barre d'état 28 px d'une scène (boards `Main` et `Graphe`), lot A de la story 20.5 :
 * « ENREGISTRÉ · HH:MM » à gauche (même dérivation que l'en-tête du graphe), « N MOTS ·
 * ≈ N MIN » à droite. Problèmes, contexte, tokens, modèle et raccourcis viennent au lot B.
 */
import { useMemo } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import { redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { countDocumentWords, formatSceneReading } from '../../../utils/sceneWordCount'
import { GraphSaveStatusIndicator } from '../../graph/GraphToolbarStatusRow'

export function SceneStatusBar({ hasScene }: { hasScene: boolean }) {
  // Nœuds du document, pas ceux du canvas : leurs positions changent à chaque image d'un glisser.
  const documentNodes = useGraphStore((s) => s.document?.nodes)
  const isSaving = useGraphStore((s) => s.isSaving)
  const hasUnsavedChanges = useGraphStore((s) => s.hasUnsavedChanges)
  const lastSaveError = useGraphStore((s) => s.lastSaveError)
  const lastSavedAt = useGraphStore((s) => s.lastSavedAt)
  const syncStatus = useGraphStore((s) => s.syncStatus)
  const filename = useGraphStore((s) => s.dialogueMetadata?.filename || s.documentId || null)

  const words = useMemo(() => countDocumentWords(documentNodes), [documentNodes])
  const shown = hasScene && Boolean(filename)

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
        gap: 20,
        padding: '0 20px',
        borderTop: `1px solid ${redesignHairline.standard}`,
        fontFamily: redesignFont.mono,
        fontSize: '10.5px',
        letterSpacing: '0.05em',
        color: redesignText.muted,
      }}
    >
      {shown && (
        <GraphSaveStatusIndicator
          activeDialogueFilename={filename}
          lastSaveError={lastSaveError}
          isGraphSaving={isSaving}
          hasUnsavedChanges={hasUnsavedChanges}
          lastSavedAt={lastSavedAt}
          syncStatus={syncStatus}
        />
      )}
      <span style={{ flex: 1 }} />
      {shown && <span data-testid="scene-word-count">{formatSceneReading(words)}</span>}
    </footer>
  )
}
