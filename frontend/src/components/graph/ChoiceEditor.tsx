/**
 * Composant pour éditer un choix de dialogue avec conditions et mécaniques RPG. Le texte de la
 * réponse se lit ici et s'écrit dans la scène (story 18.6, A14) : il vient du store, jamais du
 * formulaire.
 */
import { memo, useId, useMemo } from 'react'
import { useFormContext, Controller } from 'react-hook-form'
import { theme } from '../../theme'
import { readonlyFieldInputStyle, readonlyFieldLabelStyle } from '../../theme/fieldTokens'
import { useGraphStore } from '../../store/graphStore'
import { InlineFieldError, fieldErrorBorder } from '../shared/InlineFieldError'
import { DialogueLineText } from '../shared/DialogueLineText'
import { WriteInSceneLink } from './OpenInSceneLink'
import { AttributeSkillTestEditor } from './AttributeSkillTestEditor'
import type { DialogueNodeData } from '../../schemas/nodeEditorSchema'
import { ConnectionTargetSelect } from './ConnectionTargetSelect'
import { ConditionEditor } from './conditions/ConditionEditor'
import { EffectEditor } from './effects/EffectEditor'
import { TraitRequirementsEditor } from '../shared/TraitRequirementsEditor'

export interface ChoiceEditorProps {
  dialogueNodeId: string
  choiceIndex: number
  onRemove?: () => void
  onGenerateForChoice?: (choiceIndex: number) => void
  onCreateEmptyNodeForChoice?: (choiceIndex: number) => void
}

type StoreChoice = { choiceId?: string; text?: unknown }

/** Texte du choix dans le store, résolu comme la fusion du flush : `choiceId`, sinon l'index. */
const readStoreChoiceText =
  (nodeId: string, choiceId: string | undefined, index: number) =>
  (state: ReturnType<typeof useGraphStore.getState>): string => {
    const choices = (state.nodes.find((n) => n.id === nodeId)?.data?.choices ?? []) as StoreChoice[]
    const choice =
      (choiceId ? choices.find((c) => c.choiceId === choiceId) : undefined) ?? choices[index]
    return typeof choice?.text === 'string' ? choice.text : ''
  }

