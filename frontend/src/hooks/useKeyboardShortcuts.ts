/**
 * Hook centralisé pour gérer les raccourcis clavier de l'application.
 * Évite les conflits de raccourcis en utilisant un registre centralisé.
 */
import { useEffect, useRef } from 'react'
import { isApplePlatform } from '../utils/platformShortcut'

export interface KeyboardShortcut {
  /** Combinaison de touches (ex: "ctrl+k", "alt+s", "/") */
  key: string
  /** Callback à exécuter quand le raccourci est pressé */
  handler: (event: KeyboardEvent) => void
  /** Description du raccourci pour l'aide */
  description: string
  /** Priorité (plus élevé = exécuté en premier) */
  priority?: number
  /** Si true, le handler peut empêcher la propagation */
  preventDefault?: boolean
  /** Si true, le handler peut empêcher la propagation à d'autres listeners */
  stopPropagation?: boolean
  /** Condition pour activer le raccourci (ex: si un modal est ouvert). Peut être une fonction pour évaluation dynamique */
  enabled?: boolean | (() => boolean)
  /** ID interne (généré automatiquement) */
  id?: string
}

type ShortcutRegistry = Map<string, KeyboardShortcut[]>

// Registre global des raccourcis (partagé entre toutes les instances)
const globalRegistry: ShortcutRegistry = new Map()

/**
 * Parse une combinaison de touches en format normalisé.
 * Exemples: "ctrl+k" -> { ctrl: true, key: "k" }
 */
function parseShortcut(shortcut: string): { ctrl?: boolean; alt?: boolean; shift?: boolean; meta?: boolean; key: string } {
  const parts = shortcut.toLowerCase().split(/[+_-]/).map(s => s.trim())
  const result: { ctrl?: boolean; alt?: boolean; shift?: boolean; meta?: boolean; key: string } = { key: '' }
  
  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') result.ctrl = true
    else if (part === 'alt') result.alt = true
    else if (part === 'shift') result.shift = true
    else if (part === 'meta' || part === 'cmd') result.meta = true
    else result.key = part
  }
  
  return result
}

/**
 * Vérifie si un événement correspond à un raccourci parsé.
 */
function matchesShortcut(event: KeyboardEvent, parsed: ReturnType<typeof parseShortcut>): boolean {
  // Défensif: certains événements peuvent ne pas fournir event.key
  if (!event.key && !event.code) return false
  // Défensif: raccourci mal parsé (clé manquante)
  if (!parsed.key) return false

  // Sur Apple, le modificateur d'usage est Cmd : un raccourci declare `ctrl+k`
  // doit y repondre a Cmd+K, sinon le libelle « ⌘K » du chrome annonce un
  // raccourci qui n'existe pas. Voir `utils/platformShortcut.ts`.
  const metaActsAsCtrl = isApplePlatform() && !parsed.meta
  const ctrlHeld = event.ctrlKey || (metaActsAsCtrl && event.metaKey)
  const metaHeld = event.metaKey && !metaActsAsCtrl

  // Modificateurs exacts : sinon `ctrl+shift+z` déclenche `ctrl+z`, et `ctrl+s` le `s`
  // de navigation. Maj fait exception sur chiffres et symboles : sur AZERTY elle sert à
  // produire la touche elle-même (`1`, `/`), elle n'est pas un modificateur voulu.
  const shiftIsSignificant = /^[a-z]$/.test(parsed.key) || parsed.key.length > 1
  if (!!parsed.ctrl !== ctrlHeld) return false
  if (!!parsed.alt !== event.altKey) return false
  if (!!parsed.meta !== metaHeld) return false
  if (parsed.shift ? !event.shiftKey : shiftIsSignificant && event.shiftKey) return false

  // ALT+chiffre (vues d'une scène) : sous Windows, ALT ne change pas la touche produite,
  // et sur AZERTY la rangée du haut donne « & é " » sans Maj. La position physique fait foi.
  if (parsed.alt && /^[0-9]$/.test(parsed.key)) {
    return event.code === `Digit${parsed.key}` || event.code === `Numpad${parsed.key}`
  }

  // ALT+lettre (ALT+N, nouvelle scène) : la touche physique suffit, même quand ALT change le
  // caractère produit (Option sous macOS) ; sinon, la lettre lue comme pour les autres.
  if (parsed.alt && /^[a-z]$/.test(parsed.key) && event.code === `Key${parsed.key.toUpperCase()}`) {
    return true
  }

  // Gérer les touches spéciales
  const eventKey = (event.key ?? '').toLowerCase()
  if (!eventKey) return false
  if (parsed.key === 'enter' && eventKey !== 'enter') return false
  if (parsed.key === 'escape' && eventKey !== 'escape') return false
  if (parsed.key === 'space' && eventKey !== ' ') return false
  if (parsed.key === 'tab' && eventKey !== 'tab') return false
  if (parsed.key === 'delete' && eventKey !== 'delete') return false
  if (parsed.key === 'backspace' && eventKey !== 'backspace') return false
  
  // Pour les touches normales, comparer directement
  if (parsed.key.length === 1 && eventKey === parsed.key) return true
  if (parsed.key.length > 1 && eventKey === parsed.key) return true
  
  // Gérer le cas spécial "/" qui peut être pressé directement
  if (parsed.key === '/' && eventKey === '/' && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) return true
  
  return false
}

