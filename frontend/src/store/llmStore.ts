/**
 * Store Zustand pour la sélection du provider et modèle LLM
 */
import { create } from 'zustand'
import { listLLMModels } from '../api/config'
import { DEFAULT_MODEL, MODEL_NAMES, normalizeModelId } from '../constants'

interface LLMModel {
  api_identifier: string;
  display_name: string;
  client_type: 'openai' | 'mistral' | 'openrouter';
  parameters: {
    default_temperature: number;
    max_tokens: number;
  };
}

interface LLMStore {
  provider: 'openai' | 'mistral' | 'openrouter';
  model: string;
  availableModels: LLMModel[];
  setProvider: (provider: 'openai' | 'mistral' | 'openrouter') => void;
  setModel: (model: string) => void;
  setAvailableModels: (models: LLMModel[]) => void;
  loadModels: () => Promise<void>;
  /**
   * Raisonnement des générations du graphe (story 20.25), niveau de session persisté comme
   * le modèle. `default` = défaut du modèle : rien n'est envoyé.
   */
  reasoningEffort: string;
  setReasoningEffort: (effort: string) => void;
}

/** Raisonnement non choisi : le défaut du modèle, rien n'est envoyé. */
export const DEFAULT_REASONING_EFFORT = 'default'
const REASONING_STORAGE_KEY = 'llm-reasoning-effort'

function readStoredReasoning(): string {
  try {
    return localStorage.getItem(REASONING_STORAGE_KEY) || DEFAULT_REASONING_EFFORT
  } catch {
    return DEFAULT_REASONING_EFFORT
  }
}

/** Révision du modèle par défaut déjà appliquée sur ce poste. */
const DEFAULT_REVISION_KEY = 'llm-model-default-revision'
const DEFAULT_REVISION = '2026-12-23-terra'

/**
 * Modèle enregistré, sinon le défaut. Le défaut précédent (Sol) a été écrit dans `llm-model` par
 * la migration des anciens slugs, sans choix de l'auteur : il passe une seule fois à Terra.
 */
function readInitialModel(): string {
  const stored = localStorage.getItem('llm-model')
  const applied = localStorage.getItem(DEFAULT_REVISION_KEY) === DEFAULT_REVISION
  const model =
    stored === null || (!applied && stored === MODEL_NAMES.PREMIUM)
      ? DEFAULT_MODEL
      : normalizeModelId(stored)
  if (!applied) localStorage.setItem(DEFAULT_REVISION_KEY, DEFAULT_REVISION)
  if (stored !== null && model !== stored) localStorage.setItem('llm-model', model)
  return model
}

const initialModel = readInitialModel()

export const useLLMStore = create<LLMStore>((set) => ({
  // État initial
  provider: (localStorage.getItem('llm-provider') as 'openai' | 'mistral' | 'openrouter') || 'openai',
  model: initialModel,
  availableModels: [],
  reasoningEffort: readStoredReasoning(),

  // Actions
  setReasoningEffort: (effort) => {
    try {
      localStorage.setItem(REASONING_STORAGE_KEY, effort)
    } catch {
      // Stockage refusé : le niveau vaut pour la session.
    }
    set({ reasoningEffort: effort })
  },

  setProvider: (provider) => {
    localStorage.setItem('llm-provider', provider);
    set({ provider });
  },

  setModel: (model) => {
    const normalized = normalizeModelId(model)
    localStorage.setItem('llm-model', normalized)
    set({ model: normalized })
  },

  setAvailableModels: (models) => {
    set({ availableModels: models });
  },

  loadModels: async () => {
    try {
      const data = await listLLMModels()
      const apiModels = data.models || []
      const models = apiModels.map((m) => ({
        api_identifier: m.model_identifier,
        display_name: m.display_name,
        client_type: m.client_type as 'openai' | 'mistral' | 'openrouter',
        parameters: {
          default_temperature: 0.7,
          max_tokens: m.max_tokens || 4096,
        },
      }))
      set({ availableModels: models })
    } catch (error) {
      console.error('Erreur lors du chargement des modèles LLM:', error)
    }
  },
}));
