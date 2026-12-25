/**
 * PROBLÈMES de la barre d'état et popover « Santé de la scène » (board `Problemes`, story 20.14) :
 * diagnostics continus du front (`sceneDiagnosticsStore`), une ligne par erreur avec « aller à »
 * et sa correction (« écrire » ouvre le champ, « délier » vide la cible), une ligne par sorte
 * d'avertissement avec « suivante » qui les parcourt. Pied : « Vérifier l'export Unity »
 * (`validate-schema`, seule validation qui bloque l'export) et les autres vérifications existantes.
 *
 * Lot B : « Relire la scène · ≈ x € » lance une passe de relecture (un appel LLM, estimation du
 * serveur en euros) ; ses notes forment le groupe RELECTURE, daté, jamais compté dans le résumé ni
 * dans la barre d'état. Invité, lecture seule, téléphone : ni bouton ni correctif.
 *
 * Fermé, seuls le libellé et le ton du bouton suivent la scène : le contenu n'existe qu'ouvert.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react'
import { useShallow } from 'zustand/react/shallow'
import * as graphAPI from '../../../api/graph'
import { useGraphStore } from '../../../store/graphStore'
import { useGraphViewStore, type SceneCheckKind } from '../../../store/graphViewStore'
import { flushSceneDiagnostics, useSceneDiagnosticsStore } from '../../../store/sceneDiagnosticsStore'
import { readScriptPath, useScriptPathStore } from '../../../store/scriptPathStore'
import { redesignControl, redesignFont, redesignHairline, redesignText } from '../../../theme/redesignTokens'
import { getErrorMessage } from '../../../types/errors'
import { buildGraphSchemaApiPayload } from '../../../utils/buildGraphApiPayload'
import { resolveScriptPath } from '../../../utils/scriptPath'
import { DIAGNOSTIC_LABELS, sceneHealthStatus, type SceneDiagnostic } from '../../../utils/sceneDiagnostics'
import { SceneFlagsWindow } from '../SceneFlagsWindow'
import { useSceneReviewStore, useVisibleReviewNotes } from '../../../store/sceneReviewStore'
import type { SceneReviewNote } from '../../../api/sceneReview'
import {
  REVIEW_LABELS,
  correctPassage,
  revealPassage,
  reviewCostLabel,
  reviewFixKind,
  reviewNotePath,
  reviewPlace,
  reviewTime,
  rewritePassage,
} from '../review/reviewNotes'
import { shortestScriptPaths } from '../../../utils/scriptPath'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import type { SceneView } from '../../../utils/sceneRoute'
import { SCENE_HEALTH_EMPTY_TEXT, exportCheckLine, sceneHealthSummary } from './sceneHealth'
import { ShrinkableLabel, StatusBarPopover, StatusPopoverHeader } from './StatusBarPopover'
import { popoverLinkStyle, statusColors } from './statusBarStyles'

export const SCENE_HEALTH_POPOVER_ID = 'scene-health-popover'

interface Props {
  open: boolean
  onToggle: () => void
  onClose: () => void
  /** Barre d'état réduite (< 768 px) : popover tenu dans la fenêtre. */
  compact?: boolean
  /** Vue affichée : en Script, « aller à » fait défiler le Script au lieu d'ouvrir le graphe. */
  view?: SceneView
}

const groupLabelStyle = (color: string): CSSProperties => ({
  display: 'block',
  padding: '0 14px 5px 20px',
  fontFamily: redesignFont.mono,
  fontSize: '10px',
  letterSpacing: '0.12em',
  color,
})

const rowStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: '6px minmax(0, 1fr) auto',
  columnGap: 9,
  alignItems: 'baseline',
  padding: '7px 14px 7px 20px',
}

const fixLinkStyle: CSSProperties = { ...popoverLinkStyle, color: redesignText.body }

const footButtonStyle: CSSProperties = {
  height: 30,
  display: 'flex',
  alignItems: 'center',
  gap: 9,
  padding: '0 12px',
  borderRadius: 6,
  border: `1px solid ${redesignControl.border}`,
  background: 'transparent',
  color: redesignText.body,
  fontFamily: 'inherit',
  fontSize: '12.5px',
  cursor: 'pointer',
}

const OTHER_CHECKS: { kind: SceneCheckKind | 'flags'; label: string }[] = [
  { kind: 'cycles', label: 'Cycles' },
  { kind: 'flags', label: 'Flags' },
  { kind: 'lore', label: 'Lore' },
  { kind: 'context', label: 'Contexte tronqué' },
  { kind: 'quality', label: 'Note de qualité' },
]

