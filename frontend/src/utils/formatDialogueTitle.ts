import type { UnityDialogueMetadata } from '../types/api'

/**
 * Formate un nom de fichier de dialogue Unity en titre lisible
 * (`my_dialogue.json` → `My dialogue`).
 */
export function formatDialogueTitle(filename: string): string {
  const formatted = filename.replace(/\.json$/, '').replace(/_/g, ' ')
  return formatted.charAt(0).toUpperCase() + formatted.slice(1)
}

/**
 * Identifiant d'un dialogue tel que l'API le connaît : le nom du fichier sans
 * `.json`, casse et accents intacts. C'est ce qui part vers le serveur
 * (collections, export, validation) — le disque de prod est sensible à la casse.
 */
export function dialogueDocumentId(filename: string): string {
  return filename.replace(/\.json$/i, '')
}

/**
 * Clé de **comparaison** entre stem, filename et metadata API (casse et forme
 * Unicode neutralisées). Ne jamais l'envoyer à l'API : `dialogueDocumentId`.
 */
export function normalizeDialogueFilenameKey(filename: string): string {
  return dialogueDocumentId(filename).normalize('NFC').toLowerCase()
}

/** Titre utilisateur cohérent entre liste, combobox et panneau détails. */
export function getDialogueDisplayTitle(
  dialogue: Pick<UnityDialogueMetadata, 'filename' | 'title'>
): string {
  return dialogue.title?.trim() || formatDialogueTitle(dialogue.filename)
}
