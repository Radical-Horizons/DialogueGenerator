/**
 * Popover « Mécaniques de la réponse » (story 20.9 lot A, board `Graphe`, prop `popover`) : un seul
 * pour toutes les mécaniques d'une réponse, ancré sous la puce qui l'a ouvert (au-dessus si la
 * place manque), hors du zoom du canvas. Test en tête s'il existe, puis Trait requis, Respect,
 * Influence, Condition, Effets : un résumé et « modifier » ou « + ajouter », qui déplie l'éditeur du
 * panneau. Chaque saisie s'écrit dans le store (`updateChoiceMechanics`).
 *
 * ÉCHAP (même dans un champ, sauf pour fermer une liste de suggestions) ou « ÉCHAP » ferment et
 * rendent le focus à la puce ; un clic dehors ferme en laissant le focus où l'auteur a cliqué. TAB
 * boucle dans le popover (socle commun : `AnchoredMechanicsPopover`). Seul un test complet
 * s'écrit : une saisie incomplète reste dans l'éditeur, et le pied le dit.
 */
import { useEffect, useId, useState, type CSSProperties } from 'react'
import { useGraphStore } from '../../../store/graphStore'
import type { ChoiceMechanicsField } from '../../../store/types/graphState'
import { redesignControl, redesignFont, redesignHairline, redesignRadius, redesignSurface, redesignText } from '../../../theme/redesignTokens'
import { AttributeSkillTestEditor } from '../../graph/AttributeSkillTestEditor'
import { ConditionEditor } from '../../graph/conditions/ConditionEditor'
import { EffectEditor } from '../../graph/effects/EffectEditor'
import { TraitRequirementsEditor, type TraitRequirementValue } from '../../shared/TraitRequirementsEditor'
import { choiceHasNonemptyTest } from '../../../utils/graphChoiceLabels'
import { isCompleteAttributeSkillTest, parseAttributeSkillTest } from '../../../utils/attributeSkillTest'
import { choiceKeyOf } from '../../../utils/stableChoiceId'
import { scriptNodeTitle } from '../../../utils/scriptPath'
import { formatVisibilityConditionsSummary } from '../../../utils/visibilityConditions'
import { formatChoiceEffectsSummary } from '../../../utils/choiceEffects'
import type { VisibilityConditionsBlock } from '../../../types/visibilityConditions'
import type { ChoiceEffect } from '../../../types/choiceEffects'
import { AnchoredMechanicsPopover, MechanicsRow as Row } from './AnchoredMechanicsPopover'
import { ChoiceMechanicsForm } from './choiceMechanicsForm'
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
  const testIncomplete =
    showTest &&
    testDraft !== null &&
    !isCompleteAttributeSkillTest(parseAttributeSkillTest(testDraft)) &&
    (testDraft !== '' || tested)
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
    .map((requirement) => `${requirement.trait} ≥ ${requirement.minValue ?? 0}`)
    .join(', ')
  const respect = typeof choice.respectDelta === 'number' && Number.isFinite(choice.respectDelta) ? choice.respectDelta : null
  const influence =
    typeof choice.influenceDelta === 'number' && Number.isFinite(choice.influenceDelta) ? choice.influenceDelta : null
  const condition = formatVisibilityConditionsSummary(choice.visibilityConditions)
  const effects = formatChoiceEffectsSummary(choice.choiceEffects)

  const rows = (
    <div style={mechanicsRowsStyle}>
      {!showTest && (
        <>
          <span style={{ color: redesignText.secondary }}>Test</span>
          <span style={{ color: redesignText.body }}>aucun</span>
          <button
            type="button"
            aria-label="Ajouter : Test"
            onClick={() => setTestOpen(true)}
            style={linkButtonStyle}
          >
            + ajouter
          </button>
        </>
      )}
      <Row
        label="Trait requis"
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
        />
      </Row>
      <Row
        label="Respect"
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
        summary={condition || 'toujours visible'}
        mono={false}
        empty={!condition}
        open={openRow === 'condition'}
        onToggle={() => toggle('condition')}
      >
        <ConditionEditor variant="choice" choiceIndex={index} />
      </Row>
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
        testIncomplete ? 'TEST INCOMPLET — NON ENREGISTRÉ' : 'ENREGISTRÉ AU FIL DE LA SAISIE'
      }`}
      footerTestId="choice-mechanics-footer"
      footerEmphasis={testIncomplete}
      getAnchorElement={getAnchorElement}
      isInsideOwner={isInsideOwner}
      onClose={onClose}
    >
      {showTest && (
        <div data-testid="choice-mechanics-test" style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <AttributeSkillTestEditor
            value={typeof choice.test === 'string' ? choice.test : undefined}
            onChange={(value) => {
              // Un test incomplet reste dans l'éditeur : l'écrire déplacerait déjà la suite en
              // « Réussite » (ou retirerait les issues). Retirer passe par « retirer le test ».
              setTestDraft(value ?? '')
              if (value !== undefined && isCompleteAttributeSkillTest(parseAttributeSkillTest(value))) {
                write('test', value)
              }
            }}
            dcLabel="Difficulté"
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
