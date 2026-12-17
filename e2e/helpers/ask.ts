/**
 * Client factice de « Demander » (story 20.22) : routes `/api/v1/ai-conversations` simulées dans
 * la page pour les sujets `gdd_query` et `ui_help`, aucun appel LLM ni conversation réelle. Les
 * guides (`/api/v1/help`) et les fiches restent ceux du serveur : une puce SOURCES mène au vrai écran.
 */
import type { Page, Route } from '@playwright/test'

export interface AskSource {
  key: string
  kind: 'fiche' | 'guide'
  name: string
  category: string | null
  category_label: string | null
  entry_id: string | null
  guide_id: string | null
  section_id: string | null
}

export interface AskMock {
  /** Appels reçus, `MÉTHODE chemin`. */
  calls: string[]
  /** Sujets reçus par `POST /preview` et `POST /`. */
  subjects: Array<Record<string, unknown>>
  questions: string[]
}

export interface AskMockOptions {
  sources: AskSource[]
  /** Texte de la réponse, ligne SOURCES déjà retirée (le serveur la retire). */
  answer: string
  /** Sources citées par la réponse. */
  cited: AskSource[]
  answerCostUsd: number
  screenLabel?: string
}

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

export async function mockAsk(page: Page, options: AskMockOptions): Promise<AskMock> {
  const mock: AskMock = { calls: [], subjects: [], questions: [] }
  const estimate = { model_name: 'gpt-6-luna', prompt_tokens: 5_600, completion_tokens: 400, estimated_cost_usd: 0.004, estimated_cost_eur: 0.0037 }
  const now = () => new Date().toISOString()
  const generation = (subject: Record<string, unknown>) => ({
    output_text: null,
    output_line: null,
    reasoning_summary: null,
    model_name: 'gpt-6-luna',
    generated_at: null,
    request_id: null,
    call_id: null,
    option_rank: null,
    option_count: null,
    sources: options.sources,
    screen: subject.kind === 'ui_help' ? subject.screen : null,
    screen_label: subject.kind === 'ui_help' ? (options.screenLabel ?? null) : null,
  })
  let conversation: Record<string, unknown> | null = null
  let messages: Array<Record<string, unknown>> = []

  await page.route('**/api/v1/ai-conversations**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^.*\/api\/v1\/ai-conversations/, '') || '/'
    const method = request.method()
    mock.calls.push(`${method} ${path}`)
    const body = (request.postDataJSON() ?? {}) as Record<string, unknown>

    if (method === 'GET' && path === '/') return json(route, 200, [])
    if (method === 'POST' && path === '/preview') {
      const subject = body.subject as Record<string, unknown>
      mock.subjects.push(subject)
      return json(route, 200, { generation: generation(subject), estimate, max_messages: 40 })
    }
    if (method === 'POST' && path === '/') {
      const subject = body.subject as Record<string, unknown>
      mock.subjects.push(subject)
      conversation = {
        id: 'e2e-ask',
        subject,
        title: String(subject.question ?? ''),
        model_name: 'gpt-6-luna',
        generation: generation(subject),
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
      const user = { id: `u${messages.length}`, position: messages.length, role: 'user', content: question, reasoning_summary: null, llm_call_id: null, model_name: null, cost_usd: null, created_at: now(), sources: [] }
      const assistant = {
        id: `a${messages.length}`,
        position: messages.length + 1,
        role: 'assistant',
        content: options.answer,
        reasoning_summary: null,
        llm_call_id: 'e2e-answer',
        model_name: 'gpt-6-luna',
        cost_usd: options.answerCostUsd,
        created_at: now(),
        sources: options.cited,
      }
      messages = [...messages, user, assistant]
      await new Promise((resolve) => setTimeout(resolve, 300))
      return json(route, 201, { user_message: user, assistant_message: assistant })
    }
    if (method === 'POST' && path.endsWith('/estimate')) return json(route, 200, estimate)
    return json(route, 404, { error: { code: 'not_found', message: `${method} ${path}` } })
  })
  return mock
}
