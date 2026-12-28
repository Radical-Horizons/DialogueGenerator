/**
 * Tiroir Contexte (board `Contexte`, story 20.25) : ce que le modèle saura pour la prochaine
 * suite — suite de la réplique sélectionnée, sinon de l'ouverture. Sections et tokens viennent
 * de `POST /graph/prompt-preview`, qui construit le prompt comme la génération ; budget de la
 * fiche, modèle et raisonnement de session se règlent ici et partent avec toute génération.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { useScenePromptPreview, type ScenePromptPreview } from '../../../hooks/useScenePromptPreview'
import { useSceneGeneration, useSceneSheet } from '../../../hooks/useSceneSheet'
import { useContextConfigStore } from '../../../store/contextConfigStore'
import { useGraphStore } from '../../../store/graphStore'
import { useSceneFicheStatusStore } from '../../../store/sceneFicheStatusStore'
import { DEFAULT_REASONING_EFFORT, useLLMStore } from '../../../store/llmStore'
import { reasoningEffortOptionsFor } from '../../../constants'
import {
  redesignFont,
  redesignHairline,
  redesignText,
} from '../../../theme/redesignTokens'
import { GRAPH_AUTO_CONTEXT_TOKENS, modelHasReasoning } from '../../../utils/graphGenerationSettings'
import {
  SCENE_CONTEXT_BUDGETS,
  sceneContextBudget,
  withSceneContextBudget,
  type SceneContextBudget,
} from '../../../utils/sceneSheet'
import { EMPTY_SCENE_REASON } from '../../../utils/inactiveReasons'
import { sceneGddSearch } from '../../../utils/sceneSearch'
import type { PromptPreviewItem, PromptPreviewResponse } from '../../../types/graph'
import type { PromptStructure } from '../../../types/prompt'
import { StructuredPromptView } from '../../generation/StructuredPromptView'
import { InactiveAction } from '../../shared/InactiveAction'
import { useFieldHelp } from '../../help/useFieldHelp'
import { RetryNotice } from '../../shared/RetryNotice'
import { SceneContextSearch } from './SceneContextSearch'
import { SceneContextSections, SectionBar } from './SceneContextSections'
import { SceneContextTools, type ContextToolModal } from './SceneContextTools'
import { DrawerFrame } from './DrawerFrame'
import { SceneDrawerModal } from './SceneDrawerModal'
import { useModalDrawer } from '../../../hooks/useModalDrawer'
import {
  CONTEXT_DRAWER_ID,
  drawerLinkStyle,
  drawerSelectStyle,
  formatTokens,
  formatTotalTokens,
  monoCaps,
} from './contextDrawerStyles'
import { formatEuros } from '../../../utils/formatCurrency'

export interface SceneContextDrawerProps {
  onClose: () => void
  /** Bouton CONTEXTE de la barre d'état : il reprend le focus à la fermeture. */
  returnFocusRef: RefObject<HTMLElement>
  /** Reste de l'enveloppe, `inert` tant que le tiroir est ouvert. */
  inertRootRef?: RefObject<HTMLElement>
}

function namedFiches(names: string[], verb: string): string {
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0]
  return `${names.length} fiche${names.length > 1 ? 's' : ''} ${verb}${names.length > 1 ? 's' : ''}, ${list}`
}

/** Le serveur seul sait quelle région il ajoute et quelles fiches ont quitté le GDD. */
function sentFiches(data: PromptPreviewResponse): PromptPreviewItem[] {
  return data.sections.filter((section) => section.key === 'linked').flatMap((section) => section.items)
}

const budgetTokens = (budget: SceneContextBudget): number => (budget === 'auto' ? GRAPH_AUTO_CONTEXT_TOKENS : budget)

/** Ce que ce budget a coupé, nommé par le serveur ; `null` tant que son aperçu n'est pas là. */
function cutSentence(data: PromptPreviewResponse | null, budget: SceneContextBudget): string | null {
  if (data?.max_context_tokens !== budgetTokens(budget)) return null
  const parts: string[] = []
  if (data.abridged_fiches?.length) parts.push(namedFiches(data.abridged_fiches, 'abrégée'))
  if (data.removed_fiches?.length) parts.push(namedFiches(data.removed_fiches, 'retirée'))
  return parts.length > 0 ? `${parts.join(' ; ')}.` : 'tout passe tel quel.'
}

function budgetSentence(budget: SceneContextBudget, cuts: string | null): JSX.Element {
  const limit = formatTokens(budgetTokens(budget))
  return (
    <>
      <span style={{ fontFamily: redesignFont.mono, fontSize: '10.5px', letterSpacing: '0.06em' }}>
        {budget === 'auto' ? 'AUTO' : cuts === null ? 'PLAFOND' : limit}
      </span>{' '}
      : {cuts ?? `${limit} tokens de fiches au plus.`}
    </>
  )
}

