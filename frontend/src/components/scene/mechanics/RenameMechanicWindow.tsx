/**
 * Fenêtre « Renommer une mécanique… » (story 20.19 lot B, R21).
 *
 * Type, De (valeurs présentes dans la scène), Vers (tirée du catalogue du type, refusée sinon),
 * Portée (cette scène ou toutes), puis les occurrences groupées par scène **avant** Appliquer.
 * La scène ouverte se renomme dans le store, en une étape d'undo (`renameMechanicInStore`) ; les
 * autres scènes sont écrites par le serveur à la révision lue par l'aperçu (`api/mechanicsRename`).
 * Une scène en lecture seule est listée et jamais écrite ; une scène modifiée depuis l'aperçu est dite.
 */
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import {
  applyMechanicRename,
  previewMechanicRename,
  type MechanicRenameApplied,
  type MechanicRenamePreview,
} from '../../../api/mechanicsRename'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useSkillCheckCatalog } from '../../../hooks/useSkillCheckCatalog'
import { useTraitCatalog } from '../../../hooks/useTraitCatalog'
import { useGraphStore } from '../../../store/graphStore'
import { useRenameMechanicStore } from '../../../store/renameMechanicStore'
import { buildSavePayload } from '../../../utils/graphSavePayload'
import { renameMechanicInStore } from '../../../store/utils/renameMechanic'
import { captureDialogueOrigin, isGraphLeft, isOriginStillOpen } from '../../../store/utils/dialogueOrigin'
import { savePendingEdits } from '../../../store/utils/versionOrigin'
import {
  redesignAccent,
  redesignFont,
  redesignHairline,
  redesignSpacing,
  redesignState,
  redesignText,
} from '../../../theme/redesignTokens'
import { getErrorMessage } from '../../../types/errors'
import {
  resolveCatalogId,
  resolveFlag,
  renameTargetRefusalMessage,
  resolveTrait,
  traitDatalistOptions,
  type CatalogResolution,
} from '../../../utils/mechanicsCatalog'
import {
  findMechanicOccurrences,
  presentMechanicValues,
  type MechanicKind,
  type MechanicOccurrence,
} from '../../../utils/mechanicsOccurrences'
import { CatalogRefusal } from '../../shared/CatalogRefusal'
import { InactiveAction } from '../../shared/InactiveAction'
import { focusSceneFallback } from '../focusSceneFallback'
import { SceneDialog } from '../SceneWindow'
import { buttonBox, buttonStyle, fieldStyle, monoLabel, rowLabel, rowStyle } from '../sceneStyles'

const KINDS: Array<{ kind: MechanicKind; label: string }> = [
  { kind: 'trait', label: 'Trait' },
  { kind: 'skill', label: 'Compétence' },
  { kind: 'flag', label: 'Flag' },
]

const FIELD_LABELS: Record<MechanicOccurrence['field'], string> = {
  trait: 'trait requis',
  test: 'test',
  condition: 'condition',
  legacy_condition: 'ancienne condition',
  effect: 'effet',
  pose: 'flag posé',
  declaration: 'déclaration du dialogue',
}

const PREVIEW_DELAY_MS = 300

const toggleStyle = (pressed: boolean): CSSProperties => ({
  ...buttonStyle,
  color: pressed ? redesignText.strong : redesignText.secondary,
  borderColor: pressed ? redesignAccent.base : undefined,
  boxShadow: pressed ? `inset 0 -2px 0 ${redesignAccent.base}` : 'none',
})

const inputStyle: CSSProperties = { ...fieldStyle, height: 30, padding: '0 9px', flex: 1, minWidth: 0 }

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

const monoNumber: CSSProperties = { fontFamily: redesignFont.mono, fontSize: '11px' }

/** Nombre en mono (aucun chiffre en sans-serif). */
const Num = ({ value }: { value: number }) => <span style={monoNumber}>{value}</span>

