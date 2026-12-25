/** Nom et téléchargement du fichier d'un export Unity. */
import { triggerBlobDownloadAsync } from './downloadBlob'
import type { DownloadFilenameStrategy } from './downloadExportOptions'
import { resolveDownloadExportFilename } from './downloadExportOptions'

/**
 * Construit le nom de fichier pour un export Unity.
 */
export function buildUnityExportFilename(filename?: string | null): string {
  const trimmedFilename = filename?.trim()
  if (!trimmedFilename) {
    return 'dialogue_export.json'
  }

  return /\.json$/i.test(trimmedFilename)
    ? trimmedFilename
    : `${trimmedFilename}.json`
}

/**
 * Télécharge le JSON Unity courant sur le poste client.
 */
export async function downloadUnityExport(
  jsonContent: string,
  filename?: string | null,
  callbacks?: { onDownloadStart?: () => void; onDownloadEnd?: () => void },
  filenameStrategy: DownloadFilenameStrategy = 'preserve',
): Promise<void> {
  const resolvedFilename = resolveDownloadExportFilename({
    strategy: filenameStrategy,
    sourceFilename: filename ?? 'dialogue_export',
    jsonContent,
  })
  const blob = new Blob([jsonContent], { type: 'application/json;charset=utf-8' })
  await triggerBlobDownloadAsync({
    blob,
    filename: resolvedFilename,
    onProgressStart: callbacks?.onDownloadStart,
    onProgressEnd: callbacks?.onDownloadEnd,
  })
}
