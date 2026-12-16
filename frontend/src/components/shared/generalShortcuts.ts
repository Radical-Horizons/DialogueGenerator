/**
 * Raccourcis globaux listés par l'aide (`Ctrl+/`) et par Réglages › Raccourcis (`/reglages`, story 20.27).
 *
 * `getAllShortcuts()` ne connaît que les raccourcis des composants montés et ignore les
 * écouteurs posés à la main (`Ctrl+\` dans `Dashboard` et `SceneShell`) : cette liste garantit qu'ils
 * apparaissent partout. Chaque entrée doit correspondre à un écouteur réellement monté
 * — `Ctrl+E` y figurait alors que seul un composant jamais monté l'enregistrait.
 *
 * La palette CTRL+K (story 20.25, lot C) lit ici le raccourci de chacune de ses commandes.
 * ALT+1, ALT+2, ALT+3 et CTRL+MAJ+↵ (tiroir Lot, story 20.12) sont écoutées par l'enveloppe de
 * scène (`SceneShell`), CTRL+J par le graphe.
 * TAB et CTRL+CLIC sont écoutés par la vue Script (`ScriptView`), seulement quand aucun contrôle
 * n'a le focus pour TAB. 1–9, RETOUR ARRIÈRE, R, D et ENTRÉE le sont par la vue Jouer (`PlayView`,
 * story 20.24), hors d'un champ.
 *
 * Dans une scène (story 18.9), TAB, MAJ+TAB, ENTRÉE et ÉCHAP sont aussi les touches de la carte et
 * du bloc (`GraphCanvas`, `fieldChain`) ; l'aide dédoublonne par touche, d'où une seule entrée par
 * touche qui dit les deux vues. En Graphe, TAB et MAJ+TAB vont de carte en carte dans l'ordre du
 * flux (lot B, `cardTabOrder`).
 */
export interface ShortcutHelpEntry {
  key: string
  description: string
}

export const GENERAL_SHORTCUTS: readonly ShortcutHelpEntry[] = [
  { key: 'ctrl+enter', description: 'Scène, emplacement à écrire : générer la réplique avec l’IA' },
  {
    key: 'ctrl+shift+enter',
    description: 'Scène (écrivain, hors téléphone) : générer en lot — ouvrir ou fermer le tiroir Lot',
  },
  { key: 'ctrl+k', description: 'Ouvrir la palette de commandes' },
  { key: '/', description: 'Filtrer dans le panneau de gauche' },
  { key: 'ctrl+,', description: 'Ouvrir les réglages' },
  {
    key: 'ctrl+\\',
    description: 'Scène : mode focus (classeur et fiche repliés) ; sections Éditer et Graphe : mode écriture',
  },
  {
    key: 'escape',
    description: 'Fermer les modals/panels ; scène : sortir du champ vers la carte, puis désélectionner la carte',
  },
  { key: 'alt+n', description: 'Nouvelle scène' },
  { key: 'ctrl+j', description: 'Aller à une réplique' },
  { key: 'alt+1', description: 'Vue Script de la scène' },
  { key: 'alt+2', description: 'Vue Graphe de la scène' },
  { key: 'alt+3', description: 'Vue Jouer de la scène' },
  { key: '1', description: 'Scène, vue Jouer : choisir une réponse (touches 1 à 9)' },
  { key: 'backspace', description: 'Scène, vue Jouer : revenir d’un choix' },
  { key: 'r', description: 'Scène, vue Jouer : rejouer depuis le début' },
  { key: 'd', description: 'Scène, vue Jouer : replier ou déplier l’état de la partie' },
  { key: 'j', description: 'Scène, vue Jouer : aller à une réplique (la partie suit le plus court chemin)' },
  { key: 'g', description: 'Scène, vue Jouer : ouvrir la réplique en cours dans le graphe' },
  { key: 'p', description: 'Graphe ou Script : ouvrir la vue Jouer de la scène' },
  { key: 'l', description: 'Scène, vue Graphe : lentille Technique (bascule TEXTE / TECHNIQUE), hors d’un champ' },
  {
    key: 'tab',
    description:
      'Scène : champ ou bouton suivant de la carte ou du bloc ; Graphe : carte suivante dans l’ordre du flux (rang depuis l’ouverture, puis par position), amenée en vue, puis sortie du canvas ; Script : suite vide suivante',
  },
  {
    key: 'shift+tab',
    description:
      'Scène : champ précédent ; avant le locuteur, retour à la carte ; Graphe : carte précédente dans l’ordre du flux, puis sortie du canvas ; Script : suite vide précédente',
  },
  {
    key: 'enter',
    description:
      'Scène : sur une carte (ou ESPACE), la sélectionner et écrire sa réplique, curseur en fin ; vue Jouer : continuer',
  },
  { key: 'ctrl+clic', description: 'Ouvrir la réplique dans le graphe (vue Script), dans le script (vue Jouer)' },
]

/**
 * Raccourcis globaux complétés par ceux des composants montés, dédupliqués par touche
 * (la liste globale l'emporte).
 */
export function collectHelpShortcuts(dynamicShortcuts: readonly ShortcutHelpEntry[]): ShortcutHelpEntry[] {
  const unique = new Map<string, ShortcutHelpEntry>()
  for (const shortcut of [...GENERAL_SHORTCUTS, ...dynamicShortcuts]) {
    if (!unique.has(shortcut.key)) unique.set(shortcut.key, shortcut)
  }
  return Array.from(unique.values())
}
