/**
 * Types et état initial du store graphe de dialogues.
 * Centralisé ici pour éviter les imports circulaires entre slices.
 */
import type { StoreApi } from 'zustand'
import type { DiagnosticLinkField } from '../../utils/sceneDiagnostics'
import type { Node, Edge } from 'reactflow'
import type { SaveOutcome, ValidationErrorDetail } from '../../types/graph'
import type { DialogueFlagBinding } from '../../types/dialogueFlags'
import type { DocumentFieldError } from '../../utils/documentValidationFieldErrors'
import type { SceneSheet } from '../../utils/sceneSheet'
import type { MergeReport, RemoteChanges } from '../../utils/sceneMerge'
import type { JournalEntry } from '../../utils/graphJournal'
import type { GddContextNote } from '../../utils/gddContextNote'
import type { TestOutcomeHandle } from '../../utils/graphEdgeBuilders'
import type { GraphLayoutSpacingMode, TextCardLayoutDirection } from '../../utils/textCardLayout'
import type { SceneVersionContent } from '../../types/sceneVersions'

/** Réplique rejetée : son texte la distingue d'une autre générée depuis sous le même identifiant. */
export interface RejectedReply {
  id: string
  line: unknown
}

/** Story 20.28 : journal local différent du serveur, proposé à la reprise. */
export interface JournalRecovery {
  documentId: string
  entry: JournalEntry
  /** Un autre enregistrement que les nôtres est passé depuis la révision d'où partait la saisie perdue. */
  conflict: boolean
  /** La scène est revenue d'une sauvegarde depuis : la saisie perdue la remplace, sans fusion. */
  recovered: RecoveredOver | null
  /** État d'où partait la saisie perdue ; `null` si l'entrée, d'avant la fusion, ne le dit pas. */
  base: StoredScene | null
}

/** Scène telle que le serveur la range ; aussi ce qu'un enregistrement lui a envoyé. */
export interface StoredScene {
  /** Document sans la fiche. */
  document: Record<string, unknown>
  scene: SceneSheet | null
  /** Forme de `toPersistedLayout`. */
  layout: Record<string, unknown>
}

/** Document parti au serveur, sous le nom que lui donne `saveId`. */
export type SentSave = Omit<StoredScene, 'layout'> & { saveId: string }

export type SheetChange = (sheet: SceneSheet) => SceneSheet

/** Réponses d'une option masquée, avant et après l'étape qui les a changées. */
export interface HiddenChoicesChange {
  /** Réplique, par `dialogue|nœud`. */
  reply: string
  /** Rang (à partir de 0) de l'option. */
  option: number
  before: Record<string, unknown>[]
  after: Record<string, unknown>[]
}

/**
 * Options des répliques générées, qui vivent hors du graphe. Changer d'option n'est pas une étape :
 * chacune dit donc laquelle était affichée.
 */
export interface StepReplyOptions {
  /** Texte reçu de l'option affichée (`null` : texte d'avant les options), par `dialogue|nœud`. */
  shown: ReadonlyMap<string, object | null>
  /** Options masquées changées avec l'étape (renommage d'une mécanique). */
  rewritten: readonly HiddenChoicesChange[]
}

/** Story 2.14 FR35: snapshot du graphe pour undo/redo (incl. SoT document + layout). */
export interface GraphSnapshot {
  nodes: Node[]
  edges: Edge[]
  /** Longueur de `remoteChanges` à la prise : les fusions d'après se rejouent quand on y revient. */
  remoteSeen: number
  /** Longueur de `sheetArrivals` à la prise : ce que la fiche a reçu depuis se rejoue aussi. */
  arrivalsSeen: number
  /** Copie profonde au moment du snapshot ; null si pas de document SoT. */
  document: Record<string, unknown> | null
  /** Copie profonde au moment du snapshot ; null si pas de layout SoT. */
  layout: Record<string, unknown> | null
  /**
   * Déclarations de flags d'avant l'étape, posées seulement quand l'étape les a changées
   * (renommage d'un flag, 20.19 lot B) : une étape ordinaire ne revient pas sur le panneau des flags.
   */
  dialogueFlagBindings?: DialogueFlagBinding[]
  /** Fiche d'avant l'étape (`null` : déduite), posée par les seuls gestes sur la fiche de scène. */
  scene?: SceneSheet | null
  /** Posé par la seule restauration d'une version (10.5) : une étape ordinaire ne revient pas dessus. */
  header?: GraphSnapshotHeader
  replyOptions: StepReplyOptions
}