export const ChoiceEditor = memo(function ChoiceEditor({
  dialogueNodeId,
  choiceIndex,
  onRemove,
  onGenerateForChoice,
  onCreateEmptyNodeForChoice,
}: ChoiceEditorProps) {
  const { register, control, watch } = useFormContext<DialogueNodeData>()
  const isGenerating = useGraphStore((state) => state.isGenerating)
  const documentFieldErrors = useGraphStore((state) => state.documentFieldErrors ?? [])
  const firstFieldError = documentFieldErrors[0]
  const clearDocumentFieldError = useGraphStore((state) => state.clearDocumentFieldError ?? (() => {}))
  const choices = watch('choices') || []
  const currentChoice = choices[choiceIndex]
  const documentId = useGraphStore((state) => state.documentId)
  const storeText = useGraphStore(
    readStoreChoiceText(dialogueNodeId, currentChoice?.choiceId, choiceIndex)
  )
  const textLabelId = useId()
  const isConnected = currentChoice?.targetNode && currentChoice.targetNode !== 'END'

  const apiFieldError = (subfield: string): string | undefined =>
    documentFieldErrors.find(
      (e) => e.nodeId === dialogueNodeId && e.field === `choices.${choiceIndex}.${subfield}`,
    )?.message

  const testSourceNodeId = useMemo(
    () => `test-node-${dialogueNodeId}-choice-${choiceIndex}`,
    [dialogueNodeId, choiceIndex]
  )
  
  const testFieldKey = `choices.${choiceIndex}.test`
  const testApiError = apiFieldError('test')
  const shouldFocusTest =
    firstFieldError?.nodeId === dialogueNodeId && firstFieldError?.field === testFieldKey

  return (
    <div
      style={{
        padding: '1rem',
        backgroundColor: theme.background.panel,
        borderRadius: 6,
        border: `1px solid ${theme.border.primary}`,
        marginBottom: '0.75rem',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <h4 style={{ margin: 0, fontSize: '0.9rem', color: theme.text.primary }}>
          Choix #{choiceIndex + 1}
          {isConnected && (
            <span style={{ fontSize: '0.75rem', color: theme.text.secondary, marginLeft: '0.5rem', fontStyle: 'italic' }}>
              (connecté)
            </span>
          )}
        </h4>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {onGenerateForChoice && !isConnected && (
            <button
              type="button"
              onClick={() => onGenerateForChoice(choiceIndex)}
              disabled={isGenerating}
              style={{
                padding: '0.25rem 0.5rem',
                border: `1px solid ${theme.button.primary.background}`,
                borderRadius: 4,
                backgroundColor: theme.button.primary.background,
                color: theme.button.primary.color,
                cursor: isGenerating ? 'not-allowed' : 'pointer',
                opacity: isGenerating ? 0.6 : 1,
                fontSize: '0.75rem',
              }}
              title="Générer la suite pour ce choix"
            >
              {isGenerating ? 'Génération...' : 'Générer'}
            </button>
          )}
          {onCreateEmptyNodeForChoice && !isConnected && (
            <button
              type="button"
              onClick={() => onCreateEmptyNodeForChoice(choiceIndex)}
              style={{
                padding: '0.25rem 0.5rem',
                border: `1px solid ${theme.border.primary}`,
                borderRadius: 4,
                backgroundColor: theme.button.default.background,
                color: theme.button.default.color,
                cursor: 'pointer',
                fontSize: '0.75rem',
              }}
              title="Créer un nœud vide et le lier à ce choix"
            >
              Nœud vide
            </button>
          )}
          {onRemove && (
            <button
              type="button"
              onClick={onRemove}
              style={{
                padding: '0.25rem 0.5rem',
                border: `1px solid ${theme.state.error.border}`,
                borderRadius: 4,
                backgroundColor: theme.state.error.background,
                color: theme.state.error.color,
                cursor: 'pointer',
                fontSize: '0.75rem',
              }}
            >
              Supprimer le choix
            </button>
          )}
        </div>
      </div>
      
      {/* Texte du choix : lu dans le store, écrit dans la scène (story 18.6, A14). */}
      <div style={{ marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 9 }}>
          <span id={textLabelId} style={readonlyFieldLabelStyle()}>
            Texte du choix
          </span>
          <WriteInSceneLink filename={documentId} testId={`choice-write-in-scene-${choiceIndex}`} />
        </div>
        <div
          data-testid={`choice-text-${choiceIndex}`}
          role="textbox"
          aria-readonly="true"
          aria-multiline="true"
          aria-labelledby={textLabelId}
          aria-invalid={Boolean(apiFieldError('text'))}
          style={{
            ...readonlyFieldInputStyle(),
            minHeight: '3rem',
            lineHeight: 1.45,
            color: theme.text.secondary,
            border: `1px dashed ${fieldErrorBorder(Boolean(apiFieldError('text')), theme.border.primary)}`,
          }}
        >
          {storeText.replace(/\*/g, '').trim() ? (
            <DialogueLineText text={storeText} />
          ) : (
            <span style={{ fontStyle: 'italic' }}>Réponse vide</span>
          )}
        </div>
        <InlineFieldError message={apiFieldError('text')} />
      </div>
      
      {/* Nœud cible (affiché seulement si pas de test) */}
      {!currentChoice?.test && (
        <ConnectionTargetSelect
          variant="choice"
          dialogueNodeId={dialogueNodeId}
          choiceIndex={choiceIndex}
          label="Nœud cible"
          value={currentChoice?.targetNode}
          data-testid={`choice-target-select-${choiceIndex}`}
        />
      )}
      
      {/* Test d'attribut */}
      <div style={{ marginBottom: '0.75rem' }}>
        <label
          style={{
            display: 'block',
            marginBottom: '0.5rem',
            fontSize: '0.85rem',
            fontWeight: 'bold',
            color: theme.text.secondary,
          }}
        >
          Test d'attribut
        </label>
        <Controller
          name={`choices.${choiceIndex}.test` as const}
          control={control}
          render={({ field }) => (
            <AttributeSkillTestEditor
              value={field.value}
              onChange={(next) => field.onChange(next ?? '')}
              apiErrorMessage={testApiError}
              onClearApiError={() =>
                clearDocumentFieldError(dialogueNodeId, testFieldKey)
              }
              validationFieldKey={`${dialogueNodeId}::${testFieldKey}`}
              autoFocus={shouldFocusTest}
            />
          )}
        />
      </div>
      
      {/* TestTargets (affichés seulement si test présent) - Remplace le champ "Nœud cible" */}
      {currentChoice?.test && (
        <div style={{ marginBottom: '0.75rem', padding: '0.75rem', backgroundColor: theme.background.secondary, borderRadius: 6, border: `1px solid ${theme.border.primary}` }}>
          <h5 style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', fontWeight: 'bold', color: theme.text.primary }}>
            Destinations du test
          </h5>
          
          <ConnectionTargetSelect
            variant="testHandle"
            testSourceNodeId={testSourceNodeId}
            handle="critical-failure"
            label="Échec critique →"
            value={currentChoice?.testCriticalFailureNode}
            data-testid={`choice-test-cf-${choiceIndex}`}
          />

          <ConnectionTargetSelect
            variant="testHandle"
            testSourceNodeId={testSourceNodeId}
            handle="failure"
            label="Échec →"
            value={currentChoice?.testFailureNode}
            data-testid={`choice-test-f-${choiceIndex}`}
          />

          <ConnectionTargetSelect
            variant="testHandle"
            testSourceNodeId={testSourceNodeId}
            handle="success"
            label="Réussite →"
            value={currentChoice?.testSuccessNode}
            data-testid={`choice-test-s-${choiceIndex}`}
          />

          <ConnectionTargetSelect
            variant="testHandle"
            testSourceNodeId={testSourceNodeId}
            handle="critical-success"
            label="Réussite critique →"
            value={currentChoice?.testCriticalSuccessNode}
            data-testid={`choice-test-cs-${choiceIndex}`}
          />
        </div>
      )}
      
      {/* Modificateurs d'influence et respect */}
      <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '0.75rem' }}>
        <div style={{ flex: 1 }}>
          <label
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              color: theme.text.secondary,
            }}
          >
            Modificateur d'influence
          </label>
          <input
            type="number"
            {...register(`choices.${choiceIndex}.influenceDelta` as const, { valueAsNumber: true })}
            placeholder="ex: +1, -1"
            style={{
              width: '100%',
              padding: '0.5rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: 4,
              backgroundColor: theme.background.tertiary,
              color: theme.text.primary,
              fontSize: '0.85rem',
              fontFamily: 'monospace',
            }}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label
            style={{
              display: 'block',
              marginBottom: '0.5rem',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              color: theme.text.secondary,
            }}
          >
            Modificateur de respect
          </label>
          <input
            type="number"
            {...register(`choices.${choiceIndex}.respectDelta` as const, { valueAsNumber: true })}
            placeholder="ex: +1, -1"
            style={{
              width: '100%',
              padding: '0.5rem',
              border: `1px solid ${theme.border.primary}`,
              borderRadius: 4,
              backgroundColor: theme.background.tertiary,
              color: theme.text.primary,
              fontSize: '0.85rem',
              fontFamily: 'monospace',
            }}
          />
        </div>
      </div>
      
      {/* Traits requis */}
      <div style={{ marginBottom: '0.75rem' }}>
        <label
          style={{
            display: 'block',
            marginBottom: '0.5rem',
            fontSize: '0.85rem',
            fontWeight: 'bold',
            color: theme.text.secondary,
          }}
        >
          Traits requis
        </label>
        <Controller
          name={`choices.${choiceIndex}.traitRequirements` as const}
          control={control}
          render={({ field }) => (
            <TraitRequirementsEditor
              idPrefix={`choice-${choiceIndex}-trait-requirements`}
              value={field.value}
              onChange={field.onChange}
            />
          )}
        />
      </div>

      <ConditionEditor variant="choice" choiceIndex={choiceIndex} />

      <EffectEditor choiceIndex={choiceIndex} />
    </div>
  )
})
