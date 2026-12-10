import { describe, it, expect } from 'vitest'
import type { Edge } from 'reactflow'
import {
  pickTestConnectionField,
  mergeDialogueNodeFormIntoStoreData,
  mergeTestNodeFormIntoStoreData,
  mergeEndNodeFormIntoStoreData,
  mergeNodeFormIntoStoreData,
  connectionFingerprintFromNodeData,
  applyStoreConnectionFieldsToDialogueFormChoices,
  applyLinearNextNodeFromGraphEdges,
  textFingerprintFromNodeData,
} from '../utils/mergeNodeEditorForm'
import type { Choice, DialogueNodeData, TestNodeData } from '../schemas/nodeEditorSchema'

describe('pickTestConnectionField', () => {
  it('prefers non-empty store string over form', () => {
    expect(pickTestConnectionField('node-a', '')).toBe('node-a')
    expect(pickTestConnectionField('node-a', 'node-b')).toBe('node-a')
  })
  it('uses form when store empty or whitespace-only', () => {
    expect(pickTestConnectionField('', 'node-b')).toBe('node-b')
    expect(pickTestConnectionField('   ', 'node-b')).toBe('node-b')
    expect(pickTestConnectionField(undefined, 'x')).toBe('x')
  })
  it('returns empty string when both empty', () => {
    expect(pickTestConnectionField('', '')).toBe('')
    expect(pickTestConnectionField(undefined, undefined)).toBe('')
  })
})

describe('mergeTestNodeFormIntoStoreData', () => {
  const baseStore: Record<string, unknown> = {
    id: 't1',
    test: 'A+B:1',
    criticalFailureNode: 'cf',
    failureNode: 'f',
    successNode: 's',
    criticalSuccessNode: 'cs',
  }
  const emptyForm: TestNodeData = {
    id: 't1',
    test: 'A+B:1',
    criticalFailureNode: '',
    failureNode: '',
    successNode: '',
    criticalSuccessNode: '',
  }
  it('keeps all four connection ids when form is empty', () => {
    const out = mergeTestNodeFormIntoStoreData(baseStore, emptyForm)
    expect(out.criticalFailureNode).toBe('cf')
    expect(out.failureNode).toBe('f')
    expect(out.successNode).toBe('s')
    expect(out.criticalSuccessNode).toBe('cs')
  })
  it('uses form when store connection fields empty', () => {
    const store = { ...baseStore, criticalFailureNode: '', failureNode: '' }
    const form: TestNodeData = {
      ...emptyForm,
      criticalFailureNode: 'fc',
      failureNode: 'ff',
    }
    const out = mergeTestNodeFormIntoStoreData(store, form)
    expect(out.criticalFailureNode).toBe('fc')
    expect(out.failureNode).toBe('ff')
  })
})