/** Ce que le graphe ne porte pas et qu'une version de la scène remplace aussi. */
export interface GraphSnapshotHeader {
  title: unknown
  scene: SceneSheet | null
  intentionalCycles: string[]
}

/** Ce qui remplace l'état du serveur : il garde alors celui-ci comme version de la scène (10.5). */
export type VersionOrigin = 'lot' | 'rename' | 'restore' | 'merge' | 'conflict' | 'recovery'

/** Scène d'ici remise entière à la place de celle qu'une sauvegarde a rendue. */
export interface RecoveredOver {
  /** Révision d'avant la récupération d'où part la scène d'ici : un onglet plus avancé garde encore la sienne. */
  from: number
  /** La scène récupérée avait été modifiée depuis : cette suite aussi quitte la scène pour Versions. */
  isWorkedOn: boolean
}

export interface VersionMark {
  origin: VersionOrigin
  recovery?: RecoveredOver
  /** Fusions faites depuis le dernier enregistrement abouti : il les annonce. */
  merge?: MergeReport
}

/** Story 2.9 FR30: types de nœuds pour filtrage (dialogue / end). */
export type NodeType = 'dialogue' | 'end'

/**
 * Champs d'une réponse qu'écrit le popover « Mécaniques de la réponse » (story 20.9 lot A).
 * `condition` : ancien champ libre, que le popover ne sait que retirer.
 */
export type ChoiceMechanicsField =
  | 'test'
  | 'traitRequirements'
  | 'respectDelta'
  | 'influenceDelta'
  | 'visibilityConditions'
  | 'choiceEffects'
  | 'condition'

/** Champs d'une réplique qu'écrit le popover « Mécaniques de la réplique » (story 20.9 lot B). */
/** `test` : test porté par la réplique elle-même (ancien format), écrit par le renommage (20.19 lot B). */
export type NodeMechanicsField = 'visibilityConditions' | 'consequences' | 'test'

/** Identifiants de flag que le catalogue du jeu admet (`FlagCatalog.IdFormat`) : `CADRAN_EMPORTE`, `Flag_lieu_porte_ouverte`. */
export const UNITY_FLAG_PATTERN = /^([A-Z][A-Z0-9_]*|Flag_[a-z0-9_]+)$/

/** Story 2.9 FR30: filtres de vue graphe (masquage par type, restriction par speaker). */
export interface GraphFilters {
  hiddenTypes?: NodeType[]
  allowedSpeakers?: string[]
}


export interface GraphMetadata {
  title: string
  filename?: string | null
  node_count: number
  edge_count: number
}

export interface GraphState {
  // Données
  nodes: Node[]
  edges: Edge[]
  selectedNodeId: string | null
  /** Story 2.10 FR31: IDs des nœuds en multi-sélection (shift-click, lasso). */
  selectedNodeIds: string[]
  dialogueMetadata: GraphMetadata

  // État UI
  isGenerating: boolean
  isLoading: boolean
  isSaving: boolean
  activeSaveSeq: number
  validationErrors: ValidationErrorDetail[]
  /** Bandeau contradictions explicites (champ API `summary_explicit_only`, FR39 AC #5). */
  loreExplicitValidationSummary: string | null
  highlightedNodeIds: string[]
  highlightedCycleNodes: string[]
  intentionalCycles: string[]

  // État pending save (auto-save vers backend, pas de draft local)
  hasUnsavedChanges: boolean
  lastSaveError: string | null
  /** Erreurs validation document rattachées au champ du nœud qu'elles visent. */
  documentFieldErrors: DocumentFieldError[]
  lastSavedAt: number | null

  // ADR-006: seq + statut sync
  clientSeq: number
  documentId: string | null
  syncStatus: 'synced' | 'offline' | 'error'
  activeLoadSeq: number

