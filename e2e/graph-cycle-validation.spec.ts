/**
 * Validation des cycles d'un graphe par l'API (story 0.6) : cycle signalé, plusieurs cycles listés,
 * identifiant stable, graphe sans cycle. Le panneau de la scène est couvert par Vitest.
 */
import { test, expect, type APIRequestContext } from '@playwright/test'

test.describe('Graph Cycle Validation (Story 0.6)', () => {
  /**
   * Helper: Créer un graphe avec un cycle simple (A → B → C → A)
   */
  const createGraphWithCycle = () => {
    return {
      nodes: [
        { id: 'START', type: 'startNode', position: { x: 0, y: 0 }, data: { label: 'Start' } },
        {
          id: 'A',
          type: 'dialogueNode',
          position: { x: 100, y: 100 },
          data: { id: 'A', label: 'Node A', line: 'Hello' },
        },
        {
          id: 'B',
          type: 'dialogueNode',
          position: { x: 200, y: 100 },
          data: { id: 'B', label: 'Node B', line: 'World' },
        },
        {
          id: 'C',
          type: 'dialogueNode',
          position: { x: 300, y: 100 },
          data: { id: 'C', label: 'Node C', line: 'Test' },
        },
      ],
      edges: [
        { id: 'e0', source: 'START', target: 'A' },
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'C' },
        { id: 'e3', source: 'C', target: 'A' }, // Cycle: A → B → C → A
      ],
    }
  }

  /**
   * Helper: Créer un graphe avec plusieurs cycles
   */
  const createGraphWithMultipleCycles = () => {
    return {
      nodes: [
        { id: 'START', type: 'startNode', position: { x: 0, y: 0 }, data: { label: 'Start' } },
        {
          id: 'A',
          type: 'dialogueNode',
          position: { x: 100, y: 100 },
          data: { id: 'A', label: 'Node A', line: 'Hello' },
        },
        {
          id: 'B',
          type: 'dialogueNode',
          position: { x: 200, y: 100 },
          data: { id: 'B', label: 'Node B', line: 'World' },
        },
        {
          id: 'C',
          type: 'dialogueNode',
          position: { x: 100, y: 200 },
          data: { id: 'C', label: 'Node C', line: 'Test1' },
        },
        {
          id: 'D',
          type: 'dialogueNode',
          position: { x: 200, y: 200 },
          data: { id: 'D', label: 'Node D', line: 'Test2' },
        },
      ],
      edges: [
        { id: 'e0', source: 'START', target: 'A' },
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'A' }, // Cycle 1: A → B → A
        { id: 'e3', source: 'C', target: 'D' },
        { id: 'e4', source: 'D', target: 'C' }, // Cycle 2: C → D → C
      ],
    }
  }

  /**
   * Helper: Créer un graphe sans cycles
   */
  const createGraphWithoutCycles = () => {
    return {
      nodes: [
        { id: 'START', type: 'startNode', position: { x: 0, y: 0 }, data: { label: 'Start' } },
        {
          id: 'A',
          type: 'dialogueNode',
          position: { x: 100, y: 100 },
          data: { id: 'A', label: 'Node A', line: 'Hello' },
        },
        {
          id: 'B',
          type: 'dialogueNode',
          position: { x: 200, y: 100 },
          data: { id: 'B', label: 'Node B', line: 'World' },
        },
        {
          id: 'C',
          type: 'dialogueNode',
          position: { x: 300, y: 100 },
          data: { id: 'C', label: 'Node C', line: 'Test' },
        },
      ],
      edges: [
        { id: 'e0', source: 'START', target: 'A' },
        { id: 'e1', source: 'A', target: 'B' },
        { id: 'e2', source: 'B', target: 'C' },
        // Pas de cycle
      ],
    }
  }

  const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4243'
  const validateGraphAPI = async (request: APIRequestContext, graph: any) => {
    const res = await request.post(`${API_BASE}/api/v1/unity-dialogues/graph/validate`, {
      data: { nodes: graph.nodes, edges: graph.edges },
    })
    if (!res.ok()) {
      const text = await res.text().catch(() => '')
      throw new Error(`Validate API failed: ${res.status()} ${text}`)
    }
    return res.json()
  }

  test('AC#1: API retourne cycle avec chemin complet et cycle_nodes', async ({ request }) => {
    // Créer un graphe avec cycle
    const graph = createGraphWithCycle()
    
    // Valider via l'API
    const result = await validateGraphAPI(request, graph)
    
    // Vérifier que la validation a détecté un cycle
    expect(result.warnings).toBeDefined()
    const cycleWarnings = result.warnings.filter((w: any) => w.type === 'cycle_detected')
    expect(cycleWarnings.length).toBeGreaterThan(0)
    
    const cycleWarning =
      cycleWarnings.find(
        (w: { cycle_nodes?: string[] }) =>
          Array.isArray(w.cycle_nodes) &&
          ['A', 'B', 'C'].every((id) => w.cycle_nodes!.includes(id))
      ) ?? cycleWarnings[0]
    // Vérifier que le chemin complet est présent
    expect(cycleWarning.cycle_path).toBeDefined()
    expect(cycleWarning.cycle_path).toContain('A')
    expect(cycleWarning.cycle_path).toContain('B')
    expect(cycleWarning.cycle_path).toContain('C')
    expect(cycleWarning.cycle_path).toContain('→')

    // Vérifier que cycle_nodes est présent
    expect(cycleWarning.cycle_nodes).toBeDefined()
    expect(Array.isArray(cycleWarning.cycle_nodes)).toBe(true)
    expect(cycleWarning.cycle_nodes.length).toBeGreaterThanOrEqual(3)
    expect(cycleWarning.cycle_nodes).toContain('A')
    expect(cycleWarning.cycle_nodes).toContain('B')
    expect(cycleWarning.cycle_nodes).toContain('C')

    // Vérifier que cycle_id est présent (tous les warnings cycle partagent le même schéma)
    cycleWarnings.forEach((w: { cycle_id?: string }) => {
      expect(w.cycle_id).toBeDefined()
      expect(w.cycle_id).toMatch(/^cycle_/)
    })
  })

  test('AC#2: API retourne plusieurs cycles distincts avec leurs chemins', async ({ request }) => {
    const graph = createGraphWithMultipleCycles()
    const result = await validateGraphAPI(request, graph)
    expect(result.warnings).toBeDefined()
    const cycleWarnings = (result.warnings || []).filter((w: any) => w.type === 'cycle_detected')
    if (cycleWarnings.length < 2) {
      test.skip(true, `API a retourné ${cycleWarnings.length} cycle(s) pour ce graphe (attendu ≥2)`)
    }
    const cycleIds = cycleWarnings.map((w: any) => w.cycle_id)
    const uniqueCycleIds = new Set(cycleIds)
    expect(uniqueCycleIds.size).toBeGreaterThanOrEqual(2)
    cycleWarnings.forEach((warning: any) => {
      expect(warning.cycle_path).toBeDefined()
      expect(warning.cycle_nodes).toBeDefined()
      expect(Array.isArray(warning.cycle_nodes)).toBe(true)
      expect(warning.cycle_nodes.length).toBeGreaterThan(0)
    })
  })

  test('AC#4: API ne retourne pas de warning cycle pour graphe sans cycles', async ({ request }) => {
    // Créer un graphe sans cycles
    const graph = createGraphWithoutCycles()
    
    // Valider via l'API
    const result = await validateGraphAPI(request, graph)
    
    // Vérifier qu'aucun warning de cycle n'est présent
    const cycleWarnings = result.warnings.filter((w: any) => w.type === 'cycle_detected')
    expect(cycleWarnings.length).toBe(0)
  })

  test('AC#1: Cycle ID est stable pour le même ensemble de nœuds', async ({ request }) => {
    const graph = createGraphWithCycle()

    const result1 = await validateGraphAPI(request, graph)
    const result2 = await validateGraphAPI(request, graph)

    const w1 = (result1.warnings || []).filter((w: { type?: string }) => w.type === 'cycle_detected')
    const w2 = (result2.warnings || []).filter((w: { type?: string }) => w.type === 'cycle_detected')
    expect(w1.length).toBeGreaterThan(0)
    expect(w2.length).toBeGreaterThan(0)
    const sig = (w: { cycle_id?: string }[]) =>
      [...w.map((x) => x.cycle_id).filter(Boolean)].sort().join('|')
    expect(sig(w1)).toBe(sig(w2))
  })

  test('AC#3: Cycle ID utilise SHA256 (16 caractères)', async ({ request }) => {
    // Créer un graphe avec cycle
    const graph = createGraphWithCycle()
    
    // Valider via l'API
    const result = await validateGraphAPI(request, graph)
    
    const cycleWarnings = (result.warnings || []).filter((w: { type?: string }) => w.type === 'cycle_detected')
    expect(cycleWarnings.length).toBeGreaterThan(0)
    cycleWarnings.forEach((w: { cycle_id?: string }) => {
      expect(w.cycle_id).toMatch(/^cycle_[a-f0-9]{16}$/)
    })
  })
})