function useTargetLabel(targetId: string | null, isOpening: boolean): string {
  const speaker = useGraphStore((s) => {
    const node = targetId ? s.nodes.find((n) => n.id === targetId) : undefined
    const value = (node?.data as { speaker?: unknown } | undefined)?.speaker
    return typeof value === 'string' ? value : ''
  })
  if (!targetId) return 'AUCUNE RÉPLIQUE'
  if (isOpening) return "SUITE DE L'OUVERTURE"
  return speaker ? `SUITE DE LA RÉPLIQUE DE ${speaker.toUpperCase()}` : `SUITE DE ${targetId.toUpperCase()}`
}

function promptInactiveReason({ targetId, data, loading, failure }: ScenePromptPreview): string | null {
  if (!targetId) return EMPTY_SCENE_REASON
  if (data) return null
  return failure && !loading ? 'Aperçu indisponible : réessayer.' : "L'aperçu se calcule."
}

export function SceneContextDrawer({ onClose, returnFocusRef, inertRootRef }: SceneContextDrawerProps) {
  const panelRef = useRef<HTMLElement>(null)
  const [toolModal, setToolModal] = useState<ContextToolModal>(null)
  const [promptOpen, setPromptOpen] = useState(false)
  useModalDrawer({
    panelRef,
    onClose,
    returnFocusRef,
    inertRootRef,
    active: toolModal === null && !promptOpen,
  })

  const preview = useScenePromptPreview()
  const generation = useSceneGeneration(preview.targetId)
  const { sheet } = useSceneSheet()
  const updateScene = useGraphStore((s) => s.updateScene)
  const selectedDialogueId = useGraphStore((s) => {
    const node = s.selectedNodeId ? s.nodes.find((n) => n.id === s.selectedNodeId) : undefined
    return node?.type === 'dialogueNode' ? node.id : null
  })
  const targetLabel = useTargetLabel(preview.targetId, preview.targetIsOpening)
  const budget = sceneContextBudget(sheet)
  const search = sceneGddSearch(sheet)

  const model = useLLMStore((s) => s.model)
  const availableModels = useLLMStore((s) => s.availableModels)
  const setModel = useLLMStore((s) => s.setModel)
  const loadModels = useLLMStore((s) => s.loadModels)
  const reasoningEffort = useLLMStore((s) => s.reasoningEffort)
  const setReasoningEffort = useLLMStore((s) => s.setReasoningEffort)
  useEffect(() => {
    if (availableModels.length === 0) void loadModels()
  }, [availableModels.length, loadModels])
  // « OPTIMISER » lit la configuration des champs, que rien d'autre ne charge en scène.
  useEffect(() => {
    void useContextConfigStore.getState().loadDefaultConfig()
  }, [])
  // Une synchro du GDD a pu passer depuis l'ouverture de la scène.
  useEffect(() => {
    void useSceneFicheStatusStore.getState().check()
  }, [])
  const budgetHelp = useFieldHelp('budget')
  const reasoningHelp = useFieldHelp('reasoning')
  const reasoningOptions = useMemo(() => reasoningEffortOptionsFor(model), [model])
  const shownEffort = reasoningOptions.some((option) => option.value === reasoningEffort)
    ? reasoningEffort
    : DEFAULT_REASONING_EFFORT

  const data = preview.data
  const unavailable = preview.failure !== null || !preview.targetId

  return (
    <>
      <DrawerFrame panelRef={panelRef} id={CONTEXT_DRAWER_ID} label="Contexte de génération" testId="scene-context-drawer">
        <div
          style={{
            flex: 'none',
            padding: '20px 20px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            borderBottom: `1px solid ${redesignHairline.standard}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={monoCaps(10, '0.12em', redesignText.secondary)}>CONTEXTE DE GÉNÉRATION</span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer le tiroir, ÉCHAP"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                border: 'none',
                background: 'transparent',
                padding: 0,
                ...monoCaps(10, '0.06em'),
                cursor: 'pointer',
              }}
            >
              ÉCHAP
              <span aria-hidden="true" style={{ fontFamily: redesignFont.sans, fontSize: '15px', lineHeight: 1 }}>
                ×
              </span>
            </button>
          </div>
          <h2 style={{ margin: 0, fontSize: '17px', fontWeight: 500, lineHeight: 1.3, color: redesignText.strong }}>
            Ce que le modèle saura pour la prochaine suite
          </h2>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 9 }}>
            <span data-testid="context-drawer-target" style={monoCaps(10, '0.06em')}>
              {targetLabel}
            </span>
            <InactiveAction reason={promptInactiveReason(preview)}>
              <button
                type="button"
                style={{ ...drawerLinkStyle, color: redesignText.body }}
                onClick={() => setPromptOpen(true)}
              >
                Voir le prompt complet ›
              </button>
            </InactiveAction>
          </div>
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 20px 9px' }}>
          {preview.failure && (
            <RetryNotice
              testId="context-drawer-unavailable"
              message={preview.failure}
              onRetry={preview.retry}
              busy={preview.loading}
              style={{ marginBottom: 14 }}
            />
          )}
          {!preview.targetId && (
            <p data-testid="context-drawer-empty" style={{ margin: '0 0 14px', fontSize: '13px', lineHeight: 1.5, color: redesignText.secondary }}>
              Aucune réplique : écrire ou générer la première pour voir le contexte envoyé.
            </p>
          )}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 9 }}>
            {unavailable ? null : data ? (
              <>
                <span
                  data-testid="context-drawer-total"
                  style={{ fontFamily: redesignFont.mono, fontSize: '21px', letterSpacing: '0.01em', color: redesignText.strong }}
                >
                  ≈ {formatTotalTokens(data.prompt_tokens)}
                </span>
                <span style={monoCaps(10, '0.1em', redesignText.secondary)}>TOKENS</span>
              </>
            ) : (
              <span style={monoCaps(11, '0.06em')}>CALCUL…</span>
            )}
            <span style={{ flex: 1 }} />
            <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <label htmlFor="context-drawer-budget" style={monoCaps(10, '0.1em')}>
                  BUDGET
                </label>
                {budgetHelp.button}
              </span>
              <select
                id="context-drawer-budget"
                data-testid="context-drawer-budget"
                value={String(budget)}
                onChange={(event) => {
                  const value = event.target.value
                  const next: SceneContextBudget = value === 'auto' ? 'auto' : (Number(value) as SceneContextBudget)
                  updateScene((current) => withSceneContextBudget(current, next))
                }}
                style={drawerSelectStyle(24, true)}
              >
                <option value="auto">AUTO</option>
                {SCENE_CONTEXT_BUDGETS.map((value) => (
                  <option key={value} value={String(value)}>
                    {formatTokens(value)}
                  </option>
                ))}
              </select>
            </span>
          </div>
          {budgetHelp.note && <div style={{ margin: '9px 0' }}>{budgetHelp.note}</div>}
          {data && !unavailable && <SectionBar sections={data.sections} />}
          <p data-testid="context-drawer-budget-sentence" style={{ margin: data && !unavailable ? 0 : '9px 0 0', fontSize: '12px', lineHeight: 1.45, color: redesignText.secondary }}>
            {budgetSentence(budget, unavailable ? null : cutSentence(data, budget))}
          </p>
          <SceneContextSearch
            sheet={sheet}
            search={search}
            selections={generation.contextSelections}
            sent={data && !unavailable ? sentFiches(data) : null}
            upToDate={!preview.loading}
          />
          {data && !unavailable && (
            <SceneContextSections sections={data.sections} sheet={sheet} selections={generation.contextSelections} />
          )}
          <SceneContextTools
            generation={generation}
            diagnosticsNodeId={selectedDialogueId}
            modal={toolModal}
            onModalChange={setToolModal}
          />
        </div>

        <div
          style={{
            flex: 'none',
            borderTop: `1px solid ${redesignHairline.standard}`,
            padding: '14px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 9 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
              <span style={monoCaps(10, '0.1em')}>MODÈLE</span>
              <select
                data-testid="context-drawer-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                style={drawerSelectStyle(30, false)}
              >
                {!availableModels.some((m) => m.api_identifier === model) && <option value={model}>{model}</option>}
                {availableModels.map((m) => (
                  <option key={m.api_identifier} value={m.api_identifier}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </label>
            {modelHasReasoning(model) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <label htmlFor="context-drawer-reasoning" style={monoCaps(10, '0.1em')}>
                    RAISONNEMENT
                  </label>
                  {reasoningHelp.button}
                </span>
                <select
                  id="context-drawer-reasoning"
                  data-testid="context-drawer-reasoning"
                  value={shownEffort}
                  onChange={(event) => setReasoningEffort(event.target.value)}
                  style={drawerSelectStyle(30, false)}
                >
                  <option value={DEFAULT_REASONING_EFFORT}>Défaut du modèle</option>
                  {reasoningOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          {modelHasReasoning(model) && reasoningHelp.note}
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 9, fontFamily: redesignFont.mono, letterSpacing: '0.05em' }}>
            <span style={monoCaps(10, '0.1em')}>ESTIMATION</span>
            <span style={{ flex: 1 }} />
            {data && !unavailable ? (
              <>
                <span data-testid="context-drawer-cost" style={{ fontSize: '11px', color: redesignText.body }}>
                  ≈ {formatEuros(data.estimated_cost_eur)} € LA SUITE
                </span>
                <span style={{ fontSize: '10px', color: redesignText.muted }}>· 1 OPTION</span>
              </>
            ) : (
              <span style={{ fontSize: '10px', color: redesignText.muted }}>—</span>
            )}
          </div>
        </div>
      </DrawerFrame>
      {promptOpen && data && (
        <SceneDrawerModal title="PROMPT COMPLET DE LA SUITE" onClose={() => setPromptOpen(false)} testId="context-prompt-modal">
          <StructuredPromptView
            prompt={data.raw_prompt}
            structuredPrompt={(data.structured_prompt ?? null) as PromptStructure | null}
          />
        </SceneDrawerModal>
      )}
    </>
  )
}