  // Story 16.4 : SoT document + layout (load/save via API documents)
  document: Record<string, unknown> | null
  layout: Record<string, unknown> | null
  documentRevision: number | null
  layoutRevision: number | null
  /**
   * Layout que le serveur tient (forme de `toPersistedLayout`) : l'enregistrement ne renvoie que
   * celui qui en diffère. `null` tant qu'on n'en est pas sûr, il part alors toujours.
   */
  acknowledgedLayout: Record<string, unknown> | null
  /**
   * Dernier état que le serveur a acquitté (lu ou écrit) : base de la fusion à trois sur un conflit.
   * Pour les positions, le dernier connu, même quand `acknowledgedLayout` n'en est plus sûr.
   */
  acknowledgedScene: StoredScene | null
  /**
   * Enregistrements partis dont la réponse n'est pas revenue, du plus ancien au plus récent : un
   * conflit avec l'un d'eux n'en est pas un, le serveur l'a reçu et la coupure a mangé son accord.
   */
  unansweredSaves: SentSave[]
  /** Ce que chaque fusion a pris à l'autre version, depuis l'ouverture (voir `GraphSnapshot.remoteSeen`). */
  remoteChanges: RemoteChanges[]
  /** Ce que la fiche a reçu sans geste de l'auteur, depuis l'ouverture (voir `GraphSnapshot.arrivalsSeen`). */
  sheetArrivals: SheetChange[]
  /** Compte qui a lu la scène ouverte : ses droits sont les siens, un autre la relit. */
  loadedByUserId: string | null

  /** Fiche de scène enregistrée, hors de `document` ; `null` : à déduire du dialogue. */
  scene: SceneSheet | null
  /** La fiche a changé ici : le prochain PUT la porte, sinon le serveur garde la sienne. */
  sceneDirty: boolean
  /** Droit d'écriture annoncé par le serveur à la lecture. */
  canEditDocument: boolean
  /** Droit de suppression annoncé par le serveur ; faux tant qu'il ne l'a pas dit. */
  canDeleteDocument: boolean
  /** Le dialogue ouvert appartient à la session (partage). */
  /** Le titre a été écrit ici : il prime sur celui du serveur à la sauvegarde. */
  titleDirty: boolean
  /** Suppression en cours : l'autosave attend, le fichier ne doit plus être écrit. */
  isDeletingDocument: boolean
  setDeletingDocument: (deleting: boolean) => void
  /**
   * Origine que portera le prochain enregistrement de chaque dialogue, jusqu'à son acquittement :
   * elle survit à un échec et à un changement de dialogue. Un objet par marque, comparé par identité.
   */
  pendingVersionOrigins: Record<string, VersionMark>
  /**
   * Répliques rejetées dont le coût reste à marquer, par dialogue. L'enregistrement qui porte la
   * scène sans elles s'en charge, même relancé par l'autosave ou parti en quittant la scène.
   */
  rejectedReplies: Record<string, RejectedReply[]>
  /** Le prochain enregistrement du dialogue ouvert remplace un état à garder comme version. */
  markVersionOrigin: (origin: VersionOrigin) => void
  /**
   * Remet une version entière dans la scène ouverte, en une étape d'annulation que l'autosave
   * enregistre. Renvoie cette étape, ou `null` si la scène ne peut pas s'écrire.
   */
  restoreSceneVersion: (version: SceneVersionContent) => GraphSnapshot | null
  /** Titre du dialogue ; `null` le retire. Sans effet en lecture seule. */
  setDocumentTitle: (title: string | null) => void
  /**
   * Geste de l'auteur sur la fiche, une étape de CTRL+Z ; sans effet en lecture seule. `typedField` :
   * champ écrit au fil de la frappe, dont une rafale partage l'étape.
   */
  updateScene: (change: SheetChange, typedField?: 'brief' | 'place') => void
  /**
   * Résultat arrivé en arrière-plan : la fiche le reçoit sans étape de CTRL+Z, et les étapes d'avant
   * le gardent quand on y revient.
   */
  receiveInScene: (change: SheetChange) => void
  /** Enregistre la fiche déduite (première génération). Sans effet si elle existe. */
  ensureSceneStored: () => void
  /** Réécrit le locuteur des répliques en une seule étape de Ctrl+Z. */
  rewriteSpeakers: (nodeIds: string[], speaker: string) => void

  /** Story 9.1 — liaisons catalogue ↔ valeurs initiales persistées dans le document. */
  dialogueFlagBindings: DialogueFlagBinding[]
  setDialogueFlagBindings: (bindings: DialogueFlagBinding[]) => void
  upsertDialogueFlagBinding: (binding: DialogueFlagBinding) => void
  removeDialogueFlagBinding: (flagId: string) => void

