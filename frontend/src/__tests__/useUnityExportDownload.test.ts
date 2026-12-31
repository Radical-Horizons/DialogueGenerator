/**
 * Story 5.4 — fichier d'export : téléchargé à la livraison, puis gardé pour le bandeau.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useUnityExportDownload } from '../hooks/useUnityExportDownload'

vi.mock('../utils/unityExportFile', () => ({
  downloadUnityExport: vi.fn(),
  buildUnityExportFilename: (name: string) => (name.endsWith('.json') ? name : `${name}.json`),
}))

import { downloadUnityExport } from '../utils/unityExportFile'
import { DEFAULT_DOWNLOAD_EXPORT_OPTIONS, saveDownloadExportOptions } from '../utils/downloadExportOptions'

describe('useUnityExportDownload', () => {
  beforeEach(() => {
    vi.mocked(downloadUnityExport).mockReset()
  })

  it('deliverExport télécharge aussitôt, puis garde le fichier pour le bandeau', async () => {
    const { result } = renderHook(() => useUnityExportDownload())

    let sent = ''
    await act(async () => {
      sent = await result.current.deliverExport('{"nodes":[]}', 'quest_arc')
    })

    expect(downloadUnityExport).toHaveBeenCalledExactlyOnceWith('{"nodes":[]}', 'quest_arc.json', expect.anything())
    expect(sent).toBe('quest_arc.json')
    expect(result.current.lastExportDownload).toEqual({
      jsonContent: '{"nodes":[]}',
      filename: 'quest_arc.json',
    })
  })

  it('nommage « slug » : toast, bandeau et fichier portent le même nom', async () => {
    saveDownloadExportOptions({ ...DEFAULT_DOWNLOAD_EXPORT_OPTIONS, filenameStrategy: 'slug' })
    try {
      const { result } = renderHook(() => useUnityExportDownload())
      await act(async () => {
        expect(await result.current.deliverExport('{"title":"La forge"}', 'scene_a.json')).toBe('la_forge.json')
      })
      expect(vi.mocked(downloadUnityExport).mock.calls[0][1]).toBe('la_forge.json')
      expect(result.current.lastExportDownload?.filename).toBe('la_forge.json')
    } finally {
      saveDownloadExportOptions(DEFAULT_DOWNLOAD_EXPORT_OPTIONS)
    }
  })

  it('fichier non parti : pas de bandeau', async () => {
    vi.mocked(downloadUnityExport).mockRejectedValueOnce(new Error('bloqué'))
    const { result } = renderHook(() => useUnityExportDownload())
    await act(async () => {
      await expect(result.current.deliverExport('{}', 'a.json')).rejects.toThrow('bloqué')
    })
    expect(result.current.lastExportDownload).toBeNull()
  })

  it('handleDownloadLastExport télécharge à nouveau le même fichier', async () => {
    const { result } = renderHook(() => useUnityExportDownload())

    await act(async () => {
      await result.current.deliverExport('{"nodes":[{"id":"START"}]}', 'quest_arc')
    })

    act(() => {
      result.current.handleDownloadLastExport()
    })

    expect(downloadUnityExport).toHaveBeenCalledTimes(2)
    expect(downloadUnityExport).toHaveBeenLastCalledWith(
      '{"nodes":[{"id":"START"}]}',
      'quest_arc.json',
      expect.objectContaining({
        onDownloadStart: expect.any(Function),
        onDownloadEnd: expect.any(Function),
      }),
    )
  })

  it('dismissDownload efface lastExportDownload', async () => {
    const { result } = renderHook(() => useUnityExportDownload())

    await act(async () => {
      await result.current.deliverExport('{}', 'a.json')
      result.current.dismissDownload()
    })

    expect(result.current.lastExportDownload).toBeNull()
  })
})
