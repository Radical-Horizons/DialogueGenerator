/**
 * Valeurs des tokens de la refonte, thème Nuit — source unique, publiée sur `:root` par
 * `publishTokens.ts`. Les composants les lisent par `redesignTokens.ts`.
 *
 * Réf. design : handoff `Refonte UI DialogueGenerator` (écrans 1c, 2a–2e).
 */
export const nightTokens = {
  /** Bleu unique de l'écran : sélection de fiche/nœud, jauge de budget, action primaire — rien d'autre. */
  accent: {
    base: '#4f7fff',
    light: '#a9c3ff',
    /**
     * Texte d'un état en cours (« OPTION 2 SUR 4 — EN ÉCRITURE », statut de génération),
     * liens. 8,4:1 sur le fond.
     */
    text: '#8fb0ff',
    /**
     * Remplissage du bouton primaire. `base` sous un libellé blanc ne tenait que 3,6:1 ;
     * un cran plus profond passe l'AA (4,75:1) sans changer de teinte. Les marques
     * (sélection, jauge, filet d'onglet) restent sur `base`.
     */
    fill: '#3d6ae8',
    selectedBg: 'rgba(79, 127, 255, 0.08)',
    selectedBgStrong: 'rgba(79, 127, 255, 0.05)',
    ring: 'rgba(79, 127, 255, 0.18)',
    /** Plage sélectionnée d'une réécriture (story 20.13, board `Reecrire`). */
    rewriteRange: 'rgba(79, 127, 255, 0.07)',
    /** Texte proposé par une réécriture, souligné d'un trait `base`. */
    rewriteInsert: 'rgba(79, 127, 255, 0.2)',
    /** Trait du texte retiré par une réécriture. */
    rewriteStrike: 'rgba(255, 255, 255, 0.5)',
    /** Puce de fiche ou de section retenue (contexte, options de génération) : cadre et fond. */
    chipBorder: 'rgba(79, 127, 255, 0.4)',
    /** Contour de focus d'une rangée de journal (`GenerationLogsPanel`). */
    outline: 'rgba(79, 127, 255, 0.75)',
    /** Rampe de la barre de répartition du tiroir Contexte (board `Contexte`), une teinte par section. */
    ramp1: 'rgba(143, 176, 255, 1)',
    ramp2: 'rgba(143, 176, 255, 0.72)',
    ramp3: 'rgba(143, 176, 255, 0.48)',
    ramp4: 'rgba(143, 176, 255, 0.32)',
    ramp5: 'rgba(143, 176, 255, 0.2)',
  },

  /**
   * Anneau de focus (story 18.9, absorbe 14.2) : `outline` 2 px, décalé de 2 px, en
   * `:focus-visible` seulement, sur une carte de la scène, ses champs et ses boutons, et dans le
   * bloc du Script. `#8fb0ff` tient 8,9:1 sur le canvas, 7,7:1 sur une carte, 6,1:1 sur un
   * en-tête de carte sélectionnée (WCAG 1.4.11 : 3:1). Papier : `#2f5bd3` (README § 10).
   */
  focus: {
    ring: '#8fb0ff',
  },

  /** Filets remplaçant cartes/ombres sur les rangées de liste. */
  hairline: {
    standard: 'rgba(255, 255, 255, 0.06)',
    strong: 'rgba(255, 255, 255, 0.09)',
    rowHover: 'rgba(255, 255, 255, 0.03)',
    /** Touche de choix de la vue Jouer (board `Jouer`), bordure basse doublée. */
    keycap: 'rgba(255, 255, 255, 0.22)',
    /** Puce d'état de la vue Jouer au téléphone (board `Mobile`). */
    chip: 'rgba(255, 255, 255, 0.12)',
    /** Fond levé léger : bulles de la Discussion (`raised2`), survol du chevron de repli. */
    subtle: 'rgba(255, 255, 255, 0.05)',
    /** Points de la grille du canvas. */
    grid: 'rgba(255, 255, 255, 0.055)',
    /** Rangées et pastilles du panneau de validation du graphe. */
    tint: 'rgba(255, 255, 255, 0.1)',
    tintStrong: 'rgba(255, 255, 255, 0.15)',
    tintHover: 'rgba(255, 255, 255, 0.2)',
    /** Bouton d'avertissement lore du panneau de validation. */
    badge: 'rgba(255, 255, 255, 0.12)',
    /** Cadre pointillé de « + mécanique ». */
    dashed: 'rgba(255, 255, 255, 0.24)',
  },

  surface: {
    base: '#17171b',
    panel: '#1c1c22',
    node: '#1f1f26',
    nodeHeader: '#2a2a33',
    /**
     * En-tête d'une carte de texte sélectionnée (boards `Carte`, `Paliers`). `#1a3a5a` laissait le
     * texte secondaire à 4,2:1 (story 14.3) ; les étiquettes y passent en `text.secondary`.
     */
    nodeHeaderSelected: '#173250',
    /** Fond du canvas du graphe, seul endroit plus sombre que le fond de l'app. */
    canvas: '#101013',
    /** Voile de la minimap hors de la zone visible : `canvas` à 50 %. */
    canvasMask: '#10101380',
    /** Barrette de zoom et carte posées sur le canvas de la scène (board `Graphe`). */
    canvasOverlay: 'rgba(18, 18, 20, 0.9)',
    canvasOverlayStrong: 'rgba(18, 18, 20, 0.92)',
    /** `base` transparent : départ du fondu qui coupe un texte replié. */
    baseClear: 'rgba(23, 23, 27, 0)',
    /** Creux sous un bouton du panneau de validation. */
    sunken: 'rgba(0, 0, 0, 0.2)',
    sunkenStrong: 'rgba(0, 0, 0, 0.25)',
    /** Hachures d'une barre de coût supprimée. */
    hatch: 'rgba(0, 0, 0, 0.35)',
  },

  control: {
    /** Contour des boutons secondaires : leur libellé suffit à les identifier. */
    border: '#2e2e36',
    /**
     * Contour des champs de saisie. Un champ n'a pas de libellé interne : son cadre doit
     * tenir 3:1 contre le fond (WCAG 1.4.11), ce que `border` (1,3:1) ne faisait pas.
     */
    inputBorder: '#6a6a78',
    /**
     * Listes des tiroirs, cernées comme un bouton avant la story 14.3. Nuit : le contour de champ.
     * Papier : l'ancien trait, sous 3:1, gardé tel quel (voir `ui.inputFiletBorder`).
     */
    selectBorder: '#6a6a78',
    /** Glyphe d'un bouton désactivé (↶ ↷ de la barre du graphe). */
    disabledGlyph: '#3f3f47',
  },

  /** Palette CTRL+K (board `Palette`, story 20.25 lot C) : voile, cadre, rangée choisie, surlignage. */
  palette: {
    scrim: 'rgba(8, 8, 11, 0.64)',
    border: 'rgba(255, 255, 255, 0.12)',
    shadow: '0 28px 72px rgba(0, 0, 0, 0.6)',
    selectedBg: 'rgba(79, 127, 255, 0.10)',
    highlight: 'rgba(143, 176, 255, 0.26)',
  },

  /**
   * Point de couleur du locuteur (boards `Main`, `Etats` 07) : 1er PNJ de la fiche, 2e PNJ.
   * Jamais sur le texte ; tout autre locuteur garde la couleur des étiquettes.
   */
  speaker: {
    first: '#5fb8ac',
    second: '#c895c9',
    /** Initiales posées sur la couleur d'un locuteur (`onSpk` des boards `Main` et `Ambiance`). */
    on: '#101013',
  },

  /**
   * Teintes de lieu (story 20.20, architecture A16, board `Ambiance` : `TINTS`). Huit ambiances
   * hors de la zone du bleu d'action. `…Accent` : point du classeur et de la puce de lieu, jamais
   * un texte courant. `…Wash` : triplet RVB des lavis (bandeau, zone de lecture, anneau de marge),
   * composé avec une opacité par `ambianceWashes` (`utils/sceneAmbiance.ts`).
   */
  ambiance: {
    braiseAccent: '#f0ad7f',
    braiseWash: '213, 128, 66',
    cuivreAccent: '#f7a792',
    cuivreWash: '220, 120, 95',
    ocreAccent: '#d2bd70',
    ocreWash: '178, 151, 34',
    mousseAccent: '#9bce90',
    mousseWash: '107, 172, 92',
    ardoiseAccent: '#88cada',
    ardoiseWash: '77, 166, 187',
    violetAccent: '#cdaef2',
    violetWash: '171, 130, 216',
    pruneAccent: '#eda4cc',
    pruneWash: '208, 117, 171',
    cendreAccent: '#c5bcb0',
    cendreWash: '162, 150, 136',
    /** Point pointillé d'une scène sans lieu (classeur, puce de lieu ; `t.dashed` du board `Ambiance`). */
    dashed: '#5a5a66',
    /** Couverture d'une scène sans lieu à l'accueil (lot C, `t.emptyCover`). */
    emptyCover: '#1c1c22',
    /** Fondu de l'illustration d'une carte vers le fond (lot C, `t.fadeDown`). */
    coverFadeDown: 'linear-gradient(180deg, rgba(23, 23, 27, 0) 40%, rgba(23, 23, 27, 0.92) 100%)',
    /** Fondu de la couverture de la carte REPRENDRE vers son texte (lot C, `t.fadeRight`). */
    coverFadeRight: 'linear-gradient(90deg, rgba(23, 23, 27, 0) 60%, rgba(23, 23, 27, 0.9) 100%)',
  },
  /**
   * Graphiques par jour (board `Usage`, story 13.2) : modèles du plus cher au moins cher, distincts pour
   * les daltoniens. Au-delà de trois, « Autres modèles » est hachuré : un gris s'y confond avec le vert.
   */
  chart: {
    first: '#4f7fff',
    second: '#d9842b',
    third: '#2fa597',
    neutral: '#6d6d7a',
    failure: '#ff6b6b',
  },

  /** États mono de la vue Script (README § 6) et pastilles d'issue (board `Main`). */
  state: {
    ok: '#27ae60',
    /** « RÉUSSITE » sur l'en-tête relevé d'une carte, où `ok` ne tient que 4,3:1 en Papier. */
    okOnHeader: '#27ae60',
    /** Cadre d'une puce satisfaite (« EMPATHIQUE ≥ 5 ✓ », board `Jouer`). */
    okBorder: 'rgba(39, 174, 96, 0.4)',
    pending: '#f5a623',
    /** Passage relevé par la relecture (board `Problemes`) : soulignement pointillé et fond léger. */
    pendingLine: 'rgba(245, 166, 35, 0.75)',
    pendingBg: 'rgba(245, 166, 35, 0.07)',
    error: '#ff6b6b',
    /** Réussite critique : seul bleu qui ne soit pas l'accent. */
    criticalSuccess: '#3d9bff',
    /** Fonds légers d'état : lot interrompu, avertissement d'aperçu d'export, budget dépassé. */
    pendingTint: 'rgba(245, 166, 35, 0.06)',
    pendingTintStrong: 'rgba(245, 166, 35, 0.08)',
    errorTint: 'rgba(255, 107, 107, 0.08)',
    /** Nœud pris dans un cycle (surlignage de validation du graphe). */
    cycleTint: 'rgba(255, 165, 0, 0.2)',
    /** Cadre du même nœud : le littéral `orange` d'avant. */
    cycleBorder: '#ffa500',
  },

  /**
   * Texte généré qu'aucune retouche n'a encore touché (board `Generer`, story 20.11 lot B) : fond
   * léger sous la réplique et les réponses, plus vif sur la pastille de légende. Le texte reste lisible
   * (sur la carte, fond composé : `text` 11,4:1, `secondary` 6,0:1 ; sur le Script 12,7 et 6,6:1).
   */
  generated: {
    bg: 'rgba(143, 176, 255, 0.08)',
    swatch: 'rgba(143, 176, 255, 0.22)',
    text: '#e4e7f4',
    secondary: '#a3a8bd',
  },

  /** Bordures des nœuds du graphe (écran 2e) : neutre par défaut, renforcée si validé. */
  nodeBorder: {
    default: '#3d3d46',
    strong: '#4a4a54',
    /** Anneau d'un nœud sélectionné (graphe historique de `/`). */
    selectedRing: 'rgba(116, 192, 252, 0.5)',
  },

  /** Ombre portée des nœuds mis en avant (validé / sélectionné) — valeur maquette 2e. */
  nodeShadow: '0 2px 10px rgba(0, 0, 0, 0.4)',

  /** Valeurs relevées telles quelles dans la maquette 1c (bloc `#1c` du handoff HTML). */
  text: {
    /** Corps du brief (15,5px / 1.72). */
    body: '#dcdce4',
    /**
     * Étiquettes mono capitales, chevrons.
     *
     * La maquette donne `#63636c` — soit **3,15:1** sur le fond de l'app, sous le
     * minimum WCAG AA (4,5:1) pour ces libellés de 9,5–10,5 px. Remonté à la
     * première valeur conforme sur le fond (`#84848f`), puis à celle qui tient aussi sur l'en-tête
     * d'une carte (story 14.3) : **4,6:1**.
     */
    label: '#92929d',
    /** Texte secondaire : « vider », liens sous le brief, résumé de fiche. */
    secondary: '#9a9aa4',
    /** Libellé de rangée, nom de fiche non sélectionnée. */
    row: '#d5d5dd',
    /** Valeurs mono en rangée, texte tertiaire. 4,9:1 sur l'en-tête d'une carte. */
    muted: '#9696a1',
    /** Texte principal sur fond sombre. */
    strong: '#f2f2f5',
    /** Répliques en serif (colonne de lecture) : teinte légèrement chaude. */
    dialogue: '#f0efe9',
    /**
     * Vue Jouer : réplique déjà jouée et réponse donnée, plus pâles que la réplique courante mais
     * jamais sous 4,5:1. Une opacité sur tout le bloc y faisait tomber noms et étiquettes (story 14.3).
     */
    past: '#a6a6a2',
    /** `label` et `muted` sur l'en-tête d'une carte sélectionnée, où ils passeraient sous 4,5:1 en Nuit. */
    labelOnSelected: '#9a9aa4',
    mutedOnSelected: '#9a9aa4',
    pastAnswer: '#b4b4bc',
    /**
     * Texte d'invite d'un champ vide. Papier garde le gris par défaut du navigateur (4,1 à 4,4:1) : hors
     * des quatre corrections décidées le 2026-12-25.
     */
    placeholder: '#9696a1',
  },

  /**
   * Atténuations de texte actif, en opacité. Au contraste élevé, toutes valent 1. Un contrôle inactif
   * garde son opacité propre, hors d'ici.
   */
  dim: {
    /** Mode Focus : blocs hors focus et en-tête de la scène (README § 10). */
    focusBlock: '0.5',
    focusHeader: '0.4',
    /** Touche ou prix à l'intérieur d'un bouton plein. */
    onFill: '1',
    /** Rangée non choisie d'une liste (`listItemSelectionStyle`). */
    row: '0.9',
    /** Réplique rejetée de la revue en série. */
    rejected: '0.88',
    /** Filtre du tiroir Lot qui ne retire rien. */
    idleFilter: '0.88',
    /** Chiffres d'avant pendant la lecture des nouveaux (`/usage`). */
    stale: '0.55',
  },

  /**
   * Liens du graphe (écran 2e) — trait neutre des choix et des suites.
   *
   * La maquette donne `rgba(255,255,255,0.2)`, soit **1,83:1** sur le canvas `#101013`.
   * Un lien porte du sens (il dit où mène une réplique) : WCAG 1.4.11 lui demande 3:1.
   * Remonté au premier alpha conforme : 0,34 compose `#616163` sur le canvas, **3,07:1**
   * (0,33 donne 2,98:1). Le chemin sortant du nœud sélectionné reste en `accent.base`.
   */
  graphEdge: {
    neutral: 'rgba(255, 255, 255, 0.34)',
    /** Port de sortie d'une carte, et port d'une issue à écrire (board `Graphe`). */
    port: 'rgba(255, 255, 255, 0.55)',
    portOpen: 'rgba(255, 255, 255, 0.4)',
  },

  /**
   * Les 4 issues d'un test : liens, ports et libellés (`É. CRIT`, `ÉCHEC`, `RÉUSSITE`, `R. CRIT`).
   * Elles encodent le résultat : une couleur par issue, identique partout.
   */
  outcome: {
    criticalFailure: '#C0392B',
    failure: '#E74C3C',
    success: '#27AE60',
    criticalSuccess: '#0088FF',
  },

  /**
   * Couleur des ombres portées (menus, popovers, modales, tiroirs) : la clé dit l'opacité Nuit,
   * Papier suit la même échelle en encre chaude, plus légère.
   */
  shadow: {
    a10: 'rgba(0, 0, 0, 0.1)',
    a20: 'rgba(0, 0, 0, 0.2)',
    a25: 'rgba(0, 0, 0, 0.25)',
    a30: 'rgba(0, 0, 0, 0.3)',
    a35: 'rgba(0, 0, 0, 0.35)',
    a40: 'rgba(0, 0, 0, 0.4)',
    a45: 'rgba(0, 0, 0, 0.45)',
    a50: 'rgba(0, 0, 0, 0.5)',
  },

  /** Voile sous une modale ou un tiroir : la clé dit l'opacité Nuit. */
  backdrop: {
    a45: 'rgba(0, 0, 0, 0.45)',
    a48: 'rgba(0, 0, 0, 0.48)',
    a50: 'rgba(0, 0, 0, 0.5)',
    a55: 'rgba(0, 0, 0, 0.55)',
    a60: 'rgba(0, 0, 0, 0.6)',
    a65: 'rgba(0, 0, 0, 0.65)',
    a70: 'rgba(0, 0, 0, 0.7)',
  },

  /** Échelle unique d'espacement. Rien entre ces valeurs. */
  spacing: {
    xs: 5,
    sm: 9,
    md: 14,
    lg: 20,
    xl: 34,
  },

  radius: {
    control: 6,
    node: 8,
    chip: 99,
    frame: 10,
  },

  /**
   * Flèches de dépliage (« Réglages du modèle », « Outils du contexte », sections de prompt,
   * « Filtres », menus non-`<select>`).
   *
   * Deux familles de glyphes cohabitent et ne se mesurent **pas** pareil à `font-size` égale :
   * `▴ ▾ ▸` (U+25B4/BE/B8, variantes *small*) ne posent que ~3 px d'encre à 10 px, contre ~6 px
   * pour `▲ ▼ ▶`. Chaque appelant avait improvisé sa valeur entre 7,5 et 11 px — d'où des flèches
   * illisibles, surtout dans la famille *small*. Une taille par famille, pas au jugé.
   */
  disclosureArrow: {
    /** Glyphes *small* `▴ ▾ ▸` — il leur faut ~1,3× la taille des pleins pour la même encre. */
    small: '20px',
    /** Glyphes pleins `▲ ▼ ▶`. */
    solid: '16px',
  },

  /**
   * Piles de police du prototype : serif pour les titres et les répliques, sans pour l'interface,
   * mono pour les chiffres et les étiquettes. Fichiers servis par l'application (`fonts.css`).
   */
  font: {
    serif: '"Instrument Serif", Georgia, "Times New Roman", serif',
    sans: '"Instrument Sans", system-ui, Avenir, Helvetica, Arial, sans-serif',
    mono: '"IBM Plex Mono", "SFMono-Regular", Consolas, "Liberation Mono", Menlo, monospace',
  },

  /**
   * Durées du mouvement (README § 9, board `Gestes` 09) : survol et pression d'un bouton,
   * popover / toast / variante, tiroir et changement de vue. Toujours en ease-out ; sous
   * `data-motion="reduce"` (réglage ou système), aucune transition ni animation.
   */
  motion: {
    fast: '100ms',
    base: '160ms',
    slow: '240ms',
  },

  /**
   * Couleurs de `theme.ts` (palette historique, lue par ~170 fichiers), à plat :
   * `button.default.hover.background` → `buttonDefaultHoverBackground`. `theme.ts` garde sa forme
   * d'objet et ne renvoie qu'à ces variables. Plus les couleurs globales d'`index.css`.
   */
  ui: {
    colorScheme: 'dark',
    /** Texte par défaut de la page (corps, titres, étiquettes, contrôles). */
    textDefault: 'rgba(255, 255, 255, 0.87)',
    link: '#8fb0ff',
    linkHover: '#a9c3ff',
    scrollbarThumb: 'rgba(255, 255, 255, 0.18)',
    /** Cadre pointillé du lasso de React Flow. */
    flowSelection: 'rgba(255, 255, 255, 0.9)',
    backgroundPrimary: '#17171b',
    backgroundSecondary: '#17171b',
    backgroundTertiary: '#2a2a33',
    backgroundPanel: '#17171b',
    backgroundPanelHeader: '#17171b',
    backgroundElevated: '#1f1f26',
    borderPrimary: 'rgba(255, 255, 255, 0.06)',
    borderSecondary: 'rgba(255, 255, 255, 0.09)',
    borderFocus: '#4f7fff',
    /** Anneau des poignées de connexion. */
    borderHandleRing: '#ffffff',
    textPrimary: 'rgba(255, 255, 255, 0.95)',
    textSecondary: 'rgba(255, 255, 255, 0.75)',
    textTertiary: 'rgba(255, 255, 255, 0.55)',
    /** Chiffre posé sur une pastille d'avertissement (`stateWarningColor`). */
    textOnWarning: '#000000',
    buttonDefaultColor: 'rgba(255, 255, 255, 0.87)',
    buttonDefaultBorder: '#2e2e36',
    buttonDefaultHoverBackground: 'rgba(255, 255, 255, 0.03)',
    buttonDefaultHoverBorder: '#3d3d46',
    buttonPrimaryBackground: '#3d6ae8',
    buttonPrimaryColor: '#ffffff',
    buttonPrimaryHoverBackground: '#3560d8',
    /** Action destructive et pastille d'erreur : blanc sur `stateErrorBorder` ne tenait que 3,4:1. */
    buttonDangerBackground: '#c93636',
    buttonDangerColor: '#ffffff',
    buttonSecondaryColor: 'rgba(255, 255, 255, 0.87)',
    buttonSecondaryBorder: '#2e2e36',
    buttonSelectedBackground: '#1a3a5a',
    buttonSelectedColor: '#ffffff',
    inputBackground: '#1c1c22',
    inputBorder: '#6a6a78',
    /**
     * Champs des panneaux historiques, cernés d'un simple filet avant la story 14.3. Nuit : le contour
     * de champ. Papier : l'ancien filet, sous 3:1, gardé tel quel (décision du 2026-12-25 : quatre
     * corrections en Papier, dont le cadre des filtres de Templates, mais pas ces champs).
     */
    inputFiletBorder: '#6a6a78',
    inputColor: 'rgba(255, 255, 255, 0.87)',
    inputFocusBorder: '#4f7fff',
    inputFocusOutline: 'rgba(79, 127, 255, 0.25)',
    stateErrorBackground: '#3a1a1a',
    stateErrorColor: '#ff6b6b',
    stateErrorBorder: '#ff4444',
    stateSuccessBackground: '#1a3a2a',
    stateSuccessColor: '#51cf66',
    stateInfoBackground: '#1a2a3a',
    stateInfoColor: '#74c0fc',
    stateWarningBackground: '#3a3a1a',
    stateWarningColor: '#ffd43b',
    stateWarningBorder: '#ffc107',
    stateLoreBackground: '#2a1f38',
    stateLoreColor: '#e9d5ff',
    stateLoreBorder: '#c084fc',
    stateSelectedBackground: '#1a3a5a',
    stateHoverBackground: '#323238',
    statePendingBorder: '#F5A623',
    stateAcceptedBorder: '#27AE60',
    shadowCard: '0 2px 10px rgba(0, 0, 0, 0.4)',
    shadowCardInset: 'inset 0 1px 0 rgba(255, 255, 255, 0.05)',
  },
} as const