  // Story 2.9 FR30: filtres vue graphe (types nœuds, speakers)
  graphFilters: GraphFilters
  layoutSpacingMode: GraphLayoutSpacingMode

  // Story 2.14 FR35: undo/redo
  undoStack: GraphSnapshot[]
  redoStack: GraphSnapshot[]
  /** Story 18.4 (UX-DR9) : dernier undo/redo, lu par la région `status` du graphe ; `seq` change à chaque fois. */
  historyAnnouncement: { message: string; seq: number } | null

  // Actions CRUD
  loadDialogueByDocumentId: (documentId: string) => Promise<void>
  /** Incrémente la séquence de chargement pour annulation des requêtes obsolètes. */
  incrementLoadSeq: () => number
  /** Applique les résultats d'un chargement si la séquence correspond. */
  applyLoadResult: (params: {
    nodes: Node[]
    edges: Edge[]
    document: Record<string, unknown>
    layout: Record<string, unknown>
    metadata: GraphMetadata
    documentId: string
    documentRevision: number
    layoutRevision: number
    acknowledgedLayout: Record<string, unknown> | null
    acknowledgedScene: StoredScene | null
    loadSeq: number
    scene: SceneSheet | null
    canEditDocument: boolean
    canDeleteDocument: boolean
  }) => boolean
  addNode: (node: Node) => void
  /** Crée un nœud vide (sans LLM). Story 1.6 - FR6. */
  createEmptyNode: (position?: { x: number; y: number }) => Node
  /** @param skipMarkDirty Si true, n'appelle pas markDirty (batch: appeler markDirty une fois après). */
  updateNode: (nodeId: string, updates: Partial<Node>, skipMarkDirty?: boolean) => void
  /**
   * Texte d'une réponse (story 18.6) : `choices` reconstruit depuis le store courant, un seul
   * `text` changé. `choiceKey` = `choiceId`, sinon `__idx_<index>`.
   */
  updateChoiceText: (nodeId: string, choiceKey: string, text: string) => void
  /**
   * Clôt la rafale de saisie en cours (story 20.13) : l'écriture suivante, même sur le même
   * champ, ouvre sa propre étape d'undo au lieu de se fondre dans la frappe d'avant.
   */
  endFieldEditBurst: () => void
  /**
   * Option affichée d'une réplique générée (story 20.11 lot C) : titre, réplique, réponses et
   * contexte noté remplacés sans étape d'undo, arêtes reprojetées, document marqué modifié.
   */
  showNodeContent: (
    nodeId: string,
    content: { title: string; line: string; choices: Record<string, unknown>[] } & GddContextNote,
  ) => void
  /**
   * Ajoute une réponse vide (story 18.6, lot B) : `choiceId` neuf (`newChoiceId`), cible `END`,
   * ou la suite écrite si c'est la première (`nextNode` repris puis retiré).
   * Une étape d'undo. Retourne la clé de la réponse, `null` au maximum du schéma (8, 4 en cutscene).
   */
  addChoice: (nodeId: string) => string | null
  /**
   * Retire la réponse de clé `choiceKey` (une étape d'undo) ; sa suite reste dans le graphe,
   * détachée. La dernière partie, la réplique redevient « SUITE → ». Faux si introuvable.
   */
  removeChoice: (nodeId: string, choiceKey: string) => boolean
  /**
   * Pose ou retire la fin voulue d'une réponse (story 20.8 lot B) : `intendedEnd: true`, cible
   * `END` gardée. Seulement sur une réponse sans test et sans suite écrite ; une étape d'undo.
   * Faux si rien ne change.
   */
  setChoiceIntendedEnd: (nodeId: string, choiceKey: string, intended: boolean) => boolean
  /**
   * Une mécanique d'une réponse, écrite depuis son popover (story 20.9 lot A) : une rafale sur un
   * champ = une étape d'undo. Valeur vide (delta vide ou `NaN`, bloc de conditions sans condition,
   * liste vide) : le champ est retiré. Un test posé sur une réponse qui mène à une carte en fait
   * l'issue « Réussite » ; un test retiré emporte ses 4 issues, dont les cartes restent détachées.
   * Faux si rien ne change.
   */
  updateChoiceMechanics: (
    nodeId: string,
    choiceKey: string,
    field: ChoiceMechanicsField,
    value: unknown
  ) => boolean
  /**
   * Une mécanique de la réplique elle-même, écrite depuis son popover (story 20.9 lot B) : une
   * rafale sur un champ = une étape d'undo. `visibilityConditions` : bloc sans condition retiré.
   * `consequences` : la valeur est le flag posé ; vide, `consequences` est retiré ; sinon seul un
   * flag au format Unity (`UNITY_FLAG_PATTERN`) s'écrit, la `description` existante est gardée.
   * `test` : chaîne du test de la réplique (vide : retiré), sans toucher aux issues.
   * Faux si rien ne change ou si le flag est refusé.
   */
  updateNodeMechanics: (nodeId: string, field: NodeMechanicsField, value: unknown) => boolean
  /** Aligner `data.id` sur l'id React Flow (correctif validation missing_stable_id / data.id). */
  syncNodeDocumentId: (nodeId: string) => void
  /**
   * Remplit `data.displayName` depuis la première ligne ou l'id (correctif missing_display_name) ;
   * retourne les ids effectivement mis à jour.
   */
  syncMissingDisplayNames: (nodeIds: string[]) => string[]
  /** @param skipMarkDirty Si true, n'appelle pas markDirty (batch: appeler markDirty une fois après). */
  /** @param skipPushUndoSnapshot Si true, ne pousse pas de snapshot (batch: un snapshot avant le lot). */
  deleteNode: (nodeId: string, skipMarkDirty?: boolean, skipPushUndoSnapshot?: boolean) => void
  /** Story 2.11 FR32: supprime les nœuds en lot ; retourne deleted/failed (avec raison si dispo) ; appelle markDirty une fois. */
  batchDeleteNodes: (nodeIds: string[]) => {
    deleted: string[]
    failed: Array<{ id: string; reason?: string }>
  }
  /** Story 2.11 FR32: applique un tag à tous les nœuds ; appelle markDirty une fois. */
  batchTagNodes: (nodeIds: string[], tag: string) => number
  connectNodes: (
    sourceId: string,
    targetId: string,
    /** `null` (sérialisation API de « pas de choix ») équivaut à l'absence d'index. */
    choiceIndex?: number | null,
    connectionType?: string,
    sourceHandle?: string,
    /** Batch génération : un snapshot undo + markDirty une fois pour tout le lot. */
    txOptions?: { skipUndo?: boolean; skipMarkDirty?: boolean }
  ) => void
  /** Cartes de la scène : relie une issue de la réponse testée, à la place de sa suite d'avant. */
  linkTestOutcome: (
    cardId: string,
    choiceIndex: number,
    outcome: TestOutcomeHandle,
    targetId: string
  ) => void
  /**
   * Délie une réponse (`choiceKey`) ou la suite directe de la réplique (`choiceKey` nul, champ
   * `nextNode`), cible absente comprise (story 20.14) : `targetNode` → `END`, issue et `nextNode`
   * retirés ; une étape d'undo. `false` si rien n'a changé.
   */
  unlinkChoiceTarget: (
    nodeId: string,
    choiceKey: string | null,
    fields: DiagnosticLinkField | readonly DiagnosticLinkField[]
  ) => boolean
  /** @param skipMarkDirty Si true, n'appelle pas markDirty (utilisé pour batch : appeler markDirty une fois après). */
  disconnectNodes: (edgeId: string, skipMarkDirty?: boolean) => void
  /** Normalise les couleurs des edges depuis le handle source parent. Retourne true si l'état a changé. */
  normalizeEdgeColors: (opts?: { skipMarkDirty?: boolean }) => boolean
  setSelectedNode: (nodeId: string | null) => void
  /** Story 2.10 FR31: définit la liste des nœuds sélectionnés (multi-sélection). selectedNodeId = premier de la liste pour l’éditeur. */
  setSelectedNodes: (nodeIds: string[]) => void
  /** Story 2.10 FR31: vide la sélection multiple et selectedNodeId. */
  clearSelection: () => void
  /** Story 2.8 FR29: centre le graphe sur le nœud et le sélectionne (setSelectedNode + graphViewStore.focusNode). No-op si nodeId absent. */
  jumpToNode: (nodeId: string) => void
  /** Story 2.8 FR29: recherche nœuds par ID exact ou nom (displayName / line). Retourne liste ordonnée (exact d'abord, puis partiels). */
  findNodesByQuery: (query: string) => Array<{ id: string; label: string }>
  /** Story 2.9 FR30: appliquer filtres (types, speakers). */
  setFilters: (filters: GraphFilters) => void
  /** Story 2.9 FR30: réinitialiser les filtres (équivalent setFilters({})). */
  resetFilters: () => void
  setLayoutSpacingMode: (mode: GraphLayoutSpacingMode) => void
  duplicateNode: (nodeId: string) => Node | null
  /** @param skipMarkDirty Si true, n'appelle pas markDirty (batch: appeler markDirty une fois après). */
  /** @param pushUndoSnapshot Si true, pousse un snapshot avant la modification (ex. onNodeDragStop). */
  updateNodePosition: (
    nodeId: string,
    position: { x: number; y: number },
    skipMarkDirty?: boolean,
    pushUndoSnapshot?: boolean
  ) => void
  /** Pose plusieurs positions en une écriture, sans reprojeter le document ni marquer modifié. */
  moveNodes: (positions: Record<string, { x: number; y: number }>) => void
  /** Batch dimension updates in one set() to avoid cascade re-renders (StoreUpdater loop). */
  updateNodeDimensionsBatch: (
    updates: Record<string, { width: number; height: number }>
  ) => void