/** « Réplique « … » · réponse 2 · trait requis » */
function OccurrenceLabel({ occurrence }: { occurrence: MechanicOccurrence }) {
  if (occurrence.field === 'declaration') return <>{FIELD_LABELS.declaration}</>
  return (
    <>
      Réplique « {occurrence.excerpt || occurrence.node_id} »
      {occurrence.choice_index !== null && (
        <>
          {' · réponse '}
          <Num value={occurrence.choice_index + 1} />
        </>
      )}
      {` · ${FIELD_LABELS[occurrence.field]}`}
    </>
  )
}

interface Group {
  id: string
  title: string
  writable: boolean
  current: boolean
  occurrences: MechanicOccurrence[]
}

function useTargetResolution(kind: MechanicKind, raw: string) {
  const traitCatalog = useTraitCatalog(kind === 'trait')
  const skillCatalog = useSkillCheckCatalog(kind === 'skill')
  const flagCatalog = useFlagCatalog(kind === 'flag')
  const status = kind === 'trait' ? traitCatalog.status : kind === 'skill' ? skillCatalog.status : flagCatalog.status
  const flagIds = useMemo(() => flagCatalog.flags.map((flag) => flag.id), [flagCatalog.flags])
  const options = useMemo<Array<{ value: string; label?: string }>>(() => {
    if (kind === 'trait') return traitDatalistOptions(traitCatalog.traits)
    if (kind === 'skill') return skillCatalog.skills.map((entry) => ({ value: entry.id, label: entry.label }))
    return flagIds.map((id) => ({ value: id }))
  }, [kind, traitCatalog.traits, skillCatalog.skills, flagIds])
  const empty = options.length === 0
  const resolution: CatalogResolution | null = useMemo(() => {
    const value = raw.trim()
    if (!value || status !== 'ready' || empty) return null
    if (kind === 'trait') return resolveTrait(value, traitCatalog.traits)
    if (kind === 'skill') return resolveCatalogId(value, skillCatalog.skills)
    return resolveFlag(value, flagIds, [])
  }, [raw, status, empty, kind, traitCatalog.traits, skillCatalog.skills, flagIds])
  const loading = status === 'loading' || status === 'idle'
  return { resolution, options, loading, unavailable: !loading && (status === 'error' || empty) }
}

/** Pourquoi « Appliquer » attend, dans l'ordre où l'auteur remplit la fenêtre. */
function applyInactiveReason({
  from,
  target,
  unavailable,
  total,
  unread,
}: {
  from: string
  target: string | null
  unavailable: boolean
  /** Occurrences trouvées, lecture seule comprise. */
  total: number
  /** Les autres scènes n'ont pas pu être lues. */
  unread: boolean
}): string {
  if (unavailable) return 'Catalogue injoignable : renommage impossible.'
  if (!from) return 'Choisir la valeur à renommer.'
  if (target === null) return 'Choisir la nouvelle mécanique.'
  if (from === target) return 'Choisir une mécanique différente.'
  if (total > 0) return 'Toutes les scènes concernées sont en lecture seule.'
  return unread ? "Les autres scènes n'ont pas pu être lues." : 'Aucune occurrence à renommer.'
}

