/**
 * Table unique des raccourcis (story 20.14) : l'aide « ? » de la scène,
 * Réglages › Raccourcis et la palette CTRL+K la lisent toutes. Une entrée = une action dans un
 * contexte, avec une ou plusieurs touches (`keys`, notation de `useKeyboardShortcuts`).
 *
 * Chaque entrée correspond à un écouteur réellement monté (`Ctrl+E` y figurait alors que seul un
 * composant jamais monté l'enregistrait). ALT+1/2/3, L, CTRL+MAJ+↵ et « ? » : `SceneShell` ; CTRL+\ et
 * l'ÉCHAP du mode focus : `useSceneFocus` ;
 * TAB du Script : `useScriptJumps`, son CTRL+CLIC : `ScriptBlock` ; 1–9, RETOUR ARRIÈRE, R, D, J, G, ENTRÉE : `PlayView`
 * (hors d'un champ) ; J, K, G, R, TAB, ÉCHAP de la revue : `SceneLotReview` ; P, SUPPR, W / A / S / D :
 * le graphe ; CTRL+MAJ+F, CTRL+ALT+F, CTRL+G, CTRL+0 et les flèches : `useGraphToolbar` ; molette, double-clic,
 * ESPACE + glisser, MAJ + clic ou glisser : React Flow (`GraphCanvas`) ; clic droit : `NodeContextMenu`,
 * `PaneContextMenu` ; CTRL + glisser : `useReactFlowHandlers` ; CTRL+J : le graphe et, en Script, `ScenePalette` ; CTRL+K, TAB, CTRL+→, ÉCHAP de la réécriture : `useRewriteKeys`.
 *
 * Une touche seule ne part jamais d'un champ de saisie (`utils/keyboardTargets.ts`) : l'inventaire
 * `singleKeyShortcuts.textarea.test.tsx` échoue si une touche seule est ajoutée ici sans son cas.
 */
import { GRAPH_SHORTCUT_KEYS } from './graphShortcutKeys'
import { comparableText } from './textFolding'

export type ShortcutContext =
  | 'Partout'
  | 'Scène'
  | 'Script'
  | 'Graphe'
  | 'Jouer'
  | 'Revue en série'
  | 'Réécriture'
  | 'Discussion'

/** Contextes dans l'ordre de l'aide. */
export const SHORTCUT_CONTEXTS: readonly ShortcutContext[] = [
  'Partout',
  'Scène',
  'Script',
  'Graphe',
  'Jouer',
  'Revue en série',
  'Réécriture',
  'Discussion',
]

/** Groupe de l'aide pour les raccourcis d'un écran monté absents de la table. */
export const SCREEN_SHORTCUTS_CONTEXT = 'Cet écran'

export interface ShortcutHelpEntry {
  keys: readonly string[]
  description: string
  context: ShortcutContext | typeof SCREEN_SHORTCUTS_CONTEXT
  /** Geste ou écran fermé à l'invité : son aide « ? » ne le dit pas. */
  account?: true
  /** Geste `account` qui n'écrit rien : gardé pour un compte dans une scène en lecture seule. */
  readers?: true
}

/** Gestes réservés aux comptes d'un bout à l'autre. */
const ACCOUNT_CONTEXTS: ReadonlySet<string> = new Set<ShortcutContext>(['Revue en série', 'Réécriture', 'Discussion'])

