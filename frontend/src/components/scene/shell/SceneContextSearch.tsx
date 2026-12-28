/**
 * « Recherche dans le GDD » du tiroir Contexte (board `Contexte`, prop `etat`, story 15.4) : un
 * modèle économique choisit les fiches utiles à la scène, sur un geste de l'auteur seulement.
 * La recherche continue tiroir fermé (`sceneSearchStore`) ; son résultat vit dans la fiche.
 */
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { useSceneFicheStatus, useSearchStaleReasons } from '../../../hooks/useSceneFicheStatus'
import { useSceneReadOnly } from '../../../hooks/useSceneReadOnly'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneSearchStore, type SceneSearchFailure } from '../../../store/sceneSearchStore'
import { openDialogueId } from '../../../store/utils/dialogueOrigin'
import type { ContextSelection } from '../../../types/api'
import type { PromptPreviewItem } from '../../../types/graph'
import type { SceneGddSearch, SearchChanges } from '../../../types/sceneSearch'
import { redesignFont, redesignHairline, redesignRadius, redesignState, redesignText } from '../../../theme/redesignTokens'
import { chosenInSelection, pageKey } from '../../../utils/sceneSearch'
import { hasSearchMatter } from '../../../utils/sceneSearchRequest'
import { listFiches, sceneKeptFiches } from '../../../utils/sceneFicheChoices'
import type { StaleReason } from '../../../utils/sceneSearchFreshness'
import { speakerKey } from '../../../utils/sceneDramatis'
import type { SceneSheet } from '../../../utils/sceneSheet'
import { InactiveAction } from '../../shared/InactiveAction'
import { BudgetReachedNotice } from '../../graph/BudgetReachedNotice'
import { drawerLinkStyle, monoCaps, sectionStyle } from './contextDrawerStyles'
import { formatEuros } from '../../../utils/formatCurrency'
import { isPlaceRegion } from './contextFicheRows'

const EXPECTED_SECONDS = 10

const INTRO =
  'Un modèle économique lit la fiche de scène et choisit dans le GDD les passages, flags et règles du jeu utiles. Toutes les générations de la scène s’en servent ensuite.'

const NOTHING_TO_SEARCH = 'Rien à chercher : la scène n’a ni brief ni réplique.'

/** Un plafond s'arrondit au-dessus : « AU PLUS » reste vrai. */
function maxCostLabel(value: number): string {
  return `AU PLUS ${formatEuros(Math.ceil(value * 100 - 1e-9) / 100)} €`
}

function realCostLabel(value: number): string {
  return value > 0 && value < 0.005 ? '< 0,01 €' : `${formatEuros(value)} €`
}

/** « 11:24 », précédé du jour si la recherche n'est pas d'aujourd'hui. */
function searchedAtLabel(iso: string, now = new Date()): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const time = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  if (date.toDateString() === now.toDateString()) return time
  return `${date.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} · ${time}`
}

/** Compte des fiches choisies ; `whole` : une fiche de la scène part en COMPLET. */
function resultText(chosen: number, kept: number, whole: boolean): string {
  const found =
    chosen === 0 ? 'Aucune fiche de plus' : chosen === 1 ? '1 fiche choisie' : `${chosen} fiches choisies`
  const held = kept > 0 ? `, dont ${kept} gardée${kept > 1 ? 's' : ''}` : ''
  return `${found}${held}. Celles de la scène partent en extrait, avec leurs passages utiles${whole ? ', sauf en COMPLET' : ''}.`
}

/** Repères en mono et leur texte, alignés sur la ligne de base. */
function FactGrid({ facts }: { facts: Array<{ label: string; text: ReactNode }> }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0, 1fr)',
        columnGap: 9,
        rowGap: 3,
        alignItems: 'baseline',
        margin: '5px 0 0',
        fontSize: '12.5px',
        lineHeight: 1.45,
        color: redesignText.body,
      }}
    >
      {facts.map(({ label, text }) => (
        <Fragment key={label}>
          <span style={monoCaps(10, '0.08em')}>{label}</span>
          <span>{text}</span>
        </Fragment>
      ))}
    </div>
  )
}