/** Annuler / rétablir du store, servis dans les champs qui portent `data-store-undo` (story 18.4). */
const STORE_UNDO_KEYS = ['ctrl+z', 'ctrl+y', 'ctrl+shift+z']
const STORE_UNDO_SHORTCUTS = STORE_UNDO_KEYS.map(parseShortcut)

/** Attribut des champs dont le texte vit dans le store du graphe : leur CTRL+Z annule le store. */
export const STORE_UNDO_ATTRIBUTE = 'data-store-undo'

export function isStoreUndoShortcut(event: KeyboardEvent | React.KeyboardEvent): boolean {
  const native = 'nativeEvent' in event ? event.nativeEvent : event
  return STORE_UNDO_SHORTCUTS.some((parsed) => matchesShortcut(native, parsed))
}

/** La cible d'un événement peut être `window` ou `document` : `closest` n'existe que sur un `Element`. */
export function isStoreUndoField(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(`[${STORE_UNDO_ATTRIBUTE}]`) !== null
}

/**
 * Écouteur unique du registre global. Un écouteur par instance du hook déclencherait
 * chaque raccourci autant de fois qu'il y a d'instances montées.
 */
function handleKeyDown(event: KeyboardEvent): void {
  // Ignorer si l'utilisateur tape dans un input, textarea, ou contenteditable
  const target = event.target as HTMLElement
  const isInputElement =
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable

  // Certains raccourcis doivent fonctionner même dans les inputs (ex: Ctrl+S, Ctrl+E)
  // Note: "/" n'est PAS autorisé dans les inputs car c'est un caractère normal de saisie
  const allowedInInputs = ['ctrl+s', 'ctrl+e', 'ctrl+k', 'ctrl+shift+enter', 'ctrl+shift+f', 'ctrl+alt+f', 'escape', 'ctrl+/']

  const isAllowedInInput = allowedInInputs.some(allowed => {
    const parsed = parseShortcut(allowed)
    return matchesShortcut(event, parsed)
  })

  // Dans un champ du graphe, l'undo natif ne toucherait que le DOM et divergerait du store :
  // il est bloqué même quand la pile est vide, et le registre applique l'undo du store.
  // Seulement si un undo du store est enregistré pour cette touche (même désactivé, pile vide) :
  // un écran sans barre du graphe (« Édition de nœud ») garde l'undo natif.
  const isStoreUndoInField =
    isInputElement &&
    !event.isComposing &&
    isStoreUndoField(target) &&
    STORE_UNDO_KEYS.some(
      (key) => matchesShortcut(event, parseShortcut(key)) && (globalRegistry.get(key)?.length ?? 0) > 0,
    )
  if (isStoreUndoInField) event.preventDefault()

  if (isInputElement && !isAllowedInInput && !isStoreUndoInField) {
    return // Ne pas intercepter les raccourcis dans les champs de saisie
  }

  // Parcourir tous les raccourcis enregistrés
  for (const [key, registeredShortcuts] of globalRegistry.entries()) {
    const parsed = parseShortcut(key)

    if (matchesShortcut(event, parsed)) {
      // Trouver le premier raccourci activé et prioritaire
      for (const shortcut of registeredShortcuts) {
        // Évaluer enabled dynamiquement si c'est une fonction, sinon utiliser la valeur statique
        const isEnabled = typeof shortcut.enabled === 'function'
          ? shortcut.enabled()
          : shortcut.enabled !== false

        if (isEnabled) {
          if (shortcut.preventDefault !== false) {
            event.preventDefault()
          }
          if (shortcut.stopPropagation) {
            event.stopPropagation()
          }

          try {
            shortcut.handler(event)
          } catch (error) {
            console.error('Erreur dans le handler de raccourci clavier:', error)
          }

          return // Arrêter après le premier handler exécuté
        }
      }
    }
  }
}

let mountedInstances = 0