export const GENERAL_SHORTCUTS: readonly ShortcutHelpEntry[] = [
  // Partout
  { context: 'Partout', keys: ['ctrl+k'], description: 'Ouvrir la palette de commandes' },
  { context: 'Partout', keys: ['?'], description: 'Afficher les raccourcis, hors d’un champ' },
  { context: 'Partout', keys: ['ctrl+,'], description: 'Ouvrir les réglages', account: true },
  { context: 'Partout', keys: ['alt+n'], description: 'Nouvelle scène', account: true },
  { context: 'Partout', keys: ['escape'], description: 'Fermer la fenêtre, le panneau, le popover ou le menu ouvert' },
  // Scène
  { context: 'Scène', keys: ['alt+1'], description: 'Vue Script de la scène' },
  { context: 'Scène', keys: ['alt+2'], description: 'Vue Graphe de la scène' },
  { context: 'Scène', keys: ['alt+3'], description: 'Vue Jouer de la scène' },
  {
    context: 'Scène',
    keys: ['ctrl+\\'],
    description: 'Mode focus (classeur, fiche et fil masqués, en-tête atténué)',
  },
  { context: 'Scène', keys: ['ctrl+enter'], description: 'Emplacement à écrire : générer la réplique avec l’IA', account: true },
  {
    context: 'Scène',
    keys: ['ctrl+shift+enter'],
    description: 'Générer en lot (écrivain, hors téléphone) : ouvrir ou fermer le tiroir Lot',
    account: true,
  },
  { context: 'Scène', keys: ['ctrl+z'], description: 'Annuler, même dans un champ de la scène', account: true },
  { context: 'Scène', keys: ['ctrl+y', 'ctrl+shift+z'], description: 'Rétablir', account: true },
  {
    context: 'Scène',
    keys: ['tab', 'shift+tab'],
    description: 'Dans une carte ou un bloc : champ ou bouton suivant ; avant le locuteur, retour à la carte',
    account: true,
  },
  {
    context: 'Scène',
    keys: ['escape'],
    description:
      'Sortir du champ vers la carte, puis désélectionner la carte ; en mode focus, quand rien d’autre ne la prend, sortir du mode',
  },
  { context: 'Scène', keys: ['p'], description: 'Ouvrir la vue Jouer depuis le Graphe ou le Script' },
  { context: 'Scène', keys: ['ctrl+j'], description: 'Aller à une réplique, depuis le Graphe ou le Script' },
  {
    context: 'Scène',
    keys: ['arrowleft', 'arrowright'],
    description: 'Réplique générée : option précédente ou suivante',
    account: true,
  },
  // Script
  { context: 'Script', keys: ['tab'], description: 'Suite vide suivante (ou réplique du lot à valider)' },
  { context: 'Script', keys: ['shift+tab'], description: 'Suite vide précédente' },
  { context: 'Script', keys: ['ctrl+clic'], description: 'Ouvrir la réplique dans le graphe' },
  // Graphe
  {
    context: 'Graphe',
    keys: ['enter', 'space'],
    description: 'Sur une carte : la sélectionner et écrire sa réplique, curseur en fin',
    account: true,
  },
  {
    context: 'Graphe',
    keys: ['tab', 'shift+tab'],
    description:
      'Carte suivante ou précédente, depuis l’ouverture ; après la dernière, sortir du graphe',
  },
  { context: 'Graphe', keys: ['clic'], description: 'Dans le texte d’une carte : écrire', account: true },
  { context: 'Graphe', keys: ['glisser'], description: 'Par l’en-tête d’une carte : la déplacer avec toutes ses suites', account: true },
  { context: 'Graphe', keys: ['ctrl+glisser'], description: 'Par l’en-tête d’une carte : la déplacer seule', account: true },
  { context: 'Graphe', keys: ['shift+clic'], description: 'Sélection multiple : ajouter ou retirer une carte', account: true, readers: true },
  { context: 'Graphe', keys: ['shift+glisser'], description: 'Sélection multiple : encadrer les cartes, depuis le fond', account: true, readers: true },
  { context: 'Graphe', keys: ['clic droit'], description: 'Ouvrir le menu de la carte ou du fond', account: true, readers: true },
  { context: 'Graphe', keys: ['double-clic'], description: 'Sur une carte : la centrer ; sur le fond : zoomer' },
  { context: 'Graphe', keys: ['molette'], description: 'Zoomer ou dézoomer' },
  { context: 'Graphe', keys: ['space+glisser'], description: 'Déplacer la vue (sur le fond, glisser suffit)' },
  { context: 'Graphe', keys: ['l'], description: 'Lentille Technique (bascule TEXTE / TECHNIQUE)' },
  { context: 'Graphe', keys: ['delete'], description: 'Supprimer la réplique sélectionnée, délier le fil sélectionné', account: true },
  {
    context: 'Graphe',
    keys: ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'],
    description: 'Déplacer la vue',
  },
  { context: 'Graphe', keys: [GRAPH_SHORTCUT_KEYS.fitView], description: 'Tout afficher' },
  { context: 'Graphe', keys: [GRAPH_SHORTCUT_KEYS.search], description: 'Rechercher dans le graphe' },
  { context: 'Graphe', keys: [GRAPH_SHORTCUT_KEYS.filters], description: 'Filtres du graphe (répliques, fins, locuteurs)' },
  { context: 'Graphe', keys: [GRAPH_SHORTCUT_KEYS.aiGeneration], description: 'Générer une réplique à la suite de la carte sélectionnée', account: true },
  // Jouer
  { context: 'Jouer', keys: ['1'], description: 'Choisir une réponse (touches 1 à 9)' },
  { context: 'Jouer', keys: ['enter'], description: 'Continuer' },
  { context: 'Jouer', keys: ['backspace'], description: 'Revenir à la réponse précédente' },
  { context: 'Jouer', keys: ['r'], description: 'Rejouer depuis le début' },
  { context: 'Jouer', keys: ['d'], description: 'Replier ou déplier l’état de la partie' },
  { context: 'Jouer', keys: ['j'], description: 'Aller à une réplique (la partie suit le plus court chemin)' },
  { context: 'Jouer', keys: ['g'], description: 'Ouvrir la réplique en cours dans le graphe' },
  { context: 'Jouer', keys: ['ctrl+clic'], description: 'Ouvrir la réplique dans le script' },
  // Revue en série
  { context: 'Revue en série', keys: ['j', 'k'], description: 'Réplique suivante / précédente' },
  { context: 'Revue en série', keys: ['g'], description: 'Garder la réplique' },
  { context: 'Revue en série', keys: ['r'], description: 'Rejeter la réplique' },
  { context: 'Revue en série', keys: ['tab'], description: 'Réplique suivante à valider' },
  { context: 'Revue en série', keys: ['escape'], description: 'Revenir au script' },
  // Réécriture
  { context: 'Réécriture', keys: ['ctrl+k'], description: 'Réécrire la sélection (dans un champ)' },
  { context: 'Réécriture', keys: ['tab'], description: 'Accepter toute la proposition' },
  { context: 'Réécriture', keys: ['ctrl+arrowright'], description: 'Accepter le changement suivant' },
  { context: 'Réécriture', keys: ['escape'], description: 'Refuser la proposition' },
  { context: 'Réécriture', keys: ['ctrl+z'], description: 'Juste après : défaire l’acceptation ou le refus' },
  // Discussion avec l'IA (story 20.21)
  { context: 'Discussion', keys: ['ctrl+enter'], description: 'Envoyer la question (Discussion)' },
  { context: 'Discussion', keys: ['escape'], description: 'Fermer le tiroir' },
]

