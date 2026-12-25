import { beforeEach, describe, expect, it } from 'vitest'
import { useGraphStore } from './graphStore'
import { isComparingReplies, useReplyComparisonStore } from './replyComparisonStore'

const store = () => useReplyComparisonStore.getState()

describe('replyComparisonStore', () => {
  beforeEach(() => {
    store().close()
    store().setAllowed(true)
    useGraphStore.setState({ documentId: 'forge' })
    document.body.innerHTML = ''
  })

  it('liste, puis seconde réplique, puis fermeture', () => {
    const button = document.body.appendChild(document.createElement('button'))
    button.focus()
    store().openPicker('a')
    expect(store()).toMatchObject({ firstId: 'a', secondId: null, documentId: 'forge', trigger: button })
    expect(isComparingReplies()).toBe(true)
    store().choose('a')
    expect(store().secondId).toBeNull()
    store().choose('b')
    expect(store().secondId).toBe('b')
    store().close()
    expect(store()).toMatchObject({ firstId: null, secondId: null, documentId: null, trigger: null })
    expect(isComparingReplies()).toBe(false)
  })

  it('les deux d’un coup ; jamais une réplique avec elle-même', () => {
    store().openPair('a', 'a')
    expect(store().firstId).toBeNull()
    store().openPair('a', 'b')
    expect(store()).toMatchObject({ firstId: 'a', secondId: 'b' })
  })

  it('choisir fenêtre fermée ne fait rien', () => {
    store().choose('b')
    expect(store().secondId).toBeNull()
  })

  it('non permis (téléphone, sans scène) : ne s’ouvre pas, et se ferme', () => {
    store().openPair('a', 'b')
    store().setAllowed(false)
    expect(store().firstId).toBeNull()
    store().openPicker('a')
    expect(store().firstId).toBeNull()
  })
})
