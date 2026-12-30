/**
 * Fiche de scène en tête de la vue Graphe (board `Fiche`, story 20.4).
 *
 * Repliée en une ligne, dépliée d'office pour une scène sans réplique ; elle se corrige sur
 * place et s'enregistre seule avec le dialogue. Sa distribution, ses fiches, ses tons et son
 * profil sont les seuls envoyés aux générations. Le reste est dans « fiche de scène ▾ ».
 * Story 20.10 : la ligne repliée montre la distribution en puces (boards `Main` et `Etats` 05, 07).
 * Story 20.20 lot A (boards `Main` et `Ambiance`) : repliée, c'est le bandeau de la scène — titre
 * serif de 30 px (états, déplier et menu sur sa ligne), puis PNJ · PJ · LIEU · BRIEF. En Ambiance
 * Pleine ou Réduite, puces de 30 px aux initiales de 28 px, point et nom de la teinte sur la puce de
 * lieu, lavis de la teinte en fond ; dépliée, huit pastilles pour choisir la teinte du lieu.
 * En Aucune, l'écran du board `Main` : puces de 26 px, ni teinte ni lavis.
 * Lot B (images), en Pleine seulement : portrait de 28 px à la place des initiales, filigrane du
 * premier PNJ illustré en haut à droite du bandeau (jamais au téléphone). « Image… » à côté de chaque
 * fiche de la distribution et du lieu dans la fiche dépliée : écrivain, quelle que soit l'ambiance.
 * Repliée : `SceneSheetBand`, au téléphone `SceneSheetPhoneBand` ; dépliée : `SceneSheetFields`.
 * Invité : le bandeau replié seul, sans brief, sans commande et sans rien à vérifier.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSceneAmbiance } from '../../hooks/useSceneAmbiance'
import { useScenePhone, useSceneTargetHeight } from '../../hooks/useSceneBinderLayout'
import { useSceneReadOnly } from '../../hooks/useSceneReadOnly'
import { selectContentNodes, useSceneSheet } from '../../hooks/useSceneSheet'
import { selectIsGuest } from '../../store/authSelectors'
import { useAuthStore } from '../../store/authStore'
import { useGddRevisionStore } from '../../store/gddRevisionStore'
import { useGraphStore } from '../../store/graphStore'
import { useSceneCatalogStore } from '../../store/sceneCatalogStore'
import { tokenVarName } from '../../theme/publishTokens'
import {
  redesignAccent,
  redesignHairline,
  redesignSpacing,
  redesignSurface,
  redesignText,
} from '../../theme/redesignTokens'
import { formatDialogueTitle } from '../../utils/formatDialogueTitle'
import { derivedSelector } from '../../utils/reuseUnchanged'
import { isDialogueGraphNode } from '../../utils/sceneDramatis'
import { findSpeakerIssues } from '../../utils/sceneSheet'
import { MenuChevron } from '../shared/MenuChevron'
import { SceneSheetBand } from './SceneSheetBand'
import { SceneSheetFields } from './SceneSheetFields'
import { SceneSheetMenu } from './SceneSheetMenu'
import { SceneSheetPhoneBand } from './SceneSheetPhoneBand'
import { SHEET_BAND_PADDING_X, buttonStyle, monoLabel } from './sceneStyles'

export function SceneSheetBar() {
  const documentId = useGraphStore((state) => state.documentId)
  const isLoading = useGraphStore((state) => state.isLoading)
  if (!documentId || isLoading) return null
  // Remontée par dialogue : repli et saisies en cours ne suivent pas.
  return <SceneSheetPanel key={documentId} documentId={documentId} />
}

function SceneSheetPanel({ documentId }: { documentId: string }) {
  const { sheet, isDeduced } = useSceneSheet()
  const isNewScene = useGraphStore((state) => !state.nodes.some(isDialogueGraphNode))
  const documentTitle = useGraphStore((state) => state.document?.title)
  const readOnly = useSceneReadOnly()
  const isGuest = useAuthStore(selectIsGuest)
  // Sans réplique, la fiche est dépliée tant que l'auteur n'en décide pas autrement.
  const [chosen, setChosen] = useState<boolean | null>(null)
  const expanded = !isGuest && (chosen ?? isNewScene)
  // Pliée, dépliée et bandeau de téléphone n'ont pas le même bouton : le focus passe de l'un à l'autre.
  const foldRef = useRef<HTMLButtonElement>(null)
  const refocusFold = useRef(false)
  const fold = (next: boolean) => {
    refocusFold.current = true
    setChosen(next)
  }
  useLayoutEffect(() => {
    if (!refocusFold.current) return
    refocusFold.current = false
    foldRef.current?.focus({ preventScroll: true })
  }, [expanded])

  const gddRevision = useGddRevisionStore((state) => state.revision)
  const loadCatalog = useSceneCatalogStore((state) => state.load)
  useEffect(() => {
    if (!isGuest) void loadCatalog(gddRevision)
  }, [gddRevision, loadCatalog, isGuest])

  const issues = useGraphStore(
    useMemo(() => derivedSelector(selectContentNodes, (nodes) => findSpeakerIssues(nodes, sheet)), [sheet]),
  )
  const issueCount = issues.spellings.length + (issues.emptyNodeIds.length > 0 ? 1 : 0)

  const title =
    typeof documentTitle === 'string' && documentTitle.trim()
      ? documentTitle
      : formatDialogueTitle(documentId)

  const ambiance = useSceneAmbiance()
  const phoneBand = useScenePhone() && !expanded
  const toggleHeight = useSceneTargetHeight(28)

  const newSceneLabel = isNewScene ? (
    <span style={{ ...monoLabel, whiteSpace: 'normal' }}>
      Nouvelle scène{readOnly ? '' : ' · chaque champ s’écrit sur place'}
    </span>
  ) : null

  const states = isGuest ? null : (
    <>
      {!expanded ? newSceneLabel : null}
      {isDeduced ? <span style={{ ...monoLabel, color: redesignAccent.text }}>Déduite — vérifier</span> : null}
      {readOnly ? <span style={monoLabel}>Lecture seule</span> : null}
      {!expanded && issueCount > 0 ? (
        <span style={{ ...monoLabel, color: redesignAccent.text }}>{issueCount} à vérifier</span>
      ) : null}
      <button
        ref={foldRef}
        type="button"
        aria-expanded={expanded}
        onClick={() => fold(!expanded)}
        style={{
          ...buttonStyle,
          display: 'inline-flex',
          alignItems: 'center',
          gap: redesignSpacing.xs,
          minHeight: toggleHeight,
          border: 'none',
          padding: 0,
        }}
      >
        {expanded ? 'replier la fiche' : 'déplier la fiche'}
        <MenuChevron up={expanded} />
      </button>
      <SceneSheetMenu documentId={documentId} title={title} readOnly={readOnly} />
    </>
  )

  return (
    <section
      data-testid="scene-sheet"
      data-ambiance-tint={ambiance.tint ?? undefined}
      aria-label="Fiche de scène"
      style={{
        flexShrink: 0,
        maxHeight: expanded ? (isNewScene ? '70%' : '55%') : undefined,
        overflowY: expanded ? 'auto' : undefined,
        padding: expanded
          ? `${redesignSpacing.md}px ${redesignSpacing.lg}px`
          : phoneBand
            ? 0
            : `18px ${SHEET_BAND_PADDING_X}px 14px`,
        ...(!expanded && !phoneBand && {
          display: 'flex',
          flexDirection: 'column',
          gap: redesignSpacing.sm,
          position: 'relative',
          overflow: 'hidden',
        }),
        borderBottom: `1px solid ${redesignHairline.standard}`,
        ...(phoneBand && { borderTop: `1px solid ${redesignHairline.standard}` }),
        // Lavis de la teinte du lieu (story 20.20) : un fond, jamais une couleur de texte.
        background: ambiance.washes?.hero ?? redesignSurface.base,
        // Sur ce lavis, `text.label` et `text.muted` passent sous 4,5:1 (Nuit 0,16, Papier 0,12) :
        // tant qu'il est posé, tous les libellés de la fiche prennent `text.secondary`.
        ...(ambiance.washes && {
          [tokenVarName('text', 'label')]: redesignText.secondary,
          [tokenVarName('text', 'muted')]: redesignText.secondary,
        }),
        color: redesignText.body,
        minWidth: 0,
      }}
    >
      {phoneBand ? (
        <SceneSheetPhoneBand
          sheet={sheet}
          unfold={
            isGuest
              ? undefined
              : {
                  notice: issueCount > 0 ? `${issueCount} à vérifier` : isDeduced ? 'déduite, à vérifier' : null,
                  buttonRef: foldRef,
                  onUnfold: () => fold(true),
                }
          }
        />
      ) : expanded ? (
        <>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              columnGap: redesignSpacing.md,
              rowGap: redesignSpacing.xs,
              minWidth: 0,
            }}
          >
            <span style={monoLabel}>Fiche de scène</span>
            {newSceneLabel}
            <span style={{ flex: 1 }} />
            {states}
          </div>
          <SceneSheetFields
            sheet={sheet}
            title={title}
            readOnly={readOnly}
            issues={issues}
            tintPicker={ambiance.shown && !readOnly}
            imageButtons={!readOnly}
          />
        </>
      ) : (
        <SceneSheetBand sheet={sheet} title={title} controls={states} readerOnly={isGuest} />
      )}
    </section>
  )
}
