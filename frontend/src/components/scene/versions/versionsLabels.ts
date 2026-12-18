/**
 * Libellés du tiroir Versions (story 20.17, board `Versions`), repris tels quels de la maquette.
 */
export const VERSIONS_DRAWER_ID = 'versions'

export const VERSIONS_LABELS = {
  kind: 'HISTORIQUE',
  title: 'Versions de la réplique',
  listLabel: 'Versions, de la plus ancienne à la plus récente',
  current: 'Version actuelle',
  currentMark: 'ACTUELLE',
  /** Texte de la réplique qui n'est pas (encore) une version du journal : retouche en cours, CTRL+Z. */
  currentUnrecorded: 'TEXTE DE LA RÉPLIQUE',
  older: (count: number) => `PLUS ANCIENNES · ${count}`,
  olderRow: 'Plus ancienne',
  olderMeta: 'RÉSUMÉE',
  count: (count: number) => `${count} ${count > 1 ? 'VERSIONS' : 'VERSION'}`,
  pill: (count: number) => `VERSIONS · ${count}`,
  discussions: (count: number) => `DISCUSSIONS · ${count}`,
  discussionsLabel: 'Discussions sur la réplique',
  discussionMeta: (messages: number) => `${messages} ${messages > 1 ? 'MESSAGES' : 'MESSAGE'} · OUVRIR LA DISCUSSION ›`,
  diffTitle: (time: string) => `DE ${time} À LA VERSION ACTUELLE`,
  diffCounts: (removed: number, added: number) => ({ removed: `−${removed}`, added: `+${added}` }),
  firstVersion: 'PREMIÈRE VERSION',
  legacyText: 'Le texte de cette régénération n’a pas été conservé : elle date d’avant le journal des versions.',
  restore: 'Restaurer cette version',
  inProgress: 'Version en cours',
  undoNote: 'CTRL+Z ANNULE AUSSI LA DERNIÈRE MODIFICATION',
  hintCurrent: 'Choisir une version plus ancienne pour la comparer à celle-ci.',
  hintRestore: 'Restaurer ne supprime rien : la version actuelle reste dans la liste.',
  hintLegacy: 'Une régénération d’avant le journal ne se restaure pas : son texte n’a pas été gardé.',
  readOnly: 'LECTURE SEULE',
  readOnlyHint: 'Les versions se lisent ; restaurer demande le droit d’écrire dans la scène.',
  loading: 'CHARGEMENT DES VERSIONS…',
  unavailable: 'VERSIONS INDISPONIBLES',
  retry: 'RÉESSAYER',
  unavailableHint: 'Le journal des versions n’a pas pu être lu : la scène reste ouverte et s’écrit normalement.',
  empty: 'Aucune version encore : la première génération ou la première retouche de la réplique en créera une.',
  paletteCommand: 'Versions de la réplique',
  contextMenu: 'Versions',
} as const