export function RenameMechanicWindow() {
  const prefill = useRenameMechanicStore((state) => state.prefill)
  const trigger = useRenameMechanicStore((state) => state.trigger)
  const close = useRenameMechanicStore((state) => state.close)
  const triggerRef = useRef<HTMLElement>(trigger)
  const fieldId = useId()
  // Après le retour du focus sur l'ouvreur (`SceneWindowFocus`) : il n'a lieu que s'il est encore là.
  useEffect(() => () => queueMicrotask(focusSceneFallback), [])

  const documentId = useGraphStore((state) => state.documentId)
  const documentTitle = useGraphStore((state) => {
    const title = (state.document as Record<string, unknown> | null)?.title
    return typeof title === 'string' && title.trim() ? title.trim() : 'Cette scène'
  })
  const nodes = useGraphStore((state) => state.nodes)
  const edges = useGraphStore((state) => state.edges)
  const bindings = useGraphStore((state) => state.dialogueFlagBindings)

  const [kind, setKind] = useState<MechanicKind>(prefill?.kind ?? 'trait')
  const [from, setFrom] = useState(prefill?.from ?? '')
  const [to, setTo] = useState('')
  const [toSettled, setToSettled] = useState(false)
  const [scope, setScope] = useState<'document' | 'all'>('document')
  const [preview, setPreview] = useState<MechanicRenamePreview | null>(null)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const [applying, setApplying] = useState(false)
  const [summary, setSummary] = useState<{
    local: number
    remote: MechanicRenameApplied | null
    error: string | null
  } | null>(null)

  const { resolution, options, loading, unavailable } = useTargetResolution(kind, to)
  const target = resolution?.known ? resolution.value : null
  const sameAsSource = target !== null && from.trim() === target
  const refused = resolution && !resolution.known && (toSettled || !resolution.prefix) ? resolution : null

  // Le document que l'enregistrement enverrait : frappes non enregistrées comprises.
  const savedDocument = useMemo(
    () => buildSavePayload(useGraphStore.getState()).document,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalculé quand nœuds, arêtes ou déclarations changent
    [nodes, edges, bindings],
  )
  const presentValues = useMemo(() => presentMechanicValues(savedDocument, kind), [savedDocument, kind])
  const localOccurrences = useMemo(
    () => (from.trim() ? findMechanicOccurrences(savedDocument, kind, from, target) : []),
    [savedDocument, kind, from, target],
  )

  const previewKey = scope === 'all' && target && from.trim() && !sameAsSource ? `${kind}|${from}|${target}|${refresh}` : null
  useEffect(() => {
    setPreview(null)
    setPreviewError(null)
    if (!previewKey || !target) return
    let cancelled = false
    setPreviewLoading(true)
    const timer = window.setTimeout(() => {
      previewMechanicRename({
        kind,
        from: from.trim(),
        to: target,
        scope: 'all',
        document_id: documentId,
        exclude_document_id: documentId,
      })
        .then((result) => {
          if (!cancelled) setPreview(result)
        })
        .catch((error: unknown) => {
          if (!cancelled) setPreviewError(getErrorMessage(error))
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false)
        })
    }, PREVIEW_DELAY_MS)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      setPreviewLoading(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `previewKey` résume kind, from, cible et relance
  }, [previewKey, documentId])

  const groups: Group[] = useMemo(() => {
    const list: Group[] = []
    if (localOccurrences.length > 0) {
      list.push({ id: documentId ?? 'current', title: documentTitle, writable: true, current: true, occurrences: localOccurrences })
    }
    if (scope === 'all' && preview) {
      for (const item of preview.documents) {
        list.push({ id: item.document_id, title: item.title, writable: item.writable, current: false, occurrences: item.occurrences })
      }
    }
    return list
  }, [localOccurrences, documentId, documentTitle, scope, preview])

  const total = groups.reduce((sum, group) => sum + group.occurrences.length, 0)
  const writableTotal = groups.filter((group) => group.writable).reduce((sum, group) => sum + group.occurrences.length, 0)
  const waitingPreview = scope === 'all' && target !== null && !sameAsSource && from.trim() !== '' && (previewLoading || (!preview && !previewError))
  const canApply = target !== null && !sameAsSource && writableTotal > 0 && !waitingPreview && !applying
  const pending = applying || waitingPreview || loading
  const inactiveReason =
    canApply || pending
      ? null
      : applyInactiveReason({ from: from.trim(), target, unavailable, total, unread: previewError !== null })

  const changeKind = (next: MechanicKind) => {
    setKind(next)
    setFrom('')
    setTo('')
    setToSettled(false)
    setSummary(null)
  }

  const apply = async () => {
    if (!canApply || target === null) return
    setApplying(true)
    const source = from.trim()
    const origin = captureDialogueOrigin(useGraphStore.getState())
    if (localOccurrences.length > 0) await savePendingEdits()
    const current = useGraphStore.getState()
    if (isGraphLeft(current) || !isOriginStillOpen(origin, current)) {
      // Autre scène ouverte entre-temps : l'aperçu confirmé n'était pas le sien.
      setApplying(false)
      return
    }
    const local = renameMechanicInStore(useGraphStore.getState, kind, source, target)
    if (local > 0) current.markVersionOrigin('rename')
    let remote: MechanicRenameApplied | null = null
    let error: string | null = null
    const others = scope === 'all' && preview ? preview.documents : []
    if (others.length > 0) {
      try {
        remote = await applyMechanicRename({
          kind,
          from: source,
          to: target,
          scope: 'all',
          document_id: documentId,
          exclude_document_id: documentId,
          revisions: Object.fromEntries(others.map((item) => [item.document_id, item.revision])),
        })
      } catch (caught) {
        error = getErrorMessage(caught)
      }
    }
    setSummary({ local, remote, error })
    setApplying(false)
    setRefresh((value) => value + 1)
  }

  const status = (() => {
    if (loading) return 'CATALOGUE EN CHARGEMENT'
    if (unavailable) return 'CATALOGUE INJOIGNABLE — RENOMMAGE IMPOSSIBLE'
    if (sameAsSource) return 'DÉJÀ SOUS CE NOM'
    if (waitingPreview) return 'RECHERCHE DANS LES SCÈNES…'
    if (!from.trim()) return 'CHOISIR LA VALEUR À RENOMMER'
    return `${plural(total, 'OCCURRENCE', 'OCCURRENCES')} · ${plural(groups.length, 'SCÈNE', 'SCÈNES')}`
  })()

  return (
    <SceneDialog title="Renommer une mécanique" trigger={triggerRef} onClose={close}>
      <div data-testid="rename-mechanic-window" style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.md }}>
        <div style={rowStyle} role="group" aria-label="Type">
          <span style={rowLabel}>TYPE</span>
          {KINDS.map((item) => (
            <button
              key={item.kind}
              type="button"
              aria-pressed={kind === item.kind}
              onClick={() => changeKind(item.kind)}
              style={toggleStyle(kind === item.kind)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label style={rowStyle}>
          <span style={rowLabel}>DE</span>
          <input
            data-testid="rename-mechanic-from"
            value={from}
            list={`${fieldId}-from`}
            spellCheck={false}
            onChange={(event) => {
              setFrom(event.target.value)
              setSummary(null)
            }}
            style={inputStyle}
          />
          <datalist id={`${fieldId}-from`}>
            {presentValues.map((value) => (
              <option key={value} value={value} />
            ))}
          </datalist>
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.xs }}>
          <label style={rowStyle}>
            <span style={rowLabel}>VERS</span>
            <input
              data-testid="rename-mechanic-to"
              value={to}
              list={`${fieldId}-to`}
              spellCheck={false}
              aria-invalid={refused ? true : undefined}
              onChange={(event) => {
                setTo(kind === 'flag' ? event.target.value.toUpperCase() : event.target.value)
                setToSettled(false)
                setSummary(null)
              }}
              onBlur={() => setToSettled(true)}
              style={inputStyle}
            />
            <datalist id={`${fieldId}-to`}>
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </datalist>
          </label>
          {refused && (
            <CatalogRefusal
              kind={kind}
              value={to.trim()}
              suggestion={refused.suggestion}
              message={renameTargetRefusalMessage(kind, to)}
              onAccept={(value) => {
                setTo(value)
                setToSettled(false)
              }}
              style={{ paddingLeft: (rowLabel.width as number) + redesignSpacing.sm }}
            />
          )}
        </div>

        <div style={rowStyle} role="group" aria-label="Portée">
          <span style={rowLabel}>PORTÉE</span>
          <button type="button" aria-pressed={scope === 'document'} onClick={() => setScope('document')} style={toggleStyle(scope === 'document')}>
            Cette scène
          </button>
          <button type="button" aria-pressed={scope === 'all'} onClick={() => setScope('all')} style={toggleStyle(scope === 'all')}>
            Toutes les scènes
          </button>
        </div>

        <section aria-label="Occurrences" style={{ borderTop: `1px solid ${redesignHairline.standard}`, paddingTop: redesignSpacing.md }}>
          <div data-testid="rename-mechanic-count" role="status" style={{ ...monoLabel, marginBottom: redesignSpacing.sm }}>
            {status}
          </div>
          {previewError && (
            <p role="alert" style={{ margin: `0 0 ${redesignSpacing.sm}px`, fontSize: '12.5px', color: redesignState.error }}>
              Les autres scènes n'ont pas pu être lues : {previewError}
            </p>
          )}
          {from.trim() && !loading && !waitingPreview && total === 0 && !summary && (
            <p style={{ margin: 0, fontSize: '12.5px', color: redesignText.secondary }}>
              « {from.trim()} » n'apparaît dans aucune {scope === 'all' ? 'scène' : 'réplique de cette scène'}.
            </p>
          )}
          <div style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.md, maxHeight: 260, overflowY: 'auto' }}>
            {groups.map((group) => (
              <div key={group.id} data-testid="rename-mechanic-group">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: redesignSpacing.sm, marginBottom: redesignSpacing.xs }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: redesignText.strong }}>{group.title}</span>
                  <span style={{ ...monoLabel, color: redesignText.label }}>
                    {group.occurrences.length}
                    {group.current ? ' · OUVERTE' : ''}
                  </span>
                  {!group.writable && (
                    <span style={{ fontSize: '12px', color: redesignState.pending }}>lecture seule — non modifiée</span>
                  )}
                </div>
                <ul style={{ margin: 0, paddingLeft: redesignSpacing.lg, display: 'flex', flexDirection: 'column', gap: redesignSpacing.xs }}>
                  {group.occurrences.map((occurrence) => (
                    <li key={occurrence.path} style={{ fontSize: '12.5px', color: redesignText.body }}>
                      <OccurrenceLabel occurrence={occurrence} />{' '}
                      <span style={{ fontFamily: redesignFont.mono, fontSize: '11px', color: redesignText.secondary }}>
                        {occurrence.value}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {summary && <RenameSummary summary={summary} target={target ?? to.trim()} />}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: redesignSpacing.sm }}>
          <InactiveAction reason={inactiveReason}>
            <button
              type="button"
              data-testid="rename-mechanic-apply"
              disabled={pending}
              onClick={() => void apply()}
              className="dg-btn-primary"
              style={buttonBox}
            >
              {applying ? 'Application…' : 'Appliquer'}
            </button>
          </InactiveAction>
        </div>
      </div>
    </SceneDialog>
  )
}