/** Familles qui changent d'un thème à l'autre (couleurs, ombres, `color-scheme`). */
export const THEMED_FAMILIES = [
  'accent',
  'focus',
  'hairline',
  'surface',
  'control',
  'palette',
  'speaker',
  'ambiance',
  'chart',
  'state',
  'generated',
  'nodeBorder',
  'nodeShadow',
  'text',
  'dim',
  'graphEdge',
  'outcome',
  'shadow',
  'backdrop',
  'ui',
] as const

type ThemedFamily = (typeof THEMED_FAMILIES)[number]
type Night = typeof nightTokens
/** Mêmes clés que Nuit, valeurs libres : un oubli ou une clé de trop ne compile pas. */
export type ThemeTokens = {
  readonly [F in ThemedFamily]: Night[F] extends string
    ? string
    : { readonly [K in keyof Night[F]]: string }
}

/**
 * Thème Papier (story 20.16), publié sous `:root[data-theme="papier"]`. Rôle par rôle depuis le
 * README § 10 et le board `Main` (`hair`, `chip`, `raised`, `input`, `ctrl`, `field`, `spk`, `rcrit`,
 * `accText`) ; ce qui n'y figure pas est pris dans la même famille chaude. Chaque couple texte /
 * fond est vérifié par `paperContrast.test.ts` (≥ 4,5:1 texte, ≥ 3:1 trait porteur de sens).
 */
