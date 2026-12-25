/**
 * Tiroir modal ouvert (Contexte, Lot, Discussion, Demander, Versions ; le classeur sous 1024 px) : un
 * seul état, donc un seul tiroir. En ouvrir un remplace l'autre dans un seul `set` : celui qui part rend la page active
 * et celui qui arrive la rend `inert` dans le même rendu. En deux temps, le premier retirerait
 * l'`inert` posé par le second (`useModalDrawer`).
 *
 * Le droit d'ouvrir va par sorte de tiroir et vient de l'écran qui l'affiche (`useDrawerHost`).
 *
 * Aucun contenu ici : le store de chaque fonction garde le sien et s'abonne à celui-ci pour se
 * préparer à l'ouverture (Lot) ou se vider à la fermeture (Discussion, Demander).
 */
import { create } from 'zustand'

export type DrawerTarget =
  | { kind: 'context' }
  | { kind: 'lot' }
  | { kind: 'discussion'; nodeId: string }
  | { kind: 'ask' }
  /** Les versions d'une réplique, ou de la scène entière (`null`). */
  | { kind: 'versions'; nodeId: string | null }
  /** Classeur des scènes, à gauche : un tiroir sous 1024 px seulement (`useSceneBinderLayout`). */
  | { kind: 'binder' }

export type DrawerKind = DrawerTarget['kind']

interface DrawerState {
  open: DrawerTarget | null
  allowed: Readonly<Record<DrawerKind, boolean>>
  /** Faux, et rien ne change, si cette sorte de tiroir n'est pas permise. */
  openDrawer: (target: DrawerTarget) => boolean
  /** Ferme cette sorte de tiroir si c'est elle qui est ouverte ; sans argument, celui qui est ouvert. */
  closeDrawer: (kind?: DrawerKind) => void
  /** Bouton ou raccourci d'un tiroir : le referme s'il est déjà ouvert sur cette cible. */
  toggleDrawer: (target: DrawerTarget) => void
  /** Retirer le droit ferme le tiroir : il ne revient pas seul quand le droit revient. */
  setAllowed: (kind: DrawerKind, allowed: boolean) => void
}

const targetNodeId = (target: DrawerTarget): string | null => ('nodeId' in target ? target.nodeId : null)

export const useDrawerStore = create<DrawerState>((set, get) => ({
  open: null,
  allowed: { context: false, lot: false, discussion: false, ask: false, versions: false, binder: false },

  openDrawer: (target) => {
    if (!get().allowed[target.kind]) return false
    set({ open: target })
    return true
  },

  closeDrawer: (kind) => {
    const { open } = get()
    if (open && (kind === undefined || open.kind === kind)) set({ open: null })
  },

  toggleDrawer: (target) => {
    const { open } = get()
    if (open?.kind === target.kind && targetNodeId(open) === targetNodeId(target)) set({ open: null })
    else get().openDrawer(target)
  },

  setAllowed: (kind, allowed) =>
    set(({ allowed: rights, open }) => ({
      allowed: { ...rights, [kind]: allowed },
      open: !allowed && open?.kind === kind ? null : open,
    })),
}))

/** Réplique du tiroir ouvert, si c'est cette sorte de tiroir ; `null` aussi pour la scène entière. */
export function drawerNodeId(state: Pick<DrawerState, 'open'>, kind: 'discussion' | 'versions'): string | null {
  return state.open?.kind === kind ? targetNodeId(state.open) : null
}