describe('mergeDialogueNodeFormIntoStoreData', () => {
  it('fin voulue (story 20.8 lot B) : lue dans le store, jamais posée ni retirée par le formulaire', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      line: 'x',
      choices: [
        { text: 'c0', choiceId: '0', targetNode: 'END', intendedEnd: true },
        { text: 'c1', choiceId: '1', targetNode: 'END' },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      line: 'x',
      choices: [
        { text: 'c0', choiceId: '0', targetNode: 'END' },
        { text: 'c1', choiceId: '1', targetNode: 'END', intendedEnd: true },
      ],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.choices?.[0]?.intendedEnd).toBe(true)
    expect(out.choices?.[1]).not.toHaveProperty('intendedEnd')
  })

  it('takes targetNode only from store', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      line: 'x',
      choices: [
        { text: 'c0', choiceId: '0', targetNode: 'TGT' },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      line: 'edited',
      choices: [{ text: 'c0', choiceId: '0', targetNode: 'WRONG' }],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.choices?.[0]?.targetNode).toBe('TGT')
    expect(out.choices?.[0]?.choiceId).toBe('0')
    // Story 18.5b (A14) : la réplique vient du store, jamais du formulaire.
    expect(out.line).toBe('x')
  })

  it('falls back to store choice by index when form choiceId is absent from map', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      line: 'x',
      choices: [
        { text: 'c0', choiceId: 'stable', targetNode: 'FROM_STORE' },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      line: 'x',
      choices: [
        {
          text: 'c0',
          choiceId: 'unknown-id',
          targetNode: '',
        },
      ],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.choices?.[0]?.targetNode).toBe('FROM_STORE')
    expect(out.choices?.[0]?.choiceId).toBe('stable')
  })
  it('takes nextNode from store when defined on nodeData', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      line: 'x',
      nextNode: 'NEXT_FROM_STORE',
      choices: [] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      line: 'x',
      nextNode: 'WRONG',
      choices: [],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.nextNode).toBe('NEXT_FROM_STORE')
  })

  it('prefers store test* when set, else form', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      choices: [
        {
          text: 'c',
          choiceId: '0',
          test: 'X:1',
          testSuccessNode: 'STORE_S',
        },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      choices: [
        {
          text: 'c',
          choiceId: '0',
          testSuccessNode: 'FORM_S',
          testFailureNode: 'FORM_F',
        },
      ],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    const c = out.choices?.[0]
    expect(c?.testSuccessNode).toBe('STORE_S')
    expect(c?.testFailureNode).toBe('FORM_F')
  })

  it('prefers store test string when form omits or clears test field', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      choices: [{ text: 'c', choiceId: '0', test: 'Raison+Diplomatie:8' }] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      choices: [{ text: 'c', choiceId: '0', test: '' }],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.choices?.[0]?.test).toBe('Raison+Diplomatie:8')
  })

  it('store choice with explicit empty test* string keeps empty (no fallback to form)', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      choices: [
        {
          text: 'c',
          choiceId: '0',
          testFailureNode: '',
        },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      choices: [{ text: 'c', choiceId: '0', testFailureNode: 'FORM_F' }],
    }
    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData
    expect(out.choices?.[0]?.testFailureNode).toBe('')
  })

  it('matches form choices by choiceId when form order differs from store order (store order kept, 18.6 lot B)', () => {
    const nodeData: Record<string, unknown> = {
      id: 'D1',
      choices: [
        { text: 'first', choiceId: 'choice-a', targetNode: 'NODE_A' },
        { text: 'second', choiceId: 'choice-b', targetNode: 'NODE_B' },
      ] as Choice[],
    }
    const formValues: DialogueNodeData = {
      id: 'D1',
      choices: [
        { text: 'second edited', choiceId: 'choice-b', respectDelta: 2 } as Choice,
        { text: 'first edited', choiceId: 'choice-a', respectDelta: 1 } as Choice,
      ],
    }

    const out = mergeDialogueNodeFormIntoStoreData(nodeData, formValues) as DialogueNodeData

    expect(out.choices?.map((c) => [c.choiceId, c.targetNode, (c as { respectDelta?: number }).respectDelta])).toEqual([
      ['choice-a', 'NODE_A', 1],
      ['choice-b', 'NODE_B', 2],
    ])
  })
})

describe('verrou de la réplique, du locuteur et du titre (stories 18.5b, 18.7, A14)', () => {
  const formOf = (line: string): DialogueNodeData => ({
    id: 'D1',
    speaker: 'Grish',
    line,
    choices: [{ text: 'c0', choiceId: '0', targetNode: '' }],
  })

  it('dialogue : réplique, locuteur et titre du store gagnent sur un formulaire périmé (18.5b, 18.7)', () => {
    const store = {
      id: 'D1',
      speaker: 'Uresaïr',
      title: 'Le pacte',
      line: 'Saisie in-situ',
      choices: [{ text: 'c0', choiceId: '0', targetNode: 'TGT', influenceDelta: 0 }],
    }
    const form = { ...formOf('Périmé'), title: 'Périmé' }
    form.choices = [{ text: 'c0', choiceId: '0', targetNode: '', influenceDelta: 2 } as Choice]
    const out = mergeDialogueNodeFormIntoStoreData(store, form)
    expect(out).toMatchObject({ line: 'Saisie in-situ', speaker: 'Uresaïr', title: 'Le pacte' })
    // Les champs que le panneau écrit encore suivent le formulaire.
    expect((out.choices as Choice[])[0]).toMatchObject({ targetNode: 'TGT', influenceDelta: 2 })
  })

  it('dialogue : textes absents du store, absents du résultat (aucune clé inventée)', () => {
    const form = { ...formOf('Écrit dans le panneau'), title: '' }
    const out = mergeDialogueNodeFormIntoStoreData({ id: 'D1', choices: [] }, form)
    expect('line' in out || 'speaker' in out || 'title' in out).toBe(false)
  })

  it('test : la réplique du store gagne aussi', () => {
    const store = { id: 'T1', test: 'Raison:10', line: 'Du store' }
    const form = { id: 'T1', test: 'Raison:10', line: 'Du formulaire' } as TestNodeData
    expect(mergeTestNodeFormIntoStoreData(store, form).line).toBe('Du store')
  })

  it('dispatcher : même règle pour chaque type porteur de réplique', () => {
    const store = { id: 'D1', line: 'Store', choices: [] }
    expect(mergeNodeFormIntoStoreData('dialogueNode', store, formOf('Form')).line).toBe('Store')
  })

  it('empreinte texte : réplique, locuteur et titre n’en font plus partie', () => {
    const a = textFingerprintFromNodeData('dialogueNode', { speaker: 'G', title: 'T', line: 'A' })
    const b = textFingerprintFromNodeData('dialogueNode', { speaker: 'H', title: 'U', line: 'B' })
    expect(a).toBe(b)
  })
})

