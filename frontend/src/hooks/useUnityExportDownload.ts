/**
 * Fichier d'export Unity : téléchargé dès que le rendu est conforme, puis gardé par le bandeau de
 * l'éditeur pour le télécharger à nouveau (Story 5.4 / FR52).
 */
import { useCallback, useState } from 'react'
import { downloadUnityExport } from '../utils/unityExportFile'
import { loadDownloadExportOptions, resolveDownloadExportFilename } from '../utils/downloadExportOptions'

export interface LastExportDownload {
  jsonContent: string
  /** Nom du fichier téléchargé, stratégie de nommage appliquée. */
  filename: string
}

export interface UseUnityExportDownloadResult {
  lastExportDownload: LastExportDownload | null
  isDownloading: boolean
  /** Télécharge le fichier, puis le garde pour le bandeau ; rend le nom du fichier parti. */
  deliverExport: (jsonContent: string, filename: string) => Promise<string>
  dismissDownload: () => void
  handleDownloadLastExport: () => void
}

/** Hook état téléchargement post-export single (graphe / bibliothèque). */
export function useUnityExportDownload(): UseUnityExportDownloadResult {
  const [lastExportDownload, setLastExportDownload] = useState<LastExportDownload | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)

  const download = useCallback(
    ({ jsonContent, filename }: LastExportDownload) =>
      downloadUnityExport(jsonContent, filename, {
        onDownloadStart: () => setIsDownloading(true),
        onDownloadEnd: () => setIsDownloading(false),
      }),
    [],
  )

  const deliverExport = useCallback(
    async (jsonContent: string, sourceFilename: string) => {
      const filename = resolveDownloadExportFilename({
        strategy: loadDownloadExportOptions().filenameStrategy,
        sourceFilename,
        jsonContent,
      })
      const file = { jsonContent, filename }
      await download(file)
      setLastExportDownload(file)
      return filename
    },
    [download],
  )

  const dismissDownload = useCallback(() => {
    setLastExportDownload(null)
  }, [])

  const handleDownloadLastExport = useCallback(() => {
    if (lastExportDownload) void download(lastExportDownload)
  }, [lastExportDownload, download])

  return {
    lastExportDownload,
    isDownloading,
    deliverExport,
    dismissDownload,
    handleDownloadLastExport,
  }
}