function ProblemRow({
  color,
  title,
  where,
  path,
  actions,
}: {
  color: string
  title: string
  where: string
  path: string
  actions: React.ReactNode
}) {
  return (
    <li data-testid="scene-health-problem" style={rowStyle}>
      <span
        aria-hidden="true"
        style={{ width: 6, height: 6, borderRadius: 99, background: color, transform: 'translateY(-2px)' }}
      />
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: '13px', lineHeight: 1.35, color: redesignText.strong }}>{title}</span>
        <span
          style={{
            fontSize: '12px',
            color: redesignText.secondary,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {where}
        </span>
        {path && (
          <span
            data-testid="scene-health-path"
            style={{
              fontFamily: redesignFont.mono,
              fontSize: '10px',
              letterSpacing: '0.05em',
              color: redesignText.muted,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {path}
          </span>
        )}
      </span>
      <span style={{ display: 'flex', gap: 9, alignItems: 'baseline' }}>{actions}</span>
    </li>
  )
}

/** Avertissement où « suivante » s'est arrêtée, par sorte. */
type WarningCursor = { emptyChoices: number; unreached: number }

interface ContentProps extends Pick<Props, 'onClose' | 'view'> {
  compact: boolean
  cursor: WarningCursor
  setCursor: Dispatch<SetStateAction<WarningCursor>>
  onOpenFlags: () => void
}

function SceneHealthContent({ onClose, compact, view, cursor, setCursor, onOpenFlags }: ContentProps) {
  const diagnostics = useSceneDiagnosticsStore((s) => s.diagnostics)
  const exportCheck = useSceneDiagnosticsStore((s) => s.exportCheck)
  const summary = sceneHealthSummary(diagnostics)
  const readOnly = useSceneReadOnly()
  const canReview = !readOnly && !compact
  const reviewNotes = useVisibleReviewNotes()
  const reviewStatus = useSceneReviewStore((s) => s.status)
  const reviewError = useSceneReviewStore((s) => s.error)
  const reviewedAt = useSceneReviewStore((s) => s.reviewedAt)
  const reviewDialogue = useSceneReviewStore((s) => s.dialogueId)
  const reviewEstimate = useSceneReviewStore((s) => s.estimate)
  const openDialogue = useGraphStore((s) => s.documentId || s.dialogueMetadata?.filename || null)
  const documentNodes = useGraphStore((s) => (s.document as { nodes?: unknown } | null)?.nodes)
  const reviewPaths = useMemo(
    () => (reviewNotes.length > 0 ? shortestScriptPaths(documentNodes) : undefined),
    [reviewNotes.length, documentNodes],
  )
  const reviewDone = reviewedAt !== null && reviewDialogue === openDialogue

  // Estimation de la passe : à l'ouverture, puis 300 ms après chaque modification du document.
  const estimateOpened = useRef(false)
  useEffect(() => {
    if (!canReview) {
      estimateOpened.current = false
      return
    }
    if (!estimateOpened.current) {
      estimateOpened.current = true
      void useSceneReviewStore.getState().refreshEstimate()
      return
    }
    useSceneReviewStore.getState().scheduleEstimate()
  }, [canReview, documentNodes])

  const sceneId = () => {
    const state = useGraphStore.getState()
    return state.dialogueMetadata?.filename || state.documentId || null
  }

  /** En Script, une réplique atteinte s'amène dans le Script ; sinon le graphe s'ouvre dessus. */
  const goTo = (diagnostic: SceneDiagnostic) => {
    const graph = useGraphStore.getState()
    const scene = sceneId()
    if (view === 'script' && diagnostic.steps && scene) {
      const paths = useScriptPathStore.getState()
      const documentNodes = (graph.document as { nodes?: unknown } | null)?.nodes
      const reading = resolveScriptPath(documentNodes, readScriptPath(scene))
      if (!reading.blocks.some((block) => block.node.id === diagnostic.nodeId)) paths.setPath(scene, diagnostic.steps)
      paths.requestScrollTo(scene, diagnostic.nodeId)
      return
    }
    graph.jumpToNode(diagnostic.nodeId)
    useGraphViewStore.getState().requestRevealGraph()
  }

  const goToAndClose = (diagnostic: SceneDiagnostic) => {
    goTo(diagnostic)
    onClose()
  }

  const write = (diagnostic: SceneDiagnostic) => {
    goTo(diagnostic)
    const requests = useGraphViewStore.getState()
    if (diagnostic.choiceKey !== null) requests.requestChoiceEdit(diagnostic.nodeId, diagnostic.choiceKey)
    else requests.requestNodeEdit(diagnostic.nodeId)
    onClose()
  }

  const unlink = (diagnostic: SceneDiagnostic) => {
    useGraphStore.getState().unlinkChoiceTarget(diagnostic.nodeId, diagnostic.choiceKey, diagnostic.unlinkFields)
    flushSceneDiagnostics()
  }

  const next = (which: 'emptyChoices' | 'unreached') => {
    const list = diagnostics[which]
    if (list.length === 0) return
    const index = cursor[which] % list.length
    goTo(list[index])
    setCursor((current) => ({ ...current, [which]: (index + 1) % list.length }))
  }

  const checkExport = async () => {
    const { setExportCheck } = useSceneDiagnosticsStore.getState()
    const graph = useGraphStore.getState()
    const documentId = graph.documentId
    setExportCheck({ status: 'running' })
    try {
      const payload = buildGraphSchemaApiPayload(graph.nodes, graph.edges, graph.dialogueFlagBindings)
      const result = await graphAPI.validateSchema(payload)
      if (useGraphStore.getState().documentId !== documentId) return
      const at = new Date().toISOString()
      setExportCheck(result.is_valid ? { status: 'valid', at } : { status: 'invalid', at, errors: result.errors ?? [] })
    } catch (error) {
      if (useGraphStore.getState().documentId !== documentId) return
      setExportCheck({ status: 'failed', message: getErrorMessage(error) })
    }
  }

  const openCheck = (kind: SceneCheckKind | 'flags') => {
    onClose()
    if (kind === 'flags') {
      onOpenFlags()
      return
    }
    useGraphViewStore.getState().requestSceneCheck(kind)
  }

  const warningRow = (which: 'emptyChoices' | 'unreached') => {
    const list = diagnostics[which]
    if (list.length === 0) return null
    const current = list[cursor[which] % list.length]
    const total = `${list.length.toLocaleString('fr-FR')} DANS LA SCÈNE`
    return (
      <ProblemRow
        key={which}
        color={statusColors.pending}
        title={current.label}
        where={which === 'unreached' ? DIAGNOSTIC_LABELS.unreachedWhere : current.where}
        path={which === 'unreached' ? total : `${current.path ?? current.where} · ${total}`}
        actions={
          <button
            type="button"
            data-testid={`scene-health-next-${which === 'unreached' ? 'unreached' : 'empty'}`}
            aria-label={`suivante : ${current.label} — ${current.where}`}
            style={popoverLinkStyle}
            onClick={() => next(which)}
          >
            suivante
          </button>
        }
      />
    )
  }

  // Au téléphone, le graphe se lit (story 20.18 lot A) : « écrire » n'est offert que pour une
  // réplique que le Script atteint, le seul endroit où sa demande d'édition est servie.
  const writableHere = (d: SceneDiagnostic) => !compact || (view === 'script' && Boolean(d.steps))

  const errorActions = (d: SceneDiagnostic) => (
    <>
      {!readOnly && writableHere(d) && (d.kind === 'empty-linked-choice' || d.kind === 'empty-line') && (
        <button type="button" style={fixLinkStyle} aria-label={`écrire — ${d.label}, ${d.where}`} onClick={() => write(d)}>
          écrire
        </button>
      )}
      {!readOnly && d.unlinkFields.length > 0 && (
        <button type="button" style={fixLinkStyle} aria-label={`délier — ${d.label}, ${d.where}`} onClick={() => unlink(d)}>
          délier
        </button>
      )}
      <button
        type="button"
        aria-label={`aller à « ${d.where} »`}
        style={popoverLinkStyle}
        onClick={() => goToAndClose(d)}
      >
        aller à
      </button>
    </>
  )

  const reviewActions = (note: SceneReviewNote) => {
    const fix = reviewFixKind(note.kind)
    const label = fix === 'rewrite' ? REVIEW_LABELS.rewrite : REVIEW_LABELS.correct
    return (
      <>
        {canReview && (
          <button
            type="button"
            style={fixLinkStyle}
            data-testid={`scene-health-review-${fix}`}
            aria-label={`${label} — ${note.title}`}
            onClick={() => {
              onClose()
              if (fix === 'rewrite') rewritePassage(note, view)
              else correctPassage(note, view)
            }}
          >
            {label}
          </button>
        )}
        <button
          type="button"
          style={popoverLinkStyle}
          data-testid="scene-health-review-ignore"
          aria-label={`${REVIEW_LABELS.ignore} — ${note.title}`}
          onClick={() => useSceneReviewStore.getState().ignore(note.id)}
        >
          {REVIEW_LABELS.ignore}
        </button>
        <button
          type="button"
          style={popoverLinkStyle}
          aria-label={`${REVIEW_LABELS.goTo} — ${note.title}`}
          onClick={() => {
            revealPassage(note, view)
            onClose()
          }}
        >
          {REVIEW_LABELS.goTo}
        </button>
      </>
    )
  }

  const warnings = diagnostics.emptyChoices.length + diagnostics.unreached.length

  return (
    <>
      <div style={{ padding: '14px 14px 9px 20px', display: 'flex', flexDirection: 'column', gap: 9 }}>
        <StatusPopoverHeader title="SANTÉ DE LA SCÈNE" onClose={onClose} />
        <span data-testid="scene-health-summary" style={{ fontSize: '13px', lineHeight: 1.45, color: redesignText.body }}>
          {summary ? `${summary.errors}${summary.warnings ? ` ${summary.warnings}` : ''}` : SCENE_HEALTH_EMPTY_TEXT}
        </span>
      </div>
      <div style={{ maxHeight: 'min(50vh, 420px)', overflowY: 'auto' }}>
        {diagnostics.errors.length > 0 && (
          <div style={{ borderTop: `1px solid ${redesignHairline.standard}`, padding: '9px 0 5px' }}>
            <span style={groupLabelStyle(statusColors.error)}>
              {`ERREURS · ${diagnostics.errors.length.toLocaleString('fr-FR')}`}
            </span>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {diagnostics.errors.map((d) => (
                <ProblemRow
                  key={d.id}
                  color={statusColors.error}
                  title={d.label}
                  where={d.where}
                  path={d.path ?? 'JAMAIS ATTEINTE'}
                  actions={errorActions(d)}
                />
              ))}
            </ul>
          </div>
        )}
        {warnings > 0 && (
          <div style={{ borderTop: `1px solid ${redesignHairline.standard}`, padding: '9px 0 5px' }}>
            <span style={groupLabelStyle(statusColors.pending)}>
              {`AVERTISSEMENTS · ${warnings.toLocaleString('fr-FR')} — CALCULÉS EN CONTINU`}
            </span>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {warningRow('emptyChoices')}
              {warningRow('unreached')}
            </ul>
          </div>
        )}
        {reviewDone && (
          <div data-testid="scene-health-review" style={{ borderTop: `1px solid ${redesignHairline.standard}`, padding: '9px 0 5px' }}>
            <span style={groupLabelStyle(redesignText.label)}>{REVIEW_LABELS.group(reviewNotes.length, reviewTime(reviewedAt))}</span>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {reviewNotes.length === 0 && (
                <li style={{ ...rowStyle, gridTemplateColumns: 'minmax(0, 1fr)', fontSize: '12px', color: redesignText.secondary }}>
                  Rien à relever dans cette passe.
                </li>
              )}
              {reviewNotes.map((note) => (
                <ProblemRow
                  key={note.id}
                  color={redesignText.label}
                  title={note.title}
                  where={reviewPlace(documentNodes, note, reviewPaths).where}
                  path={reviewNotePath(documentNodes, note, reviewPaths)}
                  actions={reviewActions(note)}
                />
              ))}
            </ul>
          </div>
        )}
      </div>
      <div
        style={{
          borderTop: `1px solid ${redesignHairline.standard}`,
          padding: '14px 14px 14px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 9,
        }}
      >
        <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap' }}>
          {canReview && (
            <button
              type="button"
              data-testid="scene-health-review-run"
              style={footButtonStyle}
              disabled={reviewStatus === 'loading'}
              aria-busy={reviewStatus === 'loading'}
              onClick={() => void useSceneReviewStore.getState().review()}
            >
              {reviewStatus === 'loading' ? (
                <span style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em' }}>
                  {REVIEW_LABELS.running}
                </span>
              ) : (
                <>
                  {REVIEW_LABELS.run}
                  {reviewEstimate && reviewDialogue === openDialogue && (
                    <span
                      data-testid="scene-health-review-cost"
                      style={{ fontFamily: redesignFont.mono, fontSize: '10px', letterSpacing: '0.05em', color: redesignText.secondary }}
                    >
                      {reviewCostLabel(reviewEstimate.costEur)}
                    </span>
                  )}
                </>
              )}
            </button>
          )}
          <button
            type="button"
            data-testid="scene-health-export-check"
            style={footButtonStyle}
            disabled={exportCheck.status === 'running'}
            onClick={() => void checkExport()}
          >
            Vérifier l'export Unity
          </button>
        </div>
        {canReview && reviewError && reviewDialogue === openDialogue && (
          <span data-testid="scene-health-review-error" role="alert" style={{ fontSize: '12px', color: redesignText.secondary }}>
            {reviewError}
          </span>
        )}
        <span
          data-testid="scene-health-export-state"
          role="status"
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
            lineHeight: 1.5,
            color: exportCheck.status === 'invalid' ? statusColors.error : redesignText.muted,
          }}
        >
          {exportCheckLine(exportCheck)}
        </span>
        {exportCheck.status === 'invalid' && exportCheck.errors.length > 0 && (
          <ul
            data-testid="scene-health-export-errors"
            style={{ margin: 0, paddingLeft: 14, fontSize: '12px', lineHeight: 1.45, color: redesignText.body }}
          >
            {exportCheck.errors.slice(0, 5).map((message, i) => (
              <li key={i}>{message}</li>
            ))}
            {exportCheck.errors.length > 5 && <li>{`… et ${exportCheck.errors.length - 5} autres`}</li>}
          </ul>
        )}
        {exportCheck.status === 'failed' && (
          <span data-testid="scene-health-export-failed" style={{ fontSize: '12px', color: redesignText.secondary }}>
            {exportCheck.message}
          </span>
        )}
        <span
          style={{
            fontFamily: redesignFont.mono,
            fontSize: '10px',
            letterSpacing: '0.05em',
            lineHeight: 1.7,
            color: redesignText.muted,
          }}
        >
          AUTRES VÉRIFICATIONS :{' '}
          {OTHER_CHECKS.map((check, i) => (
            <span key={check.kind}>
              {i > 0 && ' · '}
              <button
                type="button"
                data-testid={`scene-health-check-${check.kind}`}
                style={{ ...popoverLinkStyle, fontSize: '12px' }}
                onClick={() => openCheck(check.kind)}
              >
                {check.label}
              </button>
            </span>
          ))}
        </span>
      </div>
    </>
  )
}