export const paperTokens = {
  accent: {
    base: '#2f5bd3',
    light: '#1f3f9a',
    text: '#2a52c0',
    fill: '#2f5bd3',
    selectedBg: 'rgba(47, 91, 211, 0.08)',
    selectedBgStrong: 'rgba(47, 91, 211, 0.05)',
    ring: 'rgba(47, 91, 211, 0.18)',
    rewriteRange: 'rgba(47, 91, 211, 0.07)',
    rewriteInsert: 'rgba(47, 91, 211, 0.16)',
    rewriteStrike: 'rgba(28, 25, 20, 0.5)',
    chipBorder: 'rgba(47, 91, 211, 0.4)',
    outline: 'rgba(47, 91, 211, 0.75)',
    ramp1: 'rgba(42, 82, 192, 1)',
    ramp2: 'rgba(42, 82, 192, 0.72)',
    ramp3: 'rgba(42, 82, 192, 0.48)',
    ramp4: 'rgba(42, 82, 192, 0.32)',
    ramp5: 'rgba(42, 82, 192, 0.2)',
  },
  focus: {
    ring: '#2f5bd3',
  },
  hairline: {
    standard: 'rgba(28, 25, 20, 0.08)',
    strong: 'rgba(28, 25, 20, 0.13)',
    rowHover: 'rgba(28, 25, 20, 0.03)',
    keycap: 'rgba(28, 25, 20, 0.3)',
    chip: 'rgba(28, 25, 20, 0.16)',
    subtle: 'rgba(28, 25, 20, 0.04)',
    grid: 'rgba(28, 25, 20, 0.1)',
    tint: 'rgba(28, 25, 20, 0.06)',
    tintStrong: 'rgba(28, 25, 20, 0.07)',
    tintHover: 'rgba(28, 25, 20, 0.09)',
    badge: 'rgba(28, 25, 20, 0.06)',
    dashed: 'rgba(28, 25, 20, 0.32)',
  },
  surface: {
    base: '#f5f2ea',
    panel: '#fbfaf6',
    node: '#fbfaf6',
    nodeHeader: '#ebe6da',
    nodeHeaderSelected: '#dde5f6',
    canvas: '#ece8dd',
    canvasMask: '#ece8dd80',
    canvasOverlay: 'rgba(245, 242, 234, 0.9)',
    canvasOverlayStrong: 'rgba(245, 242, 234, 0.92)',
    baseClear: 'rgba(245, 242, 234, 0)',
    sunken: 'rgba(28, 25, 20, 0.05)',
    sunkenStrong: 'rgba(28, 25, 20, 0.06)',
    hatch: 'rgba(28, 25, 20, 0.3)',
  },
  control: {
    border: '#d6d0c3',
    inputBorder: '#8a8477',
    selectBorder: '#d6d0c3',
    disabledGlyph: '#c2bbad',
  },
  palette: {
    scrim: 'rgba(28, 25, 20, 0.32)',
    border: 'rgba(28, 25, 20, 0.16)',
    shadow: '0 28px 72px rgba(28, 25, 20, 0.22)',
    selectedBg: 'rgba(47, 91, 211, 0.08)',
    highlight: 'rgba(47, 91, 211, 0.18)',
  },
  speaker: {
    first: '#1f7a72',
    second: '#8a4f8b',
    on: '#ffffff',
  },
  /** Clarté 0,50 : chaque accent tient 4,5:1 sur le fond ; le lavis reprend l'accent (board `Ambiance`). */
  ambiance: {
    braiseAccent: '#8e5224',
    braiseWash: '142, 82, 36',
    cuivreAccent: '#934c3a',
    cuivreWash: '147, 76, 58',
    ocreAccent: '#766207',
    ocreWash: '118, 98, 7',
    mousseAccent: '#427138',
    mousseWash: '66, 113, 56',
    ardoiseAccent: '#2b6d7c',
    ardoiseWash: '43, 109, 124',
    violetAccent: '#715391',
    violetWash: '113, 83, 145',
    pruneAccent: '#8b4a70',
    pruneWash: '139, 74, 112',
    cendreAccent: '#6a6257',
    cendreWash: '106, 98, 87',
    dashed: '#8a8477',
    emptyCover: '#ede8dd',
    coverFadeDown: 'linear-gradient(180deg, rgba(245, 242, 234, 0) 40%, rgba(245, 242, 234, 0.94) 100%)',
    coverFadeRight: 'linear-gradient(90deg, rgba(245, 242, 234, 0) 60%, rgba(245, 242, 234, 0.9) 100%)',
  },
  chart: {
    first: '#2f5bd3',
    second: '#b8650f',
    third: '#0b8d80',
    neutral: '#8d8778',
    failure: '#b83232',
  },
  state: {
    ok: '#1d7a44',
    okOnHeader: '#1a6f3e',
    okBorder: 'rgba(29, 122, 68, 0.4)',
    pending: '#9a5b06',
    pendingLine: 'rgba(154, 91, 6, 0.85)',
    pendingBg: 'rgba(154, 91, 6, 0.08)',
    error: '#b83232',
    criticalSuccess: '#1f5fbf',
    pendingTint: 'rgba(154, 91, 6, 0.06)',
    pendingTintStrong: 'rgba(154, 91, 6, 0.09)',
    errorTint: 'rgba(184, 50, 50, 0.07)',
    cycleTint: 'rgba(166, 92, 0, 0.08)',
    cycleBorder: '#9a5b06',
  },
  generated: {
    bg: 'rgba(47, 91, 211, 0.07)',
    swatch: 'rgba(47, 91, 211, 0.2)',
    text: '#1b1916',
    secondary: '#5c574d',
  },
  nodeBorder: {
    default: '#d6d0c3',
    strong: '#bdb5a5',
    selectedRing: 'rgba(31, 63, 154, 0.7)',
  },
  nodeShadow: '0 2px 10px rgba(28, 25, 20, 0.12)',
  text: {
    body: '#2c2924',
    label: '#6b665b',
    secondary: '#5c574d',
    row: '#2c2924',
    muted: '#625d53',
    strong: '#1b1916',
    dialogue: '#1f1c18',
    past: '#5a564d',
    labelOnSelected: '#6b665b',
    mutedOnSelected: '#625d53',
    pastAnswer: '#54514c',
    placeholder: '#757575',
  },
  dim: {
    focusBlock: '0.5',
    focusHeader: '0.4',
    onFill: '0.85',
    row: '0.82',
    rejected: '0.45',
    idleFilter: '0.55',
    stale: '0.55',
  },
  graphEdge: {
    neutral: 'rgba(28, 25, 20, 0.5)',
    port: 'rgba(28, 25, 20, 0.6)',
    portOpen: 'rgba(28, 25, 20, 0.5)',
  },
  outcome: {
    criticalFailure: '#8f2a20',
    failure: '#b83232',
    success: '#1d7a44',
    criticalSuccess: '#1f5fbf',
  },
  shadow: {
    a10: 'rgba(28, 25, 20, 0.04)',
    a20: 'rgba(28, 25, 20, 0.07)',
    a25: 'rgba(28, 25, 20, 0.08)',
    a30: 'rgba(28, 25, 20, 0.1)',
    a35: 'rgba(28, 25, 20, 0.12)',
    a40: 'rgba(28, 25, 20, 0.13)',
    a45: 'rgba(28, 25, 20, 0.15)',
    a50: 'rgba(28, 25, 20, 0.16)',
  },
  backdrop: {
    a45: 'rgba(28, 25, 20, 0.26)',
    a48: 'rgba(28, 25, 20, 0.28)',
    a50: 'rgba(28, 25, 20, 0.3)',
    a55: 'rgba(28, 25, 20, 0.32)',
    a60: 'rgba(28, 25, 20, 0.35)',
    a65: 'rgba(28, 25, 20, 0.38)',
    a70: 'rgba(28, 25, 20, 0.4)',
  },
  ui: {
    colorScheme: 'light',
    textDefault: '#2c2924',
    link: '#2a52c0',
    linkHover: '#1f3f9a',
    scrollbarThumb: 'rgba(28, 25, 20, 0.22)',
    flowSelection: 'rgba(28, 25, 20, 0.7)',
    backgroundPrimary: '#f5f2ea',
    backgroundSecondary: '#f5f2ea',
    backgroundTertiary: '#ebe6da',
    backgroundPanel: '#f5f2ea',
    backgroundPanelHeader: '#f5f2ea',
    backgroundElevated: '#fbfaf6',
    borderPrimary: 'rgba(28, 25, 20, 0.08)',
    borderSecondary: 'rgba(28, 25, 20, 0.13)',
    borderFocus: '#2f5bd3',
    borderHandleRing: '#fbfaf6',
    textPrimary: '#1b1916',
    textSecondary: '#3d3932',
    textTertiary: '#625d53',
    textOnWarning: '#ffffff',
    buttonDefaultColor: '#2c2924',
    buttonDefaultBorder: '#d6d0c3',
    buttonDefaultHoverBackground: 'rgba(28, 25, 20, 0.04)',
    buttonDefaultHoverBorder: '#bdb5a5',
    buttonPrimaryBackground: '#2f5bd3',
    buttonPrimaryColor: '#ffffff',
    buttonPrimaryHoverBackground: '#284fb8',
    buttonDangerBackground: '#b83232',
    buttonDangerColor: '#ffffff',
    buttonSecondaryColor: '#2c2924',
    buttonSecondaryBorder: '#d6d0c3',
    buttonSelectedBackground: '#dde5f6',
    buttonSelectedColor: '#1b1916',
    inputBackground: '#fbfaf6',
    inputBorder: '#8a8477',
    inputFiletBorder: 'rgba(28, 25, 20, 0.08)',
    inputColor: '#1b1916',
    inputFocusBorder: '#2f5bd3',
    inputFocusOutline: 'rgba(47, 91, 211, 0.25)',
    stateErrorBackground: '#f6e3df',
    stateErrorColor: '#b83232',
    stateErrorBorder: '#b83232',
    stateSuccessBackground: '#e8f2ea',
    stateSuccessColor: '#1d7a44',
    stateInfoBackground: '#e1e8f4',
    stateInfoColor: '#2a52c0',
    stateWarningBackground: '#f4ead3',
    stateWarningColor: '#8a5205',
    stateWarningBorder: '#9a5b06',
    stateLoreBackground: '#efe5f5',
    stateLoreColor: '#6b3d99',
    stateLoreBorder: '#8a55c0',
    stateSelectedBackground: '#dde5f6',
    stateHoverBackground: '#e6e0d3',
    statePendingBorder: '#9a5b06',
    stateAcceptedBorder: '#1d7a44',
    shadowCard: '0 2px 10px rgba(28, 25, 20, 0.12)',
    shadowCardInset: 'inset 0 1px 0 rgba(255, 255, 255, 0.6)',
  },
} as const satisfies ThemeTokens