describe('verrou du texte des réponses (story 18.6, A14)', () => {
  const form = (choices: Choice[]): DialogueNodeData =>
    ({ id: 'N1', speaker: 'G', line: 'x', choices, nextNode: '' }) as DialogueNodeData

  it('le texte vient du store par choiceId, même si le formulaire est dans un autre ordre (ordre du store, lot B)', () => {
    const store = {
      id: 'N1',
      choices: [
        { choiceId: 'a', text: 'A du store', targetNode: 'T1' },
        { choiceId: 'b', text: 'B du store', targetNode: 'T2' },
      ],
    }
    const out = mergeDialogueNodeFormIntoStoreData(
      store,
      form([
        { choiceId: 'b', text: 'B périmé' },
        { choiceId: 'a', text: 'A périmé' },
      ] as Choice[]),
    )
    expect((out.choices as Choice[]).map((c) => [c.choiceId, c.text, c.targetNode])).toEqual([
      ['a', 'A du store', 'T1'],
      ['b', 'B du store', 'T2'],
    ])
  })

  it('sans choiceId : le texte vient du choix du store au même index', () => {
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ text: 'Écrit dans la carte', targetNode: 'T1' }] },
      form([{ text: 'Périmé' }] as Choice[]),
    )
    expect(out.choices).toEqual([expect.objectContaining({ text: 'Écrit dans la carte', targetNode: 'T1' })])
  })

  it('une réponse vidée dans la scène reste vide', () => {
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ choiceId: 'a', text: '' }] },
      form([{ choiceId: 'a', text: 'Ancien texte' }] as Choice[]),
    )
    expect((out.choices as Choice[])[0].text).toBe('')
  })

  it('lot B : une ligne du formulaire absente du store est abandonnée, jamais recréée', () => {
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ choiceId: 'a', text: 'A' }] },
      form([{ choiceId: 'a', text: 'A' }, { choiceId: 'b', text: 'Supprimée dans la scène', targetNode: 'T2' }] as Choice[]),
    )
    expect((out.choices as Choice[]).map((c) => [c.choiceId, c.text])).toEqual([['a', 'A']])
  })

  it('lot B : une réponse ajoutée dans la scène, pas encore dans le formulaire, est gardée telle quelle', () => {
    const added = { choiceId: 'choice_N1_1', text: '', targetNode: 'END' }
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ choiceId: 'a', text: 'A', targetNode: 'T1' }, added] },
      form([{ choiceId: 'a', text: 'A', respectDelta: 1 } as Choice]),
    )
    expect(out.choices).toEqual([
      expect.objectContaining({ choiceId: 'a', targetNode: 'T1', respectDelta: 1 }),
      added,
    ])
  })

  it('lot B : la mécanique suit sa réponse par choiceId après une suppression dans la scène', () => {
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ choiceId: 'b', text: 'B', targetNode: 'T2' }] },
      form([
        { choiceId: 'a', text: 'A', respectDelta: 1 },
        { choiceId: 'b', text: 'B', respectDelta: 2 },
      ] as Choice[]),
    )
    expect(out.choices).toEqual([expect.objectContaining({ choiceId: 'b', targetNode: 'T2', respectDelta: 2 })])
  })

  it('lot B : la ligne de même index qui désigne une autre réponse du store ne prête pas sa mécanique', () => {
    const out = mergeDialogueNodeFormIntoStoreData(
      { id: 'N1', choices: [{ choiceId: 'c', text: 'C' }, { choiceId: 'a', text: 'A' }] },
      form([{ choiceId: 'a', text: 'A', respectDelta: 1 }] as Choice[]),
    )
    expect((out.choices as Array<Choice & { respectDelta?: number }>).map((c) => [c.choiceId, c.respectDelta])).toEqual([
      ['c', undefined],
      ['a', 1],
    ])
  })

  it('empreinte texte : le texte des réponses n’en fait plus partie', () => {
    const a = textFingerprintFromNodeData('dialogueNode', { speaker: 'G', choices: [{ text: 'A' }] })
    const b = textFingerprintFromNodeData('dialogueNode', { speaker: 'G', choices: [{ text: 'B' }] })
    expect(a).toBe(b)
  })
})

describe('mergeEndNodeFormIntoStoreData', () => {
  it('spreads node and form', () => {
    const out = mergeEndNodeFormIntoStoreData({ id: 'E1', extra: 1 }, { id: 'E1' })
    expect(out.id).toBe('E1')
    expect(out.extra).toBe(1)
  })
})