/**
 * Hook pour enregistrer des raccourcis clavier.
 *
 * Le registre ne garde qu'un relais par raccourci : `handler` et `enabled` sont lus sur
 * le dernier rendu, jamais figés au montage.
 *
 * @param shortcuts Liste des raccourcis à enregistrer
 * @param deps Dépendances pour recréer les handlers (comme useCallback)
 * 
 * @example
 * ```tsx
 * useKeyboardShortcuts([
 *   {
 *     key: 'ctrl+k',
 *     handler: () => openCommandPalette(),
 *     description: 'Ouvrir la palette de commandes',
 *   },
 * ], [openCommandPalette])
 * ```
 */
export function useKeyboardShortcuts(
  shortcuts: KeyboardShortcut[],
  deps: React.DependencyList = []
): void {
  const shortcutsRef = useRef(shortcuts)
  const depsRef = useRef(deps)
  
  // Mettre à jour la ref quand les shortcuts ou deps changent
  useEffect(() => {
    shortcutsRef.current = shortcuts
    depsRef.current = deps
  }, [shortcuts, deps])
  
  useEffect(() => {
    // Enregistrer les raccourcis avec un identifiant unique
    const registeredIds: Array<{ key: string; id: string }> = []
    
    // Utiliser les shortcuts depuis la ref pour avoir les dernières valeurs (mises à jour via le useEffect précédent)
    const currentShortcuts = shortcutsRef.current
    
    currentShortcuts.forEach((shortcut, index) => {
      const id = `${shortcut.key}:${shortcut.description}:${Math.random().toString(36).substring(7)}`
      registeredIds.push({ key: shortcut.key, id })

      if (!globalRegistry.has(shortcut.key)) {
        globalRegistry.set(shortcut.key, [])
      }
      const latest = () => shortcutsRef.current[index] ?? shortcut
      const registered = globalRegistry.get(shortcut.key)!
      registered.push({
        ...shortcut,
        id,
        handler: (event) => latest().handler(event),
        enabled: () => {
          const { enabled } = latest()
          return typeof enabled === 'function' ? enabled() : enabled !== false
        },
      })
      // Trier par priorité (décroissante)
      registered.sort((a, b) => (b.priority || 0) - (a.priority || 0))
    })

    if (mountedInstances === 0) {
      window.addEventListener('keydown', handleKeyDown)
    }
    mountedInstances += 1

    // Nettoyer lors du démontage
    return () => {
      mountedInstances -= 1
      if (mountedInstances === 0) {
        window.removeEventListener('keydown', handleKeyDown)
      }

      // Retirer les raccourcis de cette instance par leur ID
      registeredIds.forEach(({ key, id }) => {
        const registered = globalRegistry.get(key)
        if (registered) {
          const index = registered.findIndex(s => s.id === id)
          if (index !== -1) {
            registered.splice(index, 1)
          }
          if (registered.length === 0) {
            globalRegistry.delete(key)
          }
        }
      })
    }
  }, []) // Exécuter seulement au montage/démontage
}

/**
 * Hook utilitaire pour créer un raccourci simple.
 */
export function useKeyboardShortcut(
  key: string,
  handler: (event: KeyboardEvent) => void,
  description: string,
  deps: React.DependencyList = []
): void {
  useKeyboardShortcuts([{ key, handler, description }], deps)
}

/**
 * Formate une combinaison de touches pour affichage.
 */
export function formatShortcut(key: string): string {
  const parts = key.split(/[+_-]/).map(s => s.trim())
  const formatted: string[] = []
  
  for (const part of parts) {
    if (part === 'ctrl' || part === 'control') formatted.push('Ctrl')
    else if (part === 'alt') formatted.push('Alt')
    else if (part === 'shift') formatted.push('Shift')
    else if (part === 'meta' || part === 'cmd') formatted.push('Cmd')
    else if (part === 'enter') formatted.push('Enter')
    else if (part === 'escape') formatted.push('Esc')
    else if (part === 'space') formatted.push('Space')
    else if (part === 'tab') formatted.push('Tab')
    else formatted.push(part.toUpperCase())
  }
  
  return formatted.join(' + ')
}

/**
 * Récupère tous les raccourcis enregistrés (pour l'aide).
 */
export function getAllShortcuts(): Array<{ key: string; description: string }> {
  const result: Array<{ key: string; description: string }> = []
  const seen = new Set<string>()
  
  for (const [key, shortcuts] of globalRegistry.entries()) {
    for (const shortcut of shortcuts) {
      const id = `${key}:${shortcut.description}`
      if (!seen.has(id)) {
        seen.add(id)
        result.push({ key, description: shortcut.description })
      }
    }
  }
  
  return result.sort((a, b) => a.key.localeCompare(b.key))
}