  // Actions IA
  generateFromNode: (
    parentNodeId: string,
    instructions: string,
    options: Record<string, unknown>
  ) => Promise<{
    nodeId: string | null
    batchInfo?: {
      generatedChoices: number
      connectedChoices: number
      failedChoices: number
      totalChoices: number
    }
  }>

  /**
   * Applique une réponse generate-node / batch-job (nœuds + suggested_connections)
   * via connectNodes côté front (Story 8.9).
   */
  applyGenerateNodeResponse: (
    parentNodeId: string,
    response: {
      nodes?: Array<{ id: string; [key: string]: unknown }> | null
      node?: { id: string; [key: string]: unknown } | null
      suggested_connections?: Array<{
        from?: string
        to?: string
        from_node?: string
        to_node?: string
        via_choice_index?: number | null
        connection_type?: string
      }>
      generated_choices_count?: number | null
      connected_choices_count?: number | null
      failed_choices_count?: number | null
      total_choices_count?: number | null
      batch_count?: number | null
      context_gdd_content_fingerprint?: string | null
      context_gdd_selections?: Record<string, unknown> | null
      warnings?: string[] | null
    },
    options?: Record<string, unknown>
  ) => Promise<{
    nodeId: string | null
    batchInfo?: {
      generatedChoices: number
      connectedChoices: number
      failedChoices: number
      totalChoices: number
    }
  }>