export function SceneHealthPopover({ open, onToggle, onClose, compact = false, view }: Props) {
  const health = useSceneDiagnosticsStore(useShallow((s) => sceneHealthStatus(s.diagnostics)))
  const [cursor, setCursor] = useState<WarningCursor>({ emptyChoices: 0, unreached: 0 })
  const [flagsOpen, setFlagsOpen] = useState(false)
  const flagsTrigger = useRef<HTMLElement | null>(null)
  const readOnly = useSceneReadOnly()

  const openFlags = () => {
    flagsTrigger.current = document.querySelector<HTMLElement>('[data-testid="scene-health-button"]')
    setFlagsOpen(true)
  }

  return (
    <>
      <StatusBarPopover
        compact={compact}
        id={SCENE_HEALTH_POPOVER_ID}
        label="Santé de la scène"
        open={open}
        onToggle={onToggle}
        onClose={onClose}
        width={394}
        buttonTestId="scene-health-button"
        shrinkable
        buttonColor={health.tone === 'error' ? statusColors.error : undefined}
        buttonContent={
          <>
            <span
              aria-hidden="true"
              style={{ flex: 'none', width: 6, height: 6, borderRadius: 99, background: statusColors[health.tone] }}
            />
            <ShrinkableLabel>{health.label}</ShrinkableLabel>
            <span aria-hidden="true" style={{ color: redesignText.muted }}>
              {open ? '▾' : '▴'}
            </span>
          </>
        }
      >
        <SceneHealthContent
          onClose={onClose}
          compact={compact}
          view={view}
          cursor={cursor}
          setCursor={setCursor}
          onOpenFlags={openFlags}
        />
      </StatusBarPopover>
      {flagsOpen && <SceneFlagsWindow readOnly={readOnly} trigger={flagsTrigger} onClose={() => setFlagsOpen(false)} />}
    </>
  )
}