/** Écarts d'un niveau de contraste : les seules clés qui changent, sur le thème qui les porte. */
export type ThemeTokenOverrides = {
  readonly [F in ThemedFamily]?: ThemeTokens[F] extends string ? string : Partial<ThemeTokens[F]>
}

/** Au contraste élevé, plus aucun texte actif n'est atténué. */
const NO_DIM = {
  focusBlock: '1',
  focusHeader: '1',
  onFill: '1',
  row: '1',
  rejected: '1',
  idleFilter: '1',
  stale: '1',
} as const

/**
 * Contraste élevé (story 14.3), par-dessus Nuit : texte ≥ 7:1, bords de champ, de carte et de bouton
 * ≥ 4,5:1 (`highContrast.test.ts`). Les fonds ne bougent pas, sauf la sélection. Le bouton plein
 * devient clair à texte sombre : un bleu foncé sous texte blanc ne se détacherait pas du fond.
 */
export const nightHighTokens = {
  accent: {
    base: '#8fb0ff',
    light: '#d3e0ff',
    text: '#b9cfff',
    fill: '#a9c3ff',
    rewriteStrike: 'rgba(255, 255, 255, 0.8)',
    chipBorder: '#8fb0ff',
    outline: '#d3e0ff',
  },
  focus: { ring: '#d3e0ff' },
  hairline: {
    standard: 'rgba(255, 255, 255, 0.2)',
    strong: '#9a9aa8',
    keycap: '#9a9aa8',
    chip: '#9a9aa8',
    dashed: '#9a9aa8',
  },
  surface: { nodeHeaderSelected: '#142a45' },
  control: {
    border: '#9a9aa8',
    inputBorder: '#9a9aa8',
    selectBorder: '#9a9aa8',
  },
  palette: { border: '#9a9aa8' },
  speaker: { first: '#7fd6ca', second: '#e0b6e1' },
  ambiance: { dashed: '#9a9aa8' },
  state: {
    ok: '#6fdc9a',
    okOnHeader: '#6fdc9a',
    okBorder: '#6fdc9a',
    pending: '#ffc45c',
    pendingLine: '#ffc45c',
    error: '#ffb0b0',
    criticalSuccess: '#8cc6ff',
    cycleBorder: '#ffc45c',
  },
  generated: { text: '#f4f6ff', secondary: '#cdd1e2' },
  nodeBorder: { default: '#9a9aa8', strong: '#b4b4c0', selectedRing: '#a5d8ff' },
  text: {
    body: '#ececf2',
    label: '#bebeca',
    secondary: '#cacad4',
    row: '#ececf2',
    muted: '#c4c4cf',
    strong: '#ffffff',
    dialogue: '#fbfaf5',
    past: '#d0d0cc',
    labelOnSelected: '#cacad4',
    mutedOnSelected: '#cacad4',
    pastAnswer: '#dcdce2',
    placeholder: '#c4c4cf',
  },
  dim: NO_DIM,
  graphEdge: {
    neutral: 'rgba(255, 255, 255, 0.6)',
    port: 'rgba(255, 255, 255, 0.85)',
    portOpen: 'rgba(255, 255, 255, 0.7)',
  },
  outcome: {
    criticalFailure: '#e2705f',
    failure: '#ffb0b0',
    success: '#6fdc9a',
    criticalSuccess: '#8cc6ff',
  },
  ui: {
    textDefault: '#f4f4f8',
    link: '#b9cfff',
    linkHover: '#d3e0ff',
    scrollbarThumb: '#9a9aa8',
    flowSelection: '#ffffff',
    borderPrimary: '#9a9aa8',
    borderSecondary: '#9a9aa8',
    borderFocus: '#b9cfff',
    textPrimary: '#ffffff',
    textSecondary: '#dcdce4',
    textTertiary: '#c4c4cf',
    buttonDefaultColor: '#f4f4f8',
    buttonDefaultBorder: '#9a9aa8',
    buttonDefaultHoverBorder: '#c4c4cf',
    buttonPrimaryBackground: '#a9c3ff',
    buttonPrimaryColor: '#0c0c10',
    buttonPrimaryHoverBackground: '#c3d5ff',
    buttonDangerBackground: '#ffb0b0',
    buttonDangerColor: '#0c0c10',
    buttonSecondaryColor: '#f4f4f8',
    buttonSecondaryBorder: '#9a9aa8',
    buttonSelectedBackground: '#142a45',
    inputBorder: '#9a9aa8',
    inputFiletBorder: '#9a9aa8',
    inputColor: '#ffffff',
    inputFocusBorder: '#d3e0ff',
    inputFocusOutline: 'rgba(211, 224, 255, 0.5)',
    stateErrorColor: '#ffb0b0',
    stateErrorBorder: '#ffb0b0',
    stateSuccessColor: '#8fe6a0',
    stateInfoColor: '#a5d8ff',
    stateWarningColor: '#ffe27a',
    stateWarningBorder: '#ffd24d',
    stateLoreColor: '#f0e4ff',
    stateLoreBorder: '#d9b3ff',
    stateSelectedBackground: '#142a45',
    statePendingBorder: '#ffc45c',
    stateAcceptedBorder: '#6fdc9a',
  },
} as const satisfies ThemeTokenOverrides

