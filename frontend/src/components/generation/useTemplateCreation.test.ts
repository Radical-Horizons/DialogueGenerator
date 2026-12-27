import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { getContextDroppingRules } from '../../api/graph'
import { useTemplateStore } from '../../store/templateStore'
import type { ContextDroppingRules } from '../../types/graph'
import type { TemplateConfiguration } from '../../types/template'
import { DEFAULT_CONTEXT_DROPPING_RULES } from '../../utils/contextDroppingOverlay'
import { useTemplateCreation } from './useTemplateCreation'

vi.mock('../../api/graph', () => ({ getContextDroppingRules: vi.fn() }))

const snapshot = {
  characters: [],
  locations: [],
  region: '',
  sceneType: 'Generic',
  instructions: '',
} as TemplateConfiguration
const profile = (rules_profile: ContextDroppingRules['rules_profile']): ContextDroppingRules => ({
  ...DEFAULT_CONTEXT_DROPPING_RULES,
  rules_profile,
})
const createTemplate = vi.fn()

function open() {
  let answer: (rules: ContextDroppingRules) => void = () => undefined
  let refuse: (reason: Error) => void = () => undefined
  vi.mocked(getContextDroppingRules).mockReturnValue(
    new Promise((resolve, reject) => {
      answer = resolve
      refuse = reject
    }),
  )
  const { result } = renderHook(() => useTemplateCreation(snapshot, vi.fn()))
  act(() => result.current.changeFields({ name: 'Duel' }))
  return { result, answer, refuse }
}

beforeEach(() => {
  vi.clearAllMocks()
  createTemplate.mockResolvedValue({ warnings: [] })
  useTemplateStore.setState({ createTemplate })
})

it('ne se crée qu’une fois les règles globales lues, puis les emporte', async () => {
  const { result, answer } = open()
  expect(result.current.canCreate).toBe(false)

  await act(async () => answer(profile('light')))
  expect(result.current.canCreate).toBe(true)
  await act(() => result.current.create())
  expect(createTemplate).toHaveBeenCalledWith(
    expect.objectContaining({
      category: 'Général',
      icon: '📋',
      configuration: { ...snapshot, contextDroppingRules: profile('light') },
    }),
  )
})

it('garde les règles déjà réglées par l’auteur quand les règles globales arrivent après', async () => {
  const { result, answer } = open()
  act(() => result.current.changeRules(profile('light')))
  await act(async () => answer(profile('strict')))
  expect(result.current.rules.rules_profile).toBe('light')
})

it('règles globales illisibles : les règles par défaut, sans bloquer la création', async () => {
  const { result, refuse } = open()
  await act(async () => refuse(new Error('500')))
  await waitFor(() => expect(result.current.canCreate).toBe(true))
  expect(result.current.rules).toEqual(DEFAULT_CONTEXT_DROPPING_RULES)
})
