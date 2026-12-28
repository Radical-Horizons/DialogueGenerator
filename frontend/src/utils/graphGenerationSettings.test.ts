/** Champs de réglage d'une requête du graphe (stories 20.25 et 20.27 lot C). */
import { beforeEach, describe, expect, it } from 'vitest'
import { useSceneGenerationSettingsStore } from '../store/sceneGenerationSettingsStore'
import { defaultGameRules } from './defaultGameRules'
import {
  currentGraphGenerationSettings,
  graphGenerationSettings,
  withCallMaxChoices,
} from './graphGenerationSettings'
import { currentPromptSettings } from './promptSettings'
import {
  defaultSceneGenerationSettings,
  parseSceneGenerationSettings,
  type SceneGenerationSettings,
} from './sceneGenerationSettings'

const base = { maxContextTokens: undefined, model: 'gpt-6-luna', reasoningEffort: undefined }

const scene = (patch: Partial<SceneGenerationSettings>): SceneGenerationSettings => ({
  ...defaultSceneGenerationSettings(),
  ...patch,
})

describe('graphGenerationSettings — réglages des scènes', () => {
  beforeEach(() => {
    useSceneGenerationSettingsStore.setState({ settings: defaultSceneGenerationSettings() })
  })

  it('par défaut : les quatre règles, nombre libre, notes d’intention coupées, contenu du prompt, rien d’autre', () => {
    expect(graphGenerationSettings(base)).toEqual({
      game_rules: defaultGameRules,
      choices_mode: 'free',
      intent_notes: false,
      ...currentPromptSettings(),
    })
  })

  it('notes d’intention cochées : envoyées à vrai', () => {
    expect(graphGenerationSettings({ ...base, scene: scene({ intentNotes: true }) })).toMatchObject({
      intent_notes: true,
    })
  })

  it('plafond 3, longueur 2000, prompt système : envoyés', () => {
    expect(
      graphGenerationSettings({
        ...base,
        scene: scene({
          systemPrompt: 'PROMPT',
          choices: { mode: 'capped', max: 3 },
          maxCompletionTokens: 2000,
        }),
      }),
    ).toMatchObject({
      system_prompt_override: 'PROMPT',
      max_choices: 3,
      choices_mode: 'capped',
      max_completion_tokens: 2000,
    })
  })

  it('règles vides, prompt système vide ou blanc : rien n’est envoyé', () => {
    const fields = graphGenerationSettings({ ...base, scene: scene({ gameRules: '  ', systemPrompt: ' ' }) })
    expect(fields).not.toHaveProperty('game_rules')
    expect(fields).not.toHaveProperty('system_prompt_override')
  })

  it('sans `scene`, lit le store des Réglages', () => {
    useSceneGenerationSettingsStore.setState({
      settings: scene({ gameRules: 'Règle du store', choices: { mode: 'capped', max: 2 } }),
    })
    expect(currentGraphGenerationSettings(undefined, 'gpt-6-luna')).toMatchObject({
      game_rules: 'Règle du store',
      max_choices: 2,
      choices_mode: 'capped',
    })
  })

  it('le plafond de l’appel l’emporte ; `null` = libre ; absent = Réglages', () => {
    const settings = graphGenerationSettings({ ...base, scene: scene({ choices: { mode: 'capped', max: 3 } }) })
    expect(withCallMaxChoices(settings, 5)).toMatchObject({ max_choices: 5, choices_mode: 'capped' })
    const free = withCallMaxChoices(settings, null)
    expect(free).toMatchObject({ choices_mode: 'free' })
    expect(free).not.toHaveProperty('max_choices')
    expect(withCallMaxChoices(settings, undefined)).toBe(settings)
  })
})

describe('parseSceneGenerationSettings', () => {
  it('valeurs hors bornes ou absentes : défauts', () => {
    expect(
      parseSceneGenerationSettings({
        choices: { mode: 'capped', max: 9 },
        max_completion_tokens: 50,
        system_prompt: '   ',
      }),
    ).toEqual(defaultSceneGenerationSettings())
  })

  it('valeurs rangées : relues telles quelles', () => {
    expect(
      parseSceneGenerationSettings({
        game_rules: '',
        system_prompt: 'P',
        choices: { mode: 'capped', max: 0 },
        max_completion_tokens: 128000,
        intent_notes: true,
      }),
    ).toEqual({
      gameRules: '',
      systemPrompt: 'P',
      choices: { mode: 'capped', max: 0 },
      maxCompletionTokens: 128000,
      intentNotes: true,
    })
  })
})