/** Contraste élevé par-dessus Papier : encres et bords plus foncés, mêmes fonds, mêmes seuils. */
export const paperHighTokens = {
  accent: {
    base: '#1f3f9a',
    light: '#16307a',
    text: '#1b3a8f',
    fill: '#1f3f9a',
    rewriteStrike: 'rgba(28, 25, 20, 0.8)',
    chipBorder: '#1f3f9a',
    outline: '#16307a',
  },
  focus: { ring: '#1f3f9a' },
  hairline: {
    standard: 'rgba(28, 25, 20, 0.3)',
    strong: '#69645a',
    keycap: '#69645a',
    chip: '#69645a',
    dashed: '#69645a',
  },
  control: {
    border: '#69645a',
    inputBorder: '#69645a',
    selectBorder: '#69645a',
  },
  palette: { border: '#69645a' },
  speaker: { first: '#12534d', second: '#5f2f60' },
  ambiance: {
    braiseAccent: '#693d1b',
    cuivreAccent: '#6e392b',
    ocreAccent: '#564705',
    mousseAccent: '#2f5028',
    ardoiseAccent: '#1f4e59',
    violetAccent: '#543e6c',
    pruneAccent: '#683754',
    cendreAccent: '#4d473f',
    dashed: '#69645a',
  },
  state: {
    ok: '#0f4f2a',
    okOnHeader: '#0f4f2a',
    okBorder: '#0f4f2a',
    pending: '#643a02',
    pendingLine: '#643a02',
    error: '#861c1c',
    criticalSuccess: '#143f82',
    cycleBorder: '#643a02',
  },
  generated: { text: '#0f0d0b', secondary: '#3a362f' },
  nodeBorder: { default: '#69645a', strong: '#504b42', selectedRing: '#1f3f9a' },
  text: {
    body: '#1b1916',
    label: '#46423a',
    secondary: '#3a362f',
    row: '#1b1916',
    muted: '#403c34',
    strong: '#000000',
    dialogue: '#0f0d0b',
    past: '#35312a',
    labelOnSelected: '#3a362f',
    mutedOnSelected: '#3a362f',
    pastAnswer: '#2a2621',
    placeholder: '#403c34',
  },
  dim: NO_DIM,
  graphEdge: {
    neutral: 'rgba(28, 25, 20, 0.7)',
    port: 'rgba(28, 25, 20, 0.85)',
    portOpen: 'rgba(28, 25, 20, 0.7)',
  },
  outcome: {
    criticalFailure: '#5e160e',
    failure: '#9c2626',
    success: '#0f4f2a',
    criticalSuccess: '#143f82',
  },
  ui: {
    textDefault: '#1b1916',
    link: '#1b3a8f',
    linkHover: '#16307a',
    scrollbarThumb: '#69645a',
    flowSelection: '#1b1916',
    borderPrimary: '#69645a',
    borderSecondary: '#69645a',
    borderFocus: '#1f3f9a',
    textPrimary: '#000000',
    textSecondary: '#2a2621',
    textTertiary: '#403c34',
    buttonDefaultColor: '#1b1916',
    buttonDefaultBorder: '#69645a',
    buttonDefaultHoverBorder: '#403c34',
    buttonPrimaryBackground: '#1f3f9a',
    buttonPrimaryHoverBackground: '#16307a',
    buttonDangerBackground: '#861c1c',
    buttonSecondaryColor: '#1b1916',
    buttonSecondaryBorder: '#69645a',
    inputBorder: '#69645a',
    inputFiletBorder: '#69645a',
    inputColor: '#000000',
    inputFocusBorder: '#1f3f9a',
    inputFocusOutline: 'rgba(31, 63, 154, 0.5)',
    stateErrorColor: '#861c1c',
    stateErrorBorder: '#861c1c',
    stateSuccessColor: '#0f4f2a',
    stateInfoColor: '#1b3a8f',
    stateWarningColor: '#5e3803',
    stateWarningBorder: '#643a02',
    stateLoreColor: '#4f2878',
    stateLoreBorder: '#6b3d99',
    statePendingBorder: '#643a02',
    stateAcceptedBorder: '#0f4f2a',
  },
} as const satisfies ThemeTokenOverrides