  // Accept/Reject nodes (Story 1.4)
  acceptNode: (nodeId: string) => Promise<void>
  /** `onRestored` : après « Annuler » du toast. */
  rejectNode: (nodeId: string, onRestored?: () => void) => Promise<void>

  // Validation
  validateGraph: () => Promise<void>
  /** Retire les erreurs missing_display_name pour les nœuds corrigés (retour UI immédiat). */
  pruneMissingDisplayNameErrors: (nodeIds: string[]) => void
  /** FR38 — fusionne les erreurs lore avec la validation structurelle courante */
  validateLoreExplicit: () => Promise<void>

  // Persistence
  /** `keepalive` : le PUT du document survit au déchargement de la page (F5, fermeture). */
  saveDialogue: (options?: { keepalive?: boolean }) => Promise<SaveOutcome>

  // Layout
  /** « Disposer ▾ » : redispose toutes les cartes et garde la direction choisie. */
  applyAutoLayout: (direction: TextCardLayoutDirection) => void

  // Reset
  resetGraph: () => void

  // Story 2.14 FR35: undo/redo
  undo: () => void
  redo: () => void
  canUndo: () => boolean
  canRedo: () => boolean
  /**
   * `withScene` : l'étape reviendra aussi sur la fiche ; `withHeader` : sur le titre, la fiche, les
   * flags et les cycles voulus. `rewrittenOptions` : options masquées changées avec elle, qu'elle rendra.
   */
  _pushUndoSnapshot: (options?: {
    withHeader?: boolean
    withScene?: boolean
    rewrittenOptions?: readonly HiddenChoicesChange[]
  }) => void
  clearUndoHistory: () => void
  /** Exécute plusieurs mutations synchrones comme une seule étape de Ctrl+Z. */
  runAsSingleUndoStep: (action: () => void, rewrittenOptions?: readonly HiddenChoicesChange[]) => void
  /**
   * Exécute des mutations synchrones sans pousser d'étape d'undo : elles prolongent l'étape au
   * sommet de la pile (acceptation changement par changement d'une réécriture, story 20.13).
   */
  runWithoutUndoStep: (action: () => void) => void