/** Toutes les touches de la table. */
export const SHORTCUT_KEYS: ReadonlySet<string> = new Set(GENERAL_SHORTCUTS.flatMap((entry) => entry.keys))

export function isTableShortcut(key: string): boolean {
  return SHORTCUT_KEYS.has(key)
}

/**
 * Table complétée par les raccourcis des composants montés qu'elle ne connaît pas (groupe
 * « Cet écran »). Dédoublonnée par touche et contexte : la table l'emporte.
 */
export function collectHelpShortcuts(
  dynamicShortcuts: readonly { key: string; description: string }[],
): ShortcutHelpEntry[] {
  const seen = new Set<string>()
  const result: ShortcutHelpEntry[] = []
  for (const entry of GENERAL_SHORTCUTS) {
    const keys = entry.keys.filter((key) => !seen.has(`${entry.context}|${key}`))
    if (keys.length === 0) continue
    for (const key of keys) seen.add(`${entry.context}|${key}`)
    result.push(keys.length === entry.keys.length ? entry : { ...entry, keys })
  }
  for (const shortcut of dynamicShortcuts) {
    if (SHORTCUT_KEYS.has(shortcut.key) || seen.has(`${SCREEN_SHORTCUTS_CONTEXT}|${shortcut.key}`)) continue
    seen.add(`${SCREEN_SHORTCUTS_CONTEXT}|${shortcut.key}`)
    result.push({ context: SCREEN_SHORTCUTS_CONTEXT, keys: [shortcut.key], description: shortcut.description })
  }
  return result
}

/** Ce que l'aide montre à un invité. */
export function openToGuests(entry: ShortcutHelpEntry): boolean {
  return !entry.account && !ACCOUNT_CONTEXTS.has(entry.context)
}

/** Ce que l'aide montre à un compte dans une scène en lecture seule : ni écriture, ni génération. */
export function openToReaders(entry: ShortcutHelpEntry): boolean {
  return openToGuests(entry) || entry.readers === true || entry.context === 'Partout' || entry.context === 'Discussion'
}

/** Groupes de l'aide, dans l'ordre des contextes, filtrés par la recherche (touche, action ou contexte). */
export function groupHelpShortcuts(
  entries: readonly ShortcutHelpEntry[],
  query: string,
  formatKey: (key: string) => string,
): { context: string; entries: ShortcutHelpEntry[] }[] {
  const needle = comparableText(query)
  const matches = (entry: ShortcutHelpEntry) =>
    needle === '' ||
    comparableText(
      [entry.context, entry.description, ...entry.keys, ...entry.keys.map(formatKey)].join(' '),
    ).includes(needle)
  const order = [...SHORTCUT_CONTEXTS, SCREEN_SHORTCUTS_CONTEXT] as string[]
  return order
    .map((context) => ({ context, entries: entries.filter((e) => e.context === context && matches(e)) }))
    .filter((group) => group.entries.length > 0)
}

// Noms de touches que l'app écrit ailleurs (ÉCHAP, MAJ+TAB, ENTRÉE) ; CTRL reste CTRL, jamais ⌘.
const FRENCH_KEY_NAMES: Record<string, string> = {
  ctrl: 'CTRL',
  control: 'CTRL',
  alt: 'ALT',
  shift: 'MAJ',
  meta: 'CTRL',
  cmd: 'CTRL',
  escape: 'ÉCHAP',
  enter: 'ENTRÉE',
  space: 'ESPACE',
  tab: 'TAB',
  backspace: 'RETOUR ARRIÈRE',
  delete: 'SUPPR',
  arrowright: '→',
  arrowleft: '←',
  arrowup: '↑',
  arrowdown: '↓',
  clic: 'CLIC',
}

/** Libellé affiché d'une touche : `ctrl+shift+enter` → `CTRL+MAJ+ENTRÉE`, `1` → `1–9`. */
export function formatShortcutLabel(key: string): string {
  if (key === '1') return '1–9'
  const parts = key === '+' ? ['+'] : key.split('+')
  return parts.map((part) => FRENCH_KEY_NAMES[part] ?? part.toLocaleUpperCase('fr-FR')).join('+')
}
