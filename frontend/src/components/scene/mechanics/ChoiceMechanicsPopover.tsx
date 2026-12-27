/**
 * Popover « Mécaniques de la réponse » (story 20.9 lot A, board `Graphe`, prop `popover`) : un seul
 * pour toutes les mécaniques d'une réponse, ancré sous la puce qui l'a ouvert (au-dessus si la
 * place manque), hors du zoom du canvas. Test en tête s'il existe, puis la suite de la réponse ou de
 * chaque issue (« Relier à… », « Délier » : `ChoiceLinkRows`), Trait requis, Respect, Influence,
 * Condition, Effets : un résumé et « modifier » ou « + ajouter », qui déplie l'éditeur.
 * Chaque saisie s'écrit dans le store (`updateChoiceMechanics`).
 *
 * ÉCHAP (même dans un champ, sauf pour fermer une liste de suggestions) ou « ÉCHAP » ferment et
 * rendent le focus à la puce ; un clic dehors ferme en laissant le focus où l'auteur a cliqué. TAB
 * boucle dans le popover (socle commun : `AnchoredMechanicsPopover`). Seul un test complet
 * s'écrit : une saisie incomplète reste dans l'éditeur, et le pied le dit.
 *
 * Story 20.19 (R21) : trait, caractéristique, compétence et flag viennent des catalogues ; une
 * saisie inconnue n'est pas écrite (le pied le dit, « … — NON ENREGISTRÉ »), une valeur déjà au
 * document hors catalogue reste, signalée dans le résumé de sa rangée.
 */
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import type { ChoiceMechanicsField } from '../../../store/types/graphState'
import { redesignControl, redesignFont, redesignHairline, redesignRadius, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { AttributeSkillTestEditor } from '../../graph/AttributeSkillTestEditor'
import { ConditionEditor } from '../../graph/conditions/ConditionEditor'
import { EffectEditor } from '../../graph/effects/EffectEditor'
import { TraitRequirementsEditor, type TraitRequirementValue } from '../../shared/TraitRequirementsEditor'
import { choiceHasNonemptyTest, type SlotChoice } from '../../../utils/graphChoiceLabels'
import { catalogTestValue } from '../../../utils/attributeSkillTest'
import { useSkillCheckCatalog } from '../../../hooks/useSkillCheckCatalog'
import { useFlagCatalog } from '../../../hooks/useFlagCatalog'
import { useTraitCatalog } from '../../../hooks/useTraitCatalog'
import { showUndoToast } from '../../../hooks/useNodeRemovalToast'
import { OUT_OF_CATALOG_SUFFIX, isKnownTrait } from '../../../utils/mechanicsCatalog'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { LEGACY_CONDITION_LABEL } from '../../../utils/textCardLayout'
import { scriptNodeTitle } from '../../../utils/scriptPath'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import { formatChoiceEffectsSummary } from '../../../utils/choiceEffects'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import type { ChoiceEffect } from '../../../types/choiceEffects'
import { AnchoredMechanicsPopover, MechanicsRow as Row } from './AnchoredMechanicsPopover'
import { FieldHelp } from '../../help/FieldHelp'
import { ChoiceMechanicsForm } from './choiceMechanicsForm'
import { ChoiceLinkRows } from '../links/ResponseLinkRow'
import {
  mechanicsLinkButtonStyle as linkButtonStyle,
  mechanicsRowsStyle,
  rowOfAnchor,
  type MechanicRow,
} from './mechanicChipsModel'

const signedDelta = (value: number) => (value > 0 ? `+${value}` : `−${Math.abs(value)}`)

const deltaInputStyle: CSSProperties = {
  gridColumn: '2 / 4',
  height: 26,
  width: 90,
  boxSizing: 'border-box',
  padding: '0 7px',
  borderRadius: redesignRadius.control,
  border: `1px solid ${redesignControl.inputBorder}`,
  background: redesignSurface.panel,
  color: redesignText.body,
  fontFamily: redesignFont.mono,
  fontSize: '11px',
}

type Choice = Record<string, unknown> & {
  test?: unknown
  traitRequirements?: TraitRequirementValue[]
  respectDelta?: number | null
  influenceDelta?: number | null
  visibilityConditions?: VisibilityConditionsBlock
  choiceEffects?: ChoiceEffect[]
  condition?: unknown
}

function DeltaField({ label, value, onChange }: { label: string; value: number | null | undefined; onChange: (v: string) => void }) {
  return (
    <input
      type="number"
      aria-label={label}
      value={typeof value === 'number' && Number.isFinite(value) ? value : ''}
      onChange={(event) => onChange(event.target.value)}
      style={deltaInputStyle}
    />
  )
}

export function ChoiceMechanicsPopover({
  nodeId,
  choiceKey,
  num,
  anchor,
  getAnchorElement,
  isInsideOwner,
  onClose,
}: {
  nodeId: string
  choiceKey: string
  /** Numéro affiché de la réponse (« 01 »). */
  num: string
  /** Puce qui l'a ouvert : décide de la rangée dépliée à l'ouverture. */
  anchor: string
  getAnchorElement: () => HTMLElement | null
  /** Clic dans la rangée de puces : ce n'est pas « dehors », la puce décide. */
  isInsideOwner: (target: Node) => boolean
  /** `restoreFocus` : le focus revient à la puce (ÉCHAP, bouton « ÉCHAP »). */
  onClose: (restoreFocus: boolean) => void
}) {
  const node = useGraphStore((s) => s.nodes.find((n) => n.id === nodeId))
  const choices = ((node?.data?.choices ?? []) as Choice[])
  const index = choices.findIndex((c, i) => choiceKeyOf(c, i) === choiceKey)
  const choice = index >= 0 ? choices[index] : undefined
  const idPrefix = useId()
  const [openRow, setOpenRow] = useState<MechanicRow | null>(() => rowOfAnchor(anchor))
  const tested = choice ? choiceHasNonemptyTest(choice) : false
  const [testOpen, setTestOpen] = useState(tested)
  const showTest = tested || testOpen
  /** Saisie de l'éditeur de test depuis son dernier écho du store ; `null` : il montre le store. */
  const [testDraft, setTestDraft] = useState<string | null>(null)
  const storeTest = typeof choice?.test === 'string' ? choice.test : undefined
  useEffect(() => setTestDraft(null), [storeTest])
  const skillCatalog = useSkillCheckCatalog()
  // Catalogue injoignable (ou vide) : saisie libre, seul le format compte ; en chargement, rien ne s'écrit.
  const testCatalog = skillCatalog.status === 'ready' ? skillCatalog : skillCatalog.status === 'error' ? null : undefined
  // Une partie restée celle du test au document passe telle quelle, même hors catalogue.
  const testValueOf = (value: string) => (testCatalog === undefined ? null : catalogTestValue(value, testCatalog, storeTest))
  const testIncomplete =
    showTest && testDraft !== null && testValueOf(testDraft) === null && (testDraft !== '' || tested)
  const { traits: traitCatalog, status: traitStatus } = useTraitCatalog()
  const { status: flagStatus } = useFlagCatalog()
  const [traitPending, setTraitPending] = useState(false)
  const [conditionPending, setConditionPending] = useState(false)
  const [traitRefused, setTraitRefused] = useState(false)
  const [conditionRefused, setConditionRefused] = useState(false)
  // Hors catalogue seulement quand la raison s'affiche ; avant (« Empa »), la saisie est en cours.
  const refused = traitRefused || conditionRefused
  const typing = traitPending || conditionPending
  const loading = (status: string) => status === 'idle' || status === 'loading'
  // Saisie tenue en attente d'un catalogue qui n'est pas encore arrivé : ni refusée ni incomplète.
  const catalogLoading =
    (testIncomplete && loading(skillCatalog.status) && testDraft !== null && catalogTestValue(testDraft, null) !== null) ||
    (traitPending && loading(traitStatus)) ||
    (conditionPending && loading(flagStatus))

  // Catalogue des compétences arrivé pendant la frappe : le test saisi s'écrit s'il passe, comme
  // un champ de `useCatalogField` au passage de l'attente à la vérification.
  const skillStatusRef = useRef(skillCatalog.status)
  useEffect(() => {
    const previous = skillStatusRef.current
    skillStatusRef.current = skillCatalog.status
    if (!loading(previous) || loading(skillCatalog.status) || testDraft === null) return
    const value = testValueOf(testDraft)
    if (value !== null && value !== storeTest) {
      useGraphStore.getState().updateChoiceMechanics(nodeId, choiceKey, 'test', value)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seul le passage du chargement à un état final compte
  }, [skillCatalog.status])
  if (!node || !choice) return null

  const write = (field: ChoiceMechanicsField, value: unknown) =>
    useGraphStore.getState().updateChoiceMechanics(nodeId, choiceKey, field, value)
  const toggle = (row: MechanicRow) => setOpenRow((current) => (current === row ? null : row))
  const title = scriptNodeTitle({
    id: nodeId,
    title: node.data?.title as string | undefined,
    displayName: node.data?.displayName as string | undefined,
  })
  const traits = choice.traitRequirements ?? []
  const traitSummary = traits
    .filter((requirement) => requirement.trait?.trim())
    .map((requirement) => {
      const outside = traitCatalog.length > 0 && !isKnownTrait(requirement.trait, traitCatalog)
      return `${requirement.trait} ≥ ${requirement.minValue ?? 0}${outside ? OUT_OF_CATALOG_SUFFIX : ''}`
    })
    .join(', ')
  const respect = typeof choice.respectDelta === 'number' && Number.isFinite(choice.respectDelta) ? choice.respectDelta : null
  const influence =
    typeof choice.influenceDelta === 'number' && Number.isFinite(choice.influenceDelta) ? choice.influenceDelta : null
  const condition = formatVisibilityConditionsSummary(choice.visibilityConditions)
  const effects = formatChoiceEffectsSummary(choice.choiceEffects)
  const legacyCondition = typeof choice.condition === 'string' ? choice.condition.trim() : ''

  const rows = (
    <div style={mechanicsRowsStyle}>
      <ChoiceLinkRows nodeId={nodeId} choiceKey={choiceKey} num={num} choice={choice as SlotChoice} />
      {!showTest && (
        <Row
          label="Test"
          help="test"
          summary="aucun"
          mono={false}
          empty
          open={false}
          onToggle={() => setTestOpen(true)}
        />
      )}
      <Row
        label="Trait requis"
        help="trait"
        summary={traitSummary || 'aucun'}
        mono
        empty={!traitSummary}
        open={openRow === 'trait'}
        onToggle={() => toggle('trait')}
      >
        <TraitRequirementsEditor
          idPrefix={`${idPrefix}-traits`}
          value={traits}
          onChange={(value) => write('traitRequirements', value)}
          onPendingChange={setTraitPending}
          onRefusedChange={setTraitRefused}
        />
      </Row>
      <Row
        label="Respect"
        help="respect"
        summary={respect === null ? 'aucun' : signedDelta(respect)}
        mono
        empty={respect === null}
        open={openRow === 'respect'}
        onToggle={() => toggle('respect')}
      >
        <DeltaField label="Respect" value={respect} onChange={(value) => write('respectDelta', value)} />
      </Row>
      <Row
        label="Influence"
        help="influence"
        summary={influence === null ? 'aucune' : signedDelta(influence)}
        mono
        empty={influence === null}
        open={openRow === 'influence'}
        onToggle={() => toggle('influence')}
      >
        <DeltaField label="Influence" value={influence} onChange={(value) => write('influenceDelta', value)} />
      </Row>
      <Row
        label="Condition"
        help="choiceCondition"
        summary={condition || 'toujours visible'}
        mono={false}
        empty={!condition}
        open={openRow === 'condition'}
        onToggle={() => toggle('condition')}
      >
        <ConditionEditor
          variant="choice"
          choiceIndex={index}
          onPendingChange={setConditionPending}
          onRefusedChange={setConditionRefused}
        />
      </Row>
      {legacyCondition && (
        <>
          <span style={{ color: redesignText.secondary }}>{LEGACY_CONDITION_LABEL}</span>
          <span style={{ color: redesignText.body, minWidth: 0, overflowWrap: 'anywhere' }}>{legacyCondition}</span>
          <button
            type="button"
            aria-label="Retirer la condition (ancien format)"
            onClick={(event) => {
              // Le bouton part avec la rangée : le focus reste dans le popover.
              event.currentTarget.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true })
              if (write('condition', undefined)) showUndoToast(`${LEGACY_CONDITION_LABEL} retirée`)
            }}
            style={linkButtonStyle}
          >
            retirer
          </button>
        </>
      )}
      <Row
        label="Effets"
        summary={effects || 'aucun'}
        mono={false}
        empty={!effects}
        open={openRow === 'effects'}
        onToggle={() => toggle('effects')}
      >
        <EffectEditor choiceIndex={index} />
      </Row>
    </div>
  )

  return (
    <AnchoredMechanicsPopover
      label="Mécaniques de la réponse"
      testId="choice-mechanics-popover"
      title={`Mécaniques — réponse ${num}, ${title}`}
      footer={`${tested ? '4 ISSUES · CHACUNE SA SUITE · ' : ''}${
        catalogLoading
          ? 'CATALOGUE EN CHARGEMENT — NON ENREGISTRÉ'
          : testIncomplete
          ? 'TEST INCOMPLET — NON ENREGISTRÉ'
          : refused
            ? 'HORS CATALOGUE — NON ENREGISTRÉ'
            : typing
              ? 'SAISIE EN COURS — NON ENREGISTRÉ'
              : 'ENREGISTRÉ AU FIL DE LA SAISIE'
      }`}
      footerTestId="choice-mechanics-footer"
      footerEmphasis={testIncomplete || refused}
      getAnchorElement={getAnchorElement}
      isInsideOwner={isInsideOwner}
      onClose={onClose}
    >
      {showTest && (
        <div data-testid="choice-mechanics-test" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <FieldHelp help="test">
            <span style={{ fontSize: '12px', color: redesignText.secondary }}>Test</span>
          </FieldHelp>
          <AttributeSkillTestEditor
            value={typeof choice.test === 'string' ? choice.test : undefined}
            onChange={(value) => {
              // Un test incomplet reste dans l'éditeur : l'écrire déplacerait déjà la suite en
              // « Réussite » (ou retirerait les issues). Retirer passe par « retirer le test ».
              setTestDraft(value ?? '')
              const written = value === undefined ? null : testValueOf(value)
              if (written !== null) write('test', written)
            }}
          />
          <button
            type="button"
            onClick={() => {
              if (tested) write('test', undefined)
              setTestOpen(false)
              setTestDraft(null)
            }}
            style={{ ...linkButtonStyle, alignSelf: 'flex-start' }}
          >
            {tested ? 'retirer le test' : 'annuler'}
          </button>
        </div>
      )}
      {showTest && <div aria-hidden style={{ height: 1, background: redesignHairline.strong }} />}
      <ChoiceMechanicsForm nodeId={nodeId} choiceKey={choiceKey} choices={choices} index={index}>
        {rows}
      </ChoiceMechanicsForm>
    </AnchoredMechanicsPopover>
  )
}