/** Ce qui a changé depuis le lancement ; rien ne part seul. */
function StaleNotice({ reasons }: { reasons: StaleReason[] }) {
  return (
    <div role="group" aria-label="Recherche à refaire" style={{ margin: '5px 0 0' }}>
      <div style={monoCaps(10, '0.08em', redesignState.pending)}>
        <span aria-hidden="true">▲ </span>RECHERCHE À REFAIRE
      </div>
      <FactGrid facts={reasons} />
    </div>
  )
}

/** Ce que la relance a changé ; la région du lieu, envoyée sans être choisie, n'y est pas nommée. */
function ChangesSinceLastSearch({ changes, region }: { changes: SearchChanges; region: string | null }) {
  const listed = (names: string[]) => names.filter((name) => speakerKey(name) !== speakerKey(region ?? ''))
  const lines = [
    { label: 'AJOUTÉE', names: listed(changes.added) },
    { label: 'PARTIE', names: listed(changes.removed) },
  ].filter(({ names }) => names.length > 0)
  if (lines.length === 0) return <p style={subStyle}>Aucune fiche ajoutée ni partie.</p>
  return (
    <div
      role="group"
      aria-label="Changements depuis la recherche précédente"
    >
      <FactGrid
        facts={lines.map(({ label, names }) => ({ label: `${label}${names.length > 1 ? 'S' : ''}`, text: names.join(', ') }))}
      />
    </div>
  )
}

