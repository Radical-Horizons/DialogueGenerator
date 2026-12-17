import { useLLMStore } from '../../../store/llmStore'

/** Libellé du modèle en capitales, d'après le catalogue de session (« GPT-6.2 SOL »). */
export function useModelLabel(modelId: string | null | undefined): string {
  const display = useLLMStore((state) => state.availableModels.find((m) => m.api_identifier === modelId)?.display_name)
  return (display ?? modelId ?? 'LE MODÈLE').toUpperCase()
}