function RenameSummary({
  summary,
  target,
}: {
  summary: { local: number; remote: MechanicRenameApplied | null; error: string | null }
  target: string
}) {
  const remote = summary.remote
  const count = summary.local + (remote?.renamed_count ?? 0)
  const scenes = (summary.local > 0 ? 1 : 0) + (remote?.renamed_documents ?? 0)
  const titles = (status: string) => (remote?.results ?? []).filter((r) => r.status === status).map((r) => r.title)
  const forbidden = titles('forbidden')
  const conflicts = titles('conflict')
  const missing = titles('missing')
  return (
    <div data-testid="rename-mechanic-summary" role="status" style={{ display: 'flex', flexDirection: 'column', gap: redesignSpacing.xs, fontSize: '12.5px' }}>
      <span style={{ color: redesignState.ok }}>
        <Num value={count} /> {count === 1 ? 'occurrence renommée' : 'occurrences renommées'} en « {target} » dans{' '}
        <Num value={scenes} /> {scenes === 1 ? 'scène' : 'scènes'}.
        {summary.local > 0 ? ' CTRL+Z annule le renommage dans la scène ouverte.' : ''}
      </span>
      {forbidden.length > 0 && <span style={{ color: redesignState.pending }}>Lecture seule, non modifiée : {forbidden.join(', ')}.</span>}
      {conflicts.length > 0 && (
        <span style={{ color: redesignState.error }}>
          Modifiée depuis l'aperçu, non renommée : {conflicts.join(', ')}. Appliquer à nouveau pour la reprendre.
        </span>
      )}
      {missing.length > 0 && <span style={{ color: redesignState.error }}>Introuvable : {missing.join(', ')}.</span>}
      {summary.error && <span style={{ color: redesignState.error }}>Les autres scènes n'ont pas été renommées : {summary.error}</span>}
    </div>
  )
}