describe('mergeNodeFormIntoStoreData dispatcher', () => {
  it('routes by nodeType', () => {
    const d = mergeNodeFormIntoStoreData(
      'dialogueNode',
      { id: '1', choices: [] },
      { id: '1', choices: [] } as DialogueNodeData
    )
    expect(d.id).toBe('1')
    const t = mergeNodeFormIntoStoreData(
      'testNode',
      { id: 't', test: 'A:1', criticalFailureNode: 'x' },
      { id: 't', test: 'A:1', criticalFailureNode: '' } as TestNodeData
    )
    expect(t.criticalFailureNode).toBe('x')
  })
})

describe('connectionFingerprintFromNodeData', () => {
  it('is stable for testNode', () => {
    const a = connectionFingerprintFromNodeData('testNode', {
      criticalFailureNode: 'a',
      failureNode: 'b',
    })
    const b = connectionFingerprintFromNodeData('testNode', {
      criticalFailureNode: 'a',
      failureNode: 'b',
    })
    expect(a).toBe(b)
  })
  it('changes when dialogue choice connections change', () => {
    const fp1 = connectionFingerprintFromNodeData('dialogueNode', {
      choices: [{ text: 'x', targetNode: 'A' }],
    })
    const fp2 = connectionFingerprintFromNodeData('dialogueNode', {
      choices: [{ text: 'x', targetNode: 'B' }],
    })
    expect(fp1).not.toBe(fp2)
  })

  it('changes when dialogue nextNode changes', () => {
    const fp1 = connectionFingerprintFromNodeData('dialogueNode', {
      choices: [],
      nextNode: 'A',
    })
    const fp2 = connectionFingerprintFromNodeData('dialogueNode', {
      choices: [],
      nextNode: 'B',
    })
    expect(fp1).not.toBe(fp2)
  })
})

describe('applyStoreConnectionFieldsToDialogueFormChoices', () => {
  it('overlays store connection fields onto form choices', () => {
    const store: Choice[] = [
      { text: 't', choiceId: '0', targetNode: 'NEW', testSuccessNode: 'S' },
    ]
    const form: Choice[] = [{ text: 'edited', choiceId: '0', targetNode: 'OLD' }]
    const merged = applyStoreConnectionFieldsToDialogueFormChoices(store, form)
    expect(merged[0].text).toBe('edited')
    expect(merged[0].choiceId).toBe('0')
    expect(merged[0].targetNode).toBe('NEW')
    expect(merged[0].testSuccessNode).toBe('S')
  })

  it('matches by choiceId instead of index when form choices are reordered (store order, 18.6 lot B)', () => {
    const store: Choice[] = [
      { text: 'first', choiceId: 'choice-a', targetNode: 'NODE_A' },
      { text: 'second', choiceId: 'choice-b', targetNode: 'NODE_B' },
    ]
    const form: Choice[] = [
      { text: 'second edited', choiceId: 'choice-b' },
      { text: 'first edited', choiceId: 'choice-a' },
    ]

    const merged = applyStoreConnectionFieldsToDialogueFormChoices(store, form)

    expect(merged.map((c) => [c.choiceId, c.targetNode, c.text])).toEqual([
      ['choice-a', 'NODE_A', 'first edited'],
      ['choice-b', 'NODE_B', 'second edited'],
    ])
  })

  it('lot B : suit la liste du store — réponse ajoutée dans la scène, réponse retirée', () => {
    const store: Choice[] = [
      { text: 'A', choiceId: 'a', targetNode: 'T1' },
      { text: '', choiceId: 'c', targetNode: 'END' },
    ]
    const form: Choice[] = [
      { text: 'A', choiceId: 'a', targetNode: 'T1', respectDelta: 1 } as Choice,
      { text: 'B', choiceId: 'b', targetNode: 'T2' },
    ]
    const merged = applyStoreConnectionFieldsToDialogueFormChoices(store, form)
    expect(merged).toEqual([
      expect.objectContaining({ choiceId: 'a', respectDelta: 1 }),
      { text: '', choiceId: 'c', targetNode: 'END' },
    ])
  })
})

describe('applyLinearNextNodeFromGraphEdges', () => {
  it('prefers edge with data.edgeType nextNode over legacy Suivant', () => {
    const merged = { id: 'START', choices: [], nextNode: 'MID' }
    const edges = [
      { id: 'a', source: 'START', target: 'MID', label: 'Suivant' },
      { id: 'b', source: 'START', target: 'END', data: { edgeType: 'nextNode' } },
    ] as Edge[]
    const out = applyLinearNextNodeFromGraphEdges('START', merged, edges)
    expect(out.nextNode).toBe('END')
  })

  it('does not override nextNode when node has choices', () => {
    const merged = { choices: [{ text: 'c', choiceId: '0' }], nextNode: 'KEEP' }
    const edges = [{ id: 'x', source: 'START', target: 'END', label: 'Suivant' }] as Edge[]
    const out = applyLinearNextNodeFromGraphEdges('START', merged, edges)
    expect(out.nextNode).toBe('KEEP')
  })
})
