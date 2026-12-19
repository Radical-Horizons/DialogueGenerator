/**
 * Client factice de la Discussion avec l'IA (story 20.21) : historique d'usage du dialogue et
 * routes `/api/v1/ai-conversations` simulés dans la page, aucun appel LLM ni conversation réelle.
 */
import type { Page, Route } from '@playwright/test'

export interface DiscussionMock {
  /** Appels reçus, `MÉTHODE chemin` (sans la requête). */
  calls: string[]
  /** Questions reçues par `POST …/messages`. */
  questions: string[]
}

export interface DiscussionMockOptions {
  dialogueId: string
  /** Répliques citées par l'historique d'usage (génération rattachée). */
  generatedNodes: string[]
  /** Réplique écrite par la génération (`output_line`). */
  outputLine: string
  answer: string
  answerCostUsd: number
  /** Intention déclarée à la génération (story 20.23) ; absente : génération sans note. */
  intention?: string
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

export async function mockDiscussion(page: Page, options: DiscussionMockOptions): Promise<DiscussionMock> {
  const mock: DiscussionMock = { calls: [], questions: [] }
  const generation = {
    output_text: JSON.stringify({ title: 'Ouverture', node: { line: options.outputLine } }),
    output_line: options.outputLine,
    intention: options.intention ?? null,
    reasoning_summary: 'Keep the craft vocabulary and end on a question.',
    model_name: 'gpt-6.2-sol',
    generated_at: new Date().toISOString(),
    request_id: 'e2e-request',
    call_id: 'e2e-call',
    option_rank: null,
    option_count: null,
  }
  const estimate = {
    model_name: 'gpt-6.2-sol',
    prompt_tokens: 12_400,
    completion_tokens: 1_000,
    estimated_cost_usd: 0.03,
    estimated_cost_eur: 0.0276,
  }
  const now = () => new Date().toISOString()
  let conversation: Record<string, unknown> | null = null
  let messages: Array<Record<string, unknown>> = []

  await page.route('**/api/v1/llm-usage/dialogue/*/costs', (route) =>
    json(route, 200, {
      dialogue_id: options.dialogueId,
      total_cost_eur: 0.02,
      node_count: options.generatedNodes.length,
      avg_cost_per_node_eur: 0.02,
      breakdown: options.generatedNodes.map((node_id) => ({
        node_id,
        timestamp: now(),
        model_name: 'gpt-6.2-sol',
        prompt_tokens: 12_000,
        completion_tokens: 400,
        cost_eur: 0.02,
        success: true,
        deleted: false,
      })),
    }),
  )

  await page.route('**/api/v1/ai-conversations**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^.*\/api\/v1\/ai-conversations/, '') || '/'
    const method = request.method()
    mock.calls.push(`${method} ${path}`)
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>

    if (method === 'GET' && path === '/') {
      return json(route, 200, conversation ? [{ ...conversation, message_count: messages.length }] : [])
    }
    if (method === 'POST' && path === '/preview') {
      return json(route, 200, { generation, estimate, max_messages: 40 })
    }
    if (method === 'POST' && path === '/') {
      conversation = {
        id: 'e2e-conversation',
        subject: body.subject,
        title: 'Ouverture',
        model_name: 'gpt-6.2-sol',
        generation,
        messages: [],
        created_at: now(),
        updated_at: now(),
        max_messages: 40,
      }
      return json(route, 201, conversation)
    }
    if (method === 'POST' && path.endsWith('/messages')) {
      const question = String(body.content ?? '')
      mock.questions.push(question)
      const user = { id: `u${messages.length}`, position: messages.length, role: 'user', content: question, reasoning_summary: null, llm_call_id: null, model_name: null, cost_usd: null, created_at: now() }
      const assistant = {
        id: `a${messages.length}`,
        position: messages.length + 1,
        role: 'assistant',
        content: options.answer,
        reasoning_summary: null,
        llm_call_id: 'e2e-answer',
        model_name: 'gpt-6.2-sol',
        cost_usd: options.answerCostUsd,
        created_at: now(),
      }
      messages = [...messages, user, assistant]
      // Laisse voir « … RÉPOND » et le champ verrouillé.
      await new Promise((resolve) => setTimeout(resolve, 400))
      return json(route, 201, { user_message: user, assistant_message: assistant })
    }
    if (method === 'POST' && path.endsWith('/estimate')) {
      return json(route, 200, { ...estimate, prompt_tokens: estimate.prompt_tokens + 200 * messages.length })
    }
    if (method === 'GET' && conversation && path === `/${conversation.id}`) {
      return json(route, 200, { ...conversation, messages })
    }
    return json(route, 404, { error: { code: 'not_found', message: 'introuvable' } })
  })

  return mock
}