/** « 4 S · ENVIRON 10 S », compté depuis le lancement, même tiroir rouvert. */
function Elapsed({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  const seconds = Math.max(0, Math.floor((now - startedAt) / 1000))
  return (
    <>
      {seconds} S · ENVIRON {EXPECTED_SECONDS} S
    </>
  )
}

function FailureText({ failure }: { failure: SceneSearchFailure }) {
  if (failure.kind === 'failed') {
    return (
      <p role="alert" style={{ ...textStyle, color: redesignState.error }}>
        {failure.message}
      </p>
    )
  }
  return failure.quota === null ? (
    <p role="alert" style={{ ...textStyle, ...monoCaps(10, '0.06em', redesignState.pending) }}>
      BUDGET MENSUEL ATTEINT · 100 %
    </p>
  ) : (
    <div style={{ marginTop: 7 }}>
      <BudgetReachedNotice quota={failure.quota} />
    </div>
  )
}

const textStyle = { margin: '3px 0 0', fontSize: '12.5px', lineHeight: 1.45 } as const
const subStyle = { margin: '3px 0 0', fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary } as const

export function SceneContextSearch({
  sheet,
  search,
  selections,
  sent,
  upToDate,
}: {
  sheet: SceneSheet
  search: SceneGddSearch | null
  selections: ContextSelection
  /** Fiches de l'aperçu du serveur ; `null` sans aperçu. */
  sent: PromptPreviewItem[] | null
  /** L'aperçu correspond à la fiche de scène : son compte est celui de la génération. */
  upToDate: boolean
}) {
  const readOnly = useSceneReadOnly()
  const dialogueId = useGraphStore((s) => openDialogueId(s))
  const hasMatter = useGraphStore((s) => hasSearchMatter(sheet, s.document?.nodes))
  const run = useSceneSearchStore((s) => (dialogueId ? s.runs[dialogueId] : undefined))
  const failure = useSceneSearchStore((s) => (dialogueId ? s.failures[dialogueId] : undefined))
  const maxCostEur = useSceneSearchStore((s) => s.maxCostEur)
  const { missing } = useSceneFicheStatus()
  const staleReasons = useSearchStaleReasons()

  useEffect(() => {
    if (!readOnly) void useSceneSearchStore.getState().loadEstimate()
  }, [readOnly])

  if (readOnly) return null
  const { start, interrupt, erase } = useSceneSearchStore.getState()

  const chosen = sent && upToDate
    ? sent.filter((item) => item.chosen).map((item) => ({ type: item.category, name: item.name, id: item.fiche_id ?? '' }))
    : chosenInSelection(selections).filter(({ id }) => !missing.has(pageKey(id)))
  const keptIds = new Set(listFiches(sceneKeptFiches(sheet)).map(({ element }) => pageKey(element.id)))
  const keptCount = chosen.filter(({ id }) => keptIds.has(pageKey(id))).length
  // Un nom libre, sans page, n'est pas une fiche envoyée.
  const whole = (sent ?? []).some((item) => !item.chosen && item.fiche_id && item.mode === 'full')
  const region = (sent ?? []).find((item) => isPlaceRegion(item, sheet))

  const label = run ? 'Interrompre' : failure ? 'Réessayer' : search && hasMatter ? 'Refaire la recherche' : 'Chercher les fiches utiles'
  const canRetry = !failure || failure.kind === 'budget' || failure.retry
  const disabled = !run && !hasMatter

  return (
    <section aria-label="Recherche dans le GDD" data-testid="context-search" style={sectionStyle}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, minHeight: 18 }}>
        <span style={monoCaps(10, '0.1em', redesignText.secondary)}>RECHERCHE DANS LE GDD</span>
        <span style={{ flex: 1 }} />
        {/* Les secondes ne s'annoncent pas une à une ; l'arrivée, si. */}
        <span data-testid="context-search-status" aria-live={run ? 'off' : 'polite'} style={monoCaps(10, '0.06em')}>
          {run ? (
            <Elapsed startedAt={run.startedAt} />
          ) : (
            search &&
            !failure &&
            [searchedAtLabel(search.searchedAt), search.costEur === undefined ? null : realCostLabel(search.costEur)]
              .filter(Boolean)
              .join(' · ')
          )}
        </span>
      </div>
      {run ? (
        <div role="status">
          <p style={{ ...textStyle, color: redesignText.body }}>Recherche en cours…</p>
          <p style={subStyle}>Vous pouvez fermer ce tiroir et continuer à écrire.</p>
        </div>
      ) : failure ? (
        <>
          {staleReasons.length > 0 && <StaleNotice reasons={staleReasons} />}
          <FailureText failure={failure} />
          <p style={subStyle}>Le contexte de la scène n’a pas changé.</p>
        </>
      ) : !hasMatter ? (
        <>
          {staleReasons.length > 0 && <StaleNotice reasons={staleReasons} />}
          <p style={{ ...textStyle, color: redesignText.secondary }}>{NOTHING_TO_SEARCH}</p>
        </>
      ) : staleReasons.length > 0 ? (
        <>
          <StaleNotice reasons={staleReasons} />
          <p style={{ ...textStyle, color: redesignText.secondary }}>
            Les fiches choisies restent envoyées jusqu’à la prochaine recherche.
          </p>
        </>
      ) : search ? (
        <>
          <p style={{ ...textStyle, color: redesignText.body }}>{resultText(chosen.length, keptCount, whole)}</p>
          {search.changes && <ChangesSinceLastSearch changes={search.changes} region={region?.name ?? null} />}
        </>
      ) : (
        <p style={{ ...textStyle, color: redesignText.secondary }}>{INTRO}</p>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginTop: 7, minHeight: 28 }}>
        {(run || canRetry) && (
          <InactiveAction reason={disabled ? NOTHING_TO_SEARCH : null}>
            <button
              type="button"
              data-testid="context-search-action"
              onClick={() => (run ? interrupt() : void start())}
              style={{
                height: 28,
                padding: '0 12px',
                borderRadius: redesignRadius.control,
                border: `1px solid ${redesignHairline.keycap}`,
                background: 'transparent',
                color: disabled ? redesignText.muted : redesignText.strong,
                fontFamily: redesignFont.sans,
                fontSize: '12.5px',
                fontWeight: 400,
                whiteSpace: 'nowrap',
                cursor: disabled ? 'default' : 'pointer',
              }}
            >
              {label}
            </button>
          </InactiveAction>
        )}
        {!run && canRetry && maxCostEur !== null && (
          <span data-testid="context-search-cost" style={monoCaps(10, '0.06em')}>
            {maxCostLabel(maxCostEur)}
          </span>
        )}
        {!run && search && (
          <>
            <span style={{ flex: 1 }} />
            <button type="button" aria-label="Effacer la recherche" style={drawerLinkStyle} onClick={erase}>
              Effacer
            </button>
          </>
        )}
      </div>
    </section>
  )
}
