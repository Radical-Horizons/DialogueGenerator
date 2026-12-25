/**
 * Sélecteur du modèle LLM, groupé par fournisseur
 */
import React, { useEffect } from 'react';
import { useLLMStore } from '../../store/llmStore';
import { theme } from '../../theme';
import { StyledSelect } from '../shared/StyledSelect';

export interface ModelSelectorProps {
  style?: React.CSSProperties;
}

export const ModelSelector: React.FC<ModelSelectorProps> = ({ style }) => {
  const { model, availableModels, setModel, loadModels } = useLLMStore();

  useEffect(() => {
    loadModels();
  }, [loadModels]);

  // Grouper les modèles par provider
  const modelsByProvider = availableModels.reduce((acc, m) => {
    if (!acc[m.client_type]) {
      acc[m.client_type] = [];
    }
    acc[m.client_type].push(m);
    return acc;
  }, {} as Record<string, typeof availableModels>);

  return (
    <StyledSelect
      id="model-select"
      value={model}
      onChange={(e) => setModel(e.target.value)}
      style={{
        width: '100%',
        padding: '0.5rem',
        boxSizing: 'border-box',
        backgroundColor: theme.input.background,
        border: `1px solid ${theme.input.border}`,
        color: theme.input.color,
        borderRadius: '4px',
        fontSize: '0.9rem',
        ...style,
      }}
    >
      {Object.entries(modelsByProvider).map(([providerType, models]) => (
        <optgroup
          key={providerType}
          label={
            providerType === 'openai'
              ? 'OpenAI'
              : providerType === 'mistral'
                ? 'Mistral'
                : providerType === 'openrouter'
                  ? 'OpenRouter'
                  : providerType.charAt(0).toUpperCase() + providerType.slice(1)
          }
        >
          {models.map((m) => (
            <option key={m.api_identifier} value={m.api_identifier}>
              {m.display_name}
            </option>
          ))}
        </optgroup>
      ))}
    </StyledSelect>
  );
};
