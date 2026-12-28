/**
 * Réglages qui changent le contenu du prompt, communs à toutes les générations d'une scène : champs des
 * fiches, organisation, vocabulaire et guides narratifs.
 */
import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useContextConfigStore } from '../store/contextConfigStore'
import { useNarrativeGuidesStore } from '../store/narrativeGuidesStore'
import { useVocabularyStore, type VocabularyConfig } from '../store/vocabularyStore'
import type { PromptSettings } from '../types/graph'
import { sentFieldConfigs } from './contextFields'

type ContextChoice = Parameters<typeof sentFieldConfigs>[0] & Pick<PromptSettings, 'organization_mode'>

const contextChoice = (state: ReturnType<typeof useContextConfigStore.getState>): ContextChoice => ({
  fieldConfigs: state.fieldConfigs,
  essentialFields: state.essentialFields,
  narrowedFields: state.narrowedFields,
  organization_mode: state.organization,
})

function promptSettingsOf(
  context: ContextChoice,
  vocabulary: VocabularyConfig,
  includeNarrativeGuides: boolean,
): PromptSettings {
  const fieldConfigs = sentFieldConfigs(context)
  return {
    ...(fieldConfigs && { field_configs: fieldConfigs }),
    organization_mode: context.organization_mode,
    vocabulary_config: { ...vocabulary },
    include_narrative_guides: includeNarrativeGuides,
  }
}

export function currentPromptSettings(): PromptSettings {
  return promptSettingsOf(
    contextChoice(useContextConfigStore.getState()),
    useVocabularyStore.getState().vocabularyConfig,
    useNarrativeGuidesStore.getState().includeNarrativeGuides,
  )
}

/** Les mêmes, suivis : un réglage changé relance l'estimation affichée. */
export function usePromptSettings(): PromptSettings {
  const context = useContextConfigStore(useShallow(contextChoice))
  const vocabulary = useVocabularyStore((state) => state.vocabularyConfig)
  const guides = useNarrativeGuidesStore((state) => state.includeNarrativeGuides)
  return useMemo(() => promptSettingsOf(context, vocabulary, guides), [context, vocabulary, guides])
}