  // Recherche (Story 2.7 - FR28)
  setHighlightedNodes: (nodeIds: string[]) => void
  /** Filtre les nœuds par contenu texte (data.line) et/ou speaker (data.speaker). Retourne les node.id. */
  searchNodes: (query: string, filters?: { speaker?: string }) => string[]
  /** Liste des noms de speakers uniques dérivés des nœuds (pour filtre UI). */
  getUniqueSpeakers: () => string[]

  // Cycles intentionnels
  markCycleAsIntentional: (cycleId: string) => void
  unmarkCycleAsIntentional: (cycleId: string) => void

  // Pending save
  markDirty: () => void

  /** Story 20.28 : enregistrement perdu retrouvé dans le journal local, en attente du choix de l'auteur. */
  journalRecovery: JournalRecovery | null
  /** Applique le journal comme une modification annulable ; l'autosave l'enregistre. */
  resumeJournal: () => void
  /** Efface le journal proposé sans rien changer au graphe. */
  discardJournalRecovery: () => void

  setDocumentFieldErrors: (errors: DocumentFieldError[]) => void
  clearDocumentFieldError: (nodeId: string, field: string) => void
  clearDocumentFieldErrors: () => void
}

/** Le store vu par les modules qui l'assemblent : ils le lisent et l'écrivent sans l'importer. */
export type GraphStore = Pick<StoreApi<GraphState>, 'getState' | 'setState'>

/** Ce qu'une scène ouverte ne garde pas de la précédente : gestes, sélection, messages, enregistrements en vol. */
export const freshSceneSession = {
  selectedNodeId: null as string | null,
  selectedNodeIds: [] as string[],
  isGenerating: false,
  isLoading: false,
  isSaving: false,
  validationErrors: [] as ValidationErrorDetail[],
  loreExplicitValidationSummary: null as string | null,
  highlightedNodeIds: [] as string[],
  highlightedCycleNodes: [] as string[],
  hasUnsavedChanges: false,
  lastSaveError: null as string | null,
  documentFieldErrors: [] as DocumentFieldError[],
  lastSavedAt: null as number | null,
  syncStatus: 'synced' as const,
  unansweredSaves: [] as SentSave[],
  remoteChanges: [] as RemoteChanges[],
  sheetArrivals: [] as SheetChange[],
  sceneDirty: false,
  titleDirty: false,
  isDeletingDocument: false,
  graphFilters: {} as GraphFilters,
  undoStack: [] as GraphSnapshot[],
  redoStack: [] as GraphSnapshot[],
  historyAnnouncement: null as { message: string; seq: number } | null,
  journalRecovery: null as JournalRecovery | null,
}

export const initialState = {
  ...freshSceneSession,
  nodes: [] as Node[],
  edges: [] as Edge[],
  dialogueMetadata: {
    title: 'Nouveau Dialogue',
    node_count: 0,
    edge_count: 0,
  } as GraphMetadata,
  activeSaveSeq: 0,
  intentionalCycles: (() => {
    try {
      const stored = localStorage.getItem('graph_intentional_cycles')
      return stored ? (JSON.parse(stored) as string[]) : []
    } catch {
      return [] as string[]
    }
  })(),
  clientSeq: 1,
  documentId: null as string | null,
  activeLoadSeq: 0,
  document: null as Record<string, unknown> | null,
  layout: null as Record<string, unknown> | null,
  documentRevision: null as number | null,
  layoutRevision: null as number | null,
  acknowledgedLayout: null as Record<string, unknown> | null,
  acknowledgedScene: null as StoredScene | null,
  loadedByUserId: null as string | null,
  scene: null as SceneSheet | null,
  canEditDocument: true,
  canDeleteDocument: false,
  pendingVersionOrigins: {} as Record<string, VersionMark>,
  rejectedReplies: {} as Record<string, RejectedReply[]>,
  dialogueFlagBindings: [] as DialogueFlagBinding[],
  layoutSpacingMode: 'normal' as GraphLayoutSpacingMode,
}
