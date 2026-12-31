/**
 * Fenêtres de l'Accueil chargées à l'ouverture (`lazyWithReload`), pour un premier écran plus léger.
 * L'Accueil les télécharge d'avance au repos : l'ouverture se fait alors sans attente, et un déploiement
 * pendant la séance ne les rend pas introuvables. Chacune se monte ouverte, dans un `DrawerErrorBoundary`.
 */
import { lazyWithReload } from '../../../../utils/lazyWithReload'

export const ExportLogsWindow = lazyWithReload(
  'journal-export',
  () => import('../../../unityDialogues/ExportMenuWindows').then((m) => m.ExportLogsWindow),
  null,
)
export const DownloadOptionsWindow = lazyWithReload(
  'options-telechargement',
  () => import('../../../unityDialogues/ExportMenuWindows').then((m) => m.DownloadOptionsWindow),
  null,
)
export const BatchValidationModal = lazyWithReload(
  'verification-lot',
  () => import('../../../unityDialogues/BatchValidationModal').then((m) => m.BatchValidationModal),
  null,
)
export const ExportPreviewModal = lazyWithReload(
  'apercu-export',
  () => import('../../../unityDialogues/ExportPreviewModal').then((m) => m.ExportPreviewModal),
  null,
)
export const SchemaValidationPanel = lazyWithReload(
  'verification-export',
  () => import('../../../graph/SchemaValidationPanel').then((m) => m.SchemaValidationPanel),
  null,
)
export const CollectionFormDialog = lazyWithReload(
  'collection',
  () => import('../../../unityDialogues/CollectionDialogs').then((m) => m.CollectionFormDialog),
  null,
)
export const CollectionDeleteDialog = lazyWithReload(
  'collection-suppression',
  () => import('../../../unityDialogues/CollectionDialogs').then((m) => m.CollectionDeleteDialog),
  null,
)

export async function preloadHomeWindows(): Promise<void> {
  await Promise.all(
    [
      ExportLogsWindow,
      DownloadOptionsWindow,
      BatchValidationModal,
      ExportPreviewModal,
      SchemaValidationPanel,
      CollectionFormDialog,
      CollectionDeleteDialog,
    ].map((part) => part.preload()),
  )
}
