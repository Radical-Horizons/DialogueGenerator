/** Fiche de scène dépliée : chaque champ se corrige sur place et s'enregistre avec le dialogue. */
import { useCallback, useState } from 'react'
import { useGraphStore } from '../../store/graphStore'
import { redesignSpacing } from '../../theme/redesignTokens'
import { withPlaceTint } from '../../utils/sceneAmbiance'
import type { SceneSheet, findSpeakerIssues } from '../../utils/sceneSheet'
import { CatalogFailureNotice } from '../shared/CatalogFailureNotice'
import { PlaceTintPicker } from './PlaceTintPicker'
import { SceneBriefField } from './SceneBriefField'
import { SceneContextLine } from './SceneContextLine'
import { SceneEntryPreview, type ScenePreviewTarget } from './SceneEntryPreview'
import { SceneLinkedEntries } from './SceneLinkedEntries'
import { SceneProfileField } from './SceneProfileField'
import { SceneSheetDistribution } from './SceneSheetDistribution'
import { SceneSpeakerIssues } from './SceneSpeakerIssues'
import { SceneTitleField } from './SceneTitleField'
import { SceneToneChips } from './SceneToneChips'
import { rowLabel, rowStyle } from './sceneStyles'

export function SceneSheetFields({
  sheet,
  title,
  readOnly,
  issues,
  tintPicker,
  imageButtons,
}: {
  sheet: SceneSheet
  title: string
  readOnly: boolean
  issues: ReturnType<typeof findSpeakerIssues>
  /** Ambiance Pleine ou Réduite, écrivain : les huit teintes du lieu (story 20.20). */
  tintPicker: boolean
  /** Écrivain, toute ambiance : « Image… » des fiches de la distribution et du lieu (lot B). */
  imageButtons: boolean
}) {
  const updateScene = useGraphStore((state) => state.updateScene)
  const [preview, setPreview] = useState<ScenePreviewTarget | null>(null)
  const closePreview = useCallback(() => setPreview(null), [])
  const showPreview = useCallback(
    (target: ScenePreviewTarget) =>
      setPreview((current) => (current?.anchor === target.anchor ? null : target)),
    [],
  )

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.md }}>
      <SceneTitleField title={title} readOnly={readOnly} />

      <SceneSheetDistribution sheet={sheet} readOnly={readOnly} imageButtons={imageButtons} />

      <CatalogFailureNotice />

      {tintPicker && sheet.place?.name.trim() ? (
        <PlaceTintPicker
          place={sheet.place}
          onPick={(tint) => updateScene((current) => withPlaceTint(current, tint))}
        />
      ) : null}

      <SceneBriefField sheet={sheet} readOnly={readOnly} onPreview={showPreview} />

      <div style={rowStyle}>
        <span style={rowLabel}>Ton</span>
        <SceneToneChips sheet={sheet} readOnly={readOnly} />
      </div>

      <SceneProfileField sheet={sheet} readOnly={readOnly} />

      <SceneSpeakerIssues issues={issues} sheet={sheet} readOnly={readOnly} />

      <SceneLinkedEntries sheet={sheet} readOnly={readOnly} onPreview={showPreview} />

      <SceneContextLine />

      {preview ? <SceneEntryPreview target={preview} onClose={closePreview} /> : null}
    </div>
  )
}
