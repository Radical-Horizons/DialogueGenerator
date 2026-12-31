# Refonte « Scène » — handoff de design

**Statut : validée le 2026-11-20, prioritaire.** Elle se réalise par l'epic BMAD
[`epic-20.md`](../../../_bmad-output/initiative-dialoguegenerator/archive-v6/epics/epic-20.md), qui passe devant les autres epics ;
l'architecture associée est dans [`docs/architecture/refonte-scene-architecture.md`](../../architecture/refonte-scene-architecture.md).

- **Canvas de design** (privé) : <https://claude.ai/artifact/VynbrAeNhQULRXhbnVnTDW>
- **Ambiance** (story 20.20, architecture A16) : board `Ambiance` de ce dossier — teintes de lieu, portraits et
  couvertures sur le Script et l'accueil, dans les deux thèmes, et le réglage qui la réduit. Images validées, déjà
  retouchées, en WebP dans [`ambiance/`](ambiance/) (portraits 192 px, couvertures 960 × 540, bandeaux à fondu
  transparent). Le canvas privé d'origine (<https://claude.ai/artifact/GVZfj6RsZqGQGwEg8X5SxN>, deux écrans notés
  8,1/10) n'est plus qu'une archive : le board le reprend.
- **Prototypes locaux** : ce dossier. Configuration `design-refonte-scene` de `.claude/launch.json`
  (`python -m http.server 8973 --directory docs/design/refonte-scene`), puis `http://localhost:8973/Main.dc.html`.
  `support.js` doit rester à côté des `.dc.html`.
- **Captures** : `captures/avant-*.png` (l'app au 2026-11-19, en mode invité), `captures/apres-*.png` (rendus).

> Les prototypes sont des **références de design en HTML**, pas du code à copier. On recrée les écrans dans le
> frontend existant (React 18, styles inline + tokens, Zustand, React Flow). Valeurs exactes : attributs `style`.

---

## 1. En une phrase

**Une scène, un texte, trois vues.** On n'ouvre plus « Générer », « Éditer » ou « Graphe » : on ouvre une scène. Elle
porte sa distribution et son contexte, se lit et s'écrit comme un scénario (SCRIPT), se structure dans un graphe dont
les cartes portent le texte (GRAPHE), et se joue (JOUER). L'IA est un geste dans le texte, la technique est à un geste,
le panneau de droite disparaît.

## 2. Pourquoi — ce que montre l'app aujourd'hui

Mesuré le 2026-11-19 sur le dialogue généré « Rencontre avec le forgeron itinérant » (19 répliques) :

| Constat | Preuve |
|---|---|
| Le graphe ne se lit pas : à la vue d'ensemble aucun texte n'est lisible ; zoomé à 200 %, la réplique s'arrête sur « carav… » et les réponses tiennent en « 4 RÉPONSES ». | `captures/avant-03`, `avant-04` |
| La lecture se fait ailleurs : dans le panneau de droite, une carte à la fois. | idem |
| « 67 NŒUDS » pour 19 répliques : les 48 nœuds de test s'ajoutent et chevauchent les cartes. | `avant-04`, JSON |
| 8 des 19 répliques ne sont **jamais atteintes** depuis l'ouverture, sans que rien ne le montre. | parcours du JSON |
| Trois sections pour un même objet ; le contexte GDD est **global**, d'où le bug du 2026-11-19 (une suite de Voknir générée avec le PNJ d'une autre scène, contourné par `resolveGraphGenerationDramatis`). | `avant-01`, `avant-02`, `CLAUDE.md` |
| Un même nœud s'édite à trois endroits via un formulaire tampon : `targetNode` écrasé, choix hérités, titre effacé. | `.claude/rules/graph_editor.md` |
| Trois routes sans lien visible ; la palette CTRL+K ouvre la liste au lieu du dialogue ; l'aide clavier annonce CTRL+E, mort, et des raccourcis du graphe faux. | inventaire du 2026-11-19 (correctif : PR à part) |
| **209 emplacements de suite** et **12 réponses vides**, invisibles tant qu'on ne parcourt pas le graphe nœud par nœud. | JSON (§ 6) |

## 3. Principes

1. **Un objet : la scène.** Tout ce qui est à l'écran appartient à la scène ouverte.
2. **Le texte d'abord.** Rien n'est tronqué au palier « écrire » au-delà d'une borne lisible ; un clic dans le texte y pose le curseur.
3. **La technique à un geste.** Puces mono, touche L pour la lentille technique, barre d'état. Jamais en travers de la lecture.
4. **L'IA est un geste, pas une page.** CTRL+↵ dans un emplacement, CTRL+K sur une sélection, lot depuis le fil. Coût estimé avant, engagé pendant, réel après, toujours au même endroit.
5. **Rien ne se perd.** Sauvegarde au fil de la saisie, versions consultables, annulation lisible, provenance du texte généré visible jusqu'à la retouche.
6. **Calme, mais soigné.** Le design system existant, plus un thème Papier, une mesure de lecture et des transitions de 100 à 240 ms.
7. **Clavier d'abord, raccourcis écrits à côté de l'action**, choisis pour ne pas heurter le navigateur sous Windows (§ 8).

## 4. Architecture de l'information

```
┌ En-tête 48 px : marque · fil d'Ariane · [ Rechercher, aller à, demander…  CTRL+K ] · compte
├ Classeur 252 px (repliable en rail)            ┌ Scène
│  scènes, état mono                             │  Fiche compacte (titre, PNJ, PJ, lieu, brief)
│  ─────────                                     │  Barre de vue : SCRIPT · GRAPHE · JOUER (même place dans les 3 vues)
│  Fiches du GDD · Profils d'auteur              │  Vue active
│  Usage et coûts · Réglages                     │
└ Barre d'état 28 px : ENREGISTRÉ · PROBLÈMES · CONTEXTE · TOKENS / RÉPLIQUE · MODÈLE · LOT (pendant un lot) ··· MOTS · LECTURE · ? RACCOURCIS
```

Le classeur et la fiche gardent le même état d'une vue à l'autre : changer de vue ne déplace rien sous le curseur.
Largeur du graphe à 1 440 px : **1 188 px** classeur ouvert, **1 384 px** classeur replié (contre ≈ 720 aujourd'hui).

## 5. Les écrans (boards de ce dossier)

| Board | Ce qu'il montre | Interactif |
|---|---|---|
| `Main` | **Script** : chemin suivi, sélecteur d'issue, fil, compteurs réels. Props `theme`, `mode`. | suivre, issue, A−/A+, Focus |
| `Fiche` | **Nouvelle scène** : fiche dépliée, mention `@` avec aperçu de fiche réelle du GDD, premier emplacement. | tons |
| `Generer` | **Générer dans le texte** : en direct, puis options `‹ 1/4 ›`, provenance, Garder / Réessayer / Variante / Rejeter. | états, options |
| `Lot` | **Générer en lot** : portée (réponse, réplique, niveau, scène), estimation (suites, tokens, coût), lot en cours, interrompu, terminé, revue en série. | états, portée |
| `Palette` | **CTRL+K** : scènes, répliques, fiches, commandes. | filtre, ↑↓ |
| `Reecrire` | **Réécrire une sélection** (story 20.13) : CTRL+K sur une plage du champ ou du texte rendu (réplique ou réponse, Script, carte, revue en série), carte « CTRL+K · consigne » et estimation en euros, trois propositions (‹ 1/3 ›), diff mot à mot dans le texte rendu, TAB accepte tout, CTRL+→ le changement suivant, ÉCHAP refuse ; une acceptation = une étape d'undo. Jamais invité, lecture seule ni téléphone. | oui |
| `Graphe` | **Graphe, palier écrire** : même enveloppe que Script, cartes 360 px, réplique bornée à 12 lignes, port par réponse, 4 issues colorées, lien lointain arrêté dans la gouttière droite sur « → TITRE DE LA CARTE » (bouton qui centre la cible). Props `lens`, `popover`. | sélection, lentille |
| `Technique` | **Lentille Technique** + éditeur de test ancré. | idem |
| `Paliers` | **Lire (≈ 60 %) et situer (≈ 30 %)** sur la vraie structure, répliques jamais atteintes encadrées. | — |
| `Carte` | **Anatomie d'une carte** en écriture (texte brut de la réplique entière, D4). | — |
| `Jouer` | **Jouer** : choix verrouillés expliqués, issue calculée (score contre difficulté, sans dé, § 15) puis forçable, état de la partie, retour d'un choix. | partie |
| `Problemes` | **Santé** : popover de la barre d'état, marques en place, relecture (à la demande) en marge. | ÉCHAP |
| `Contexte` | **Ce que le modèle saura** : tokens par section, budget AUTO, modèle, recherche des fiches utiles (15.4 : prop `etat` = repos, cours, resultat, raison, abrege, echec, inactif ; depuis le 2026-12-24, une fiche choisie envoie des passages, non des sections entières : `raison` les montre, `abrege` les remplace par COMPLET) ; fiches réglées par l'auteur (15.5 : `relance` = COMPLET sur le PNJ, GARDÉE, ÉCARTÉES, fiches ajoutées et parties ; `efface` = ce qui reste après « Effacer ») ; recherche à refaire (15.6 : `perime` = mention et raisons, passages disparus, fiche INTROUVABLE, marque « À REFAIRE » de la barre d'état ; les PNJ, le PJ et les tons ont chacun leur ligne de raison, comme BRIEF et LIEU). | chercher, interrompre, effacer ; ouvrir la raison d'une fiche choisie ; passer en complet, garder, écarter, remettre ; retirer une fiche introuvable |
| `Versions` | **Versions d'une réplique** : diff, restaurer sans rien perdre. **Versions de la scène** (story 10.5, prop `etat` du board : `scene`, `modifiee`, `nommer`, `restauree`, `lecture`, `vide`, `illisible`, `entree`) : liste, changements depuis, nommer, restaurer toute la scène. | restaurer |
| `Comparer` | **Comparer deux répliques** (story 12.2) : fenêtre à deux colonnes, une rangée par critère (titre, locuteur, réplique, mécaniques, chaque réponse au même rang), IDENTIQUE / DIFFÉRENT en marge, mots sans correspondant soulignés des deux côtés, aucune des deux présentée comme l'ancienne ; « Comparer avec… » et sa liste filtrée ; même contenu. Prop `etat` : `differences`, `liste`, `identique`, `entrees`. Lecture seule, jamais au téléphone ni pour l'invité. | états, filtre |
| `Etats` | **Les états qui comptent** : invité, erreur, budget atteint, conflit 409, chargement, classeur vide, deux PNJ. | — |
| `Discussion` | **Discuter d'une réplique avec l'IA** (stories 20.21, 20.22, A15) : « Pourquoi ? » dans la marge, tiroir de 380 px avec la génération d'origine en diff, le résumé de réflexion ou la mention de son absence, l'intention déclarée à la génération en tête quand elle existe (20.23, non dessinée sur le board), la limite de reconstruction, les échanges et leur coût, la limite de 40 messages ; question au GDD depuis CTRL+K. Props `theme`, `etat` (`conversation`, `premier`, `invite`, `lecture`, `budget`, `plein`, `erreur`, `sans-generation`, `palette`, `gdd`). | Pourquoi ?, envoyer (CTRL+↵), replier, CTRL+K, ÉCHAP |
| `Ambiance` | **Ambiance** (story 20.20, A16) : teinte du lieu sur les fonds, portraits en puce (28 px) et en marge (44 px), couvertures à l'accueil, réglage Pleine / Réduite / Aucune. Images dans `ambiance/`. Props `ecran` (`script`, `accueil`, `reglage`), `theme`, `niveau`, `teinte` (8 teintes). | fil d'Ariane → accueil, scène → Script, Réglages, thème, niveau |
| `Bibliotheque` | **Accueil** : scènes, état, reprise. | filtres |
| `Fiches` | **Fiches du GDD** (333, comptées sur disque), « utilisée dans », synchro Notion. | filtre |
| `Reglages` | **Réglages › Apparence** : thème, taille, mesure, densité, mouvement, sans Enregistrer. **Réglages › Sauvegardes** (story 10.3) : archives de la nuit, copie hors du serveur, récupération d'une scène, tous ses états. | oui |
| `Usage` | **Usage et coûts** (epic 13), prop `etat` : `durees` (story 13.1 : durée médiane et à 95 % par type d'action et par modèle, échecs et interruptions, historique trié par durée avec lien vers la réplique), `evolution` (story 13.2 : écarts avec la période d'avant, trois graphiques par jour à la place de celui du mois, export CSV), ses cas `evolution-sans-avant` (rien avant), `evolution-modeles` (plus de trois modèles : les trois plus chers et « Autres modèles »), `evolution-tableaux`, `evolution-telephone`, et `vide`. | — |
| `Aide` | **Aide** (story 11.2), prop `etat` : `guide` (sommaire du guide à droite, étapes, image, lien entre guides, « ‹ Retour à la scène »), `guide-entier` (« Premiers pas » complet, 1440 × 1560 : référence de ton des guides), `recherche`, `vide` (question à l'IA proposée à l'écrivain), `vide-invite`, `telephone` (375 px), `acces` (classeur, Réglages, palette, feuille des raccourcis, en-tête d'Usage). Prop `theme`. | — |
| `Comprendre` | **Comprendre sur place** (story 11.3), prop `etat` : `mecaniques` (« ? » à côté du libellé, définition dépliée sous le champ, lien vers la section de l'aide), `contexte` (Budget, Raisonnement, Optimiser ; une phrase par bloc de Réglages › Modèles et budget), `actions` (entrée inactive d'« Actions ▾ » avec sa raison, nom d'un bouton à icône), `erreurs` (cause et « Réessayer », export refusé avec « aller à »), `telephone` (375 px, cibles de 44 px). Prop `theme`. | — |
| `Exemple` | **Partir d'une scène d'exemple** (story 11.4), prop `etat` : `neuf` (Accueil sans scène, groupe EXEMPLE), `invite` (ni « Copier la scène » ni « Masquer »), `groupe` (sous les scènes), `dupliquer` (menu d'une scène), `ouverte` (bandeau LECTURE SEULE · SCÈNE D'EXEMPLE), `reglage` (Réglages › Apparence), `telephone`, `telephone-scene` (375 px). Prop `theme`. | — |
| `Papier`, `Focus` | Script en thème Papier, en mode Focus. | via Main |
| `Gestes` | **Petits gestes** : enregistrement, annulation, variantes, provenance, raccourcis, états vides, TAB, taille, mouvement. | oui |
| `Mobile` | **Téléphone** : Script et Jouer. | — |
| `Avant` | Même scène, avant et après. | — |

Chaque board dit en pied ce qui est un exemple (coûts, heures, textes générés fictifs).

## 6. Glossaire — états, comptes, monnaie

| Libellé | Sens |
|---|---|
| `SUITE À ÉCRIRE` | Réponse sans réplique suivante, `END` par défaut compris, et sans fin voulue. |
| `SUITE ÉCRITE` · `4 ISSUES · 4 ÉCRITES` | Réponse (ou test) dont la suite existe. |
| `■ FIN` | Fin voulue par l'auteur : métadonnée d'éditeur, retirée à l'export, exclue des comptes et des lots. |
| `4 ISSUES · À ÉCRIRE` | Réponse à test dont aucune des 4 issues n'a de suite. |
| `4 ISSUES · 2 ÉCRITES` | Réponse à test dont 2 issues sur 4 ont leur suite. |
| `▲ RÉPONSE VIDE` | Réponse sans texte (avertissement calculé). |
| `JAMAIS ATTEINTE` | Réplique sans chemin depuis l'ouverture (avertissement calculé). |
| `TEXTE REÇU SANS PLACE · n` | Texte généré dont la réponse a disparu ou mène ailleurs : lisible, copiable, gardé sur le poste jusqu'à « Écarter ». |
| `IGNORÉES n · raison` (tiroir Lot) | Suites du lot que la reprise n'écrit pas : réponse supprimée, suite déjà écrite ou en génération. |
| `EXCLUES n` (tiroir Lot) | Suites déjà en génération, ou reçues et pas encore posées : le lot ne les paie pas une seconde fois. |
| `À VALIDER` · `VALIDÉ` · `EN ÉCRITURE` | État éditeur de la réplique (`status`), ou carte où l'on tape. |

- **Emplacements de suite (209)** : une issue de test sans suite compte 1, une réponse sans suite compte 1 ; 25 des 209
  sont sous des réponses vides, 79 de plus sous les 8 répliques jamais atteintes. Restent **105** emplacements utiles (réponse
  écrite, réplique atteinte) : 4 sous l'ouverture, 84 au niveau 1, 17 au niveau 2 — ce que propose le tiroir Lot
  (`Lot`) avec ses deux filtres par défaut. Chaque filtre affiche ce qu'il retire **seul** (aperçu du serveur,
  `removed_empty` / `removed_unreached`) : « Exclure les répliques jamais atteintes » retire 84 emplacements, dont 5 sont
  aussi sous une réponse vide ; le tiroir ne recalcule rien.
- **Mots (3 887)** : suites de lettres ou chiffres (`/[\p{L}\p{N}_]+/gu`, pas `\w+` : en JavaScript `\w` ignore les
  lettres accentuées et « Uresaïr » compterait deux mots) dans les répliques et les réponses ; lecture = mots / 200
  par minute.
- **Monnaie** : une estimation est affichée en tokens et en **euros**, comme la renvoie `estimate-cost`
  (`estimated_cost_eur`), discussions comprises ; une dépense engagée ou réelle en **dollars**, comme le journal d'usage. La règle vient du design system (« dans la devise
  que le champ contient vraiment ») ; l'unifier demanderait un taux de change (§ 15, question 5). **Exception : le
  lot** (tiroir et segment LOT de la barre d'état) affiche estimation **et** dépense engagée en euros, toutes deux
  converties par le serveur avec le taux unique d'`estimate-cost` (`estimated_cost_eur`, `spent_cost_eur` du job) ;
  le front n'a aucun taux.

## 7. Composants

| Composant | Rôle | Remplace / réutilise |
|---|---|---|
| **AppShell** | En-tête, classeur, scène, barre d'état. | `Header`, `Dashboard` ; hors scène : `AppPageShell`, et `AppNavFooter` au pied de chaque colonne |
| **Classeur** | Scènes par collection, état mono, liens annexes ; rail. | `UnityDialogueList`, `DialogueCombobox` |
| **Fiche de scène** | Titre, distribution, brief avec `@`, tons, profil ; compacte en une ligne. | `GenerationPanel`, `SceneSelectionWidget`, `ContextSelector` |
| **Bloc de script** | Locuteur, réplique serif, didascalies, réponses avec puces et état. | `UnityDialogueEditor`, `GenerationOptionsComparison` |
| **Carte de réplique** | Même contenu en 360 px, réplique bornée (12 lignes, défilement interne une fois sélectionnée), réponses jamais coupées, ports par réponse et par issue. Une carte qui porte une réponse testée s'élargit de 140 px (500 px) : les 4 issues forment une colonne à droite du texte de la réponse, la première sur sa première ligne (écart voulu au board `Carte`, demande de l'auteur du 2026-12-17). | `DialogueNode` ; `TestNode` et `EndNode` deviennent des sorties |
| **Champ d'écriture** | Le `<textarea>` d'Epic 18 (D4) : à l'entrée dans une réplique, **toute la réplique** passe en texte brut avec ses `*…*` ; à la sortie elle redevient mise en forme. | Epic 18.5a–18.7 |
| **Emplacement à écrire** | Au bout de toute réponse sans suite : taper (c'est la réplique) ou Générer CTRL+↵, avec la consigne dans un champ distinct ; ligne « TRACE ▸ » dépliable pendant l'écriture. | `AIGenerationPanel`, `GenerationStreamingInline`, trace de raisonnement |
| **Tiroir Lot** | Portée, coût total, progression, reprise, revue en série. | jobs FR87/FR88, `BatchGenerateFromNodesModal` |
| **Puce mécanique** | Trait, test, respect, influence, fin ; clic sur une puce ou sur « + » (cible 24 px) → un popover d'édition ancré, unique pour la réponse. | `ChoiceEditor`, `AttributeSkillTestEditor`, `ConditionEditor`, `EffectEditor` |
| **Barre d'état** | Enregistrement, problèmes, contexte, tokens, modèle, mots, lot en cours. | `SaveStatusIndicator`, `GraphHealthBadge`, `EstimationBadge` |
| **Tiroir temporaire** | 380 px, ÉCHAP ferme : Contexte, Versions, Lot, Discussion. | colonne droite, `ContextDetail` |
| **Tiroir Discussion** | Discuter avec l'IA d'une réplique (« Pourquoi ? ») ou poser une question depuis la palette : génération d'origine en diff, résumé de réflexion, limite affichée, messages avec leur coût. Depuis 20.23, première section « INTENTION DÉCLARÉE À LA GÉNÉRATION », avant « CE QUI A ÉTÉ GÉNÉRÉ » et seulement si la génération en porte une (sinon rien) : libellé en mono capitales 10 px (`letter-spacing` 0,1em, texte secondaire), intention en 13,5 px (interligne 1,55, texte courant), section au même cadre que les autres (14 px × 20 px, filet bas) ; absente du board `Discussion`, qui précède la story. | nouveau ; back-end PR #103 (architecture A15) |
| **Ambiance** | Teinte de lieu sur les fonds, portraits en puce (28 px) et en marge (44 px), couvertures à l'accueil. | nouveau (architecture A16) |
| **Palette** | Recherche + commandes avec raccourcis. | `ScenePalette` (seule palette de l'app) |
| **Note de marge** | Relecture à la demande (qualité, slop, langue). | `GraphQualityLlmPanel`, `GraphAiSlopPanel` |

## 8. Interactions et raccourcis

| Geste | Effet | Note |
|---|---|---|
| Clic dans le texte | Curseur ; toute la réplique passe en texte brut ; sauvegarde au fil de la saisie | Epic 18 D1, D4 |
| Clic sur l'en-tête d'une carte | Sélection ; glisser = déplacer | zones `nodrag`/`nowheel` sur le texte |
| Clic sur le locuteur ou le titre (en-tête de la carte au palier « écrire », ou du bloc) | Curseur au point cliqué, champ d'une ligne ; ↵ ou ÉCHAP sort ; un glisser parti de là déplace toujours la carte | Epic 18.7 |
| ↓ / ↑, puis ↵, dans le champ du locuteur | Prend une suggestion de la fiche (PNJ puis PJ, sans casse, accents ni apostrophes) ; sans flèche, ↵ garde ce qui est tapé | rien n'est présélectionné |
| ÉCHAP | Sort du texte / ferme le popover ou tiroir le plus proche, puis le Focus | `stopPropagation` (Epic 18 D2) |
| Carte au clavier (Graphe) | La carte est **un seul arrêt de TAB** (widget composite, Epic 18 D5). ENTRÉE ou ESPACE : la carte seule sélectionnée, réplique ouverte, curseur en fin (invité : sélection seule) ; sous 75 %, la vue passe à 100 % centrée sur la carte. Recevoir le focus ne change rien (WCAG 3.2.1) | Epic 18.9 |
| TAB / MAJ+TAB entre cartes (Graphe) | Les cartes forment un seul bloc dans l'ordre de TAB de la page. Dedans, **ordre du flux** : rang = distance la plus courte depuis l'ouverture (une carte détachée compte depuis sa racine), puis de haut en bas (« De gauche à droite ») ou de gauche à droite (« De haut en bas »), puis id. Une carte atteinte pas entière dans la vue y est centrée, zoom inchangé ; recevoir le focus ne sélectionne rien. Après la dernière carte (avant la première), le focus sort vers l'élément voisin de la page. Entrée au clavier depuis la page : la dernière carte focalisée, sinon la sélectionnée, sinon l'ouverture (en avançant) ou la dernière du flux ; un clic ne redirige jamais. Liens et « → TITRE » hors de l'ordre de TAB, toujours cliquables. Si aucune carte ne touche la vue, TAB passe le canvas (AJUSTER ou ALT+2 y ramènent) | Epic 18.9 lot B |
| TAB / MAJ+TAB dans une carte | Chaîne : locuteur → titre → réplique → réponse 1 (puis ses boutons ×, ■ FIN) → … → « + Réponse ». Un champ atteint s'ouvre curseur en fin, un bouton prend le focus ; après « + Réponse », TAB va à la carte suivante du flux (pas de piège) ; MAJ+TAB avant le locuteur revient à la carte. Lectures et boutons de la carte hors de l'ordre de TAB (`tabIndex=-1`), toujours cliquables | Epic 18.9 |
| ÉCHAP dans une carte | Dans la chaîne (champ ou bouton) : sortie, focus sur la carte, qui reste sélectionnée ; sur la carte : désélection, le focus reste | Epic 18.9 |
| ENTRÉE dans un champ | Réplique et réponses : retour à la ligne. Locuteur et titre : sortie (vers la carte dans le graphe) | Epic 18.7, 18.9 |
| ESPACE sur une lecture focalisée | Ouvre le champ, comme ENTRÉE (carte et Script) | Epic 18.9 |
| Création à la main (barre, menu du fond, glisser d'un port vers le vide, « Nœud vide ») | Carte seule sélectionnée, curseur dans la réplique, aucune frappe perdue ; le panneau n'entre jamais en édition en scène | Epic 18.9 |
| ÉCHAP sur une génération | Pendant : interrompre ; après : replier les options sans les rejeter | « Rejeter » est un bouton |
| ↵ sur des options | Garder la courante | CTRL+Z retire tout |
| ← / → sur des options | Option précédente / suivante, hors d'un champ | dès deux options ; Script et carte |
| CTRL+→ (diff de réécriture) | Accepter le changement suivant (« CTRL+→ CHANGEMENT SUIVANT ») ; au dernier, la proposition est acceptée. Toute la session tient en une étape d'undo | TAB accepte tout ; 20.13 |
| CTRL+MAJ+↵ | Générer en lot (tiroir Lot, écrivain, hors téléphone) ; dans le tiroir, CTRL+↵ lance (ou reprend) | board `Lot`, 20.12 lot B |
| CTRL+CLIC (Script, Jouer) | Ouvrir dans le graphe / le script | boards `Main`, `Jouer` |
| CTRL+↵ | Générer la suite dans l'emplacement actif | repris de la page Générer, retirée en 20.11 lot D |
| CTRL+K | Palette ; sur une sélection non vide d'une réplique ou d'une réponse (champ ouvert ou texte rendu) : carte de consigne de réécriture. Pendant une proposition, TAB, CTRL+→ et ÉCHAP lui appartiennent, avant le Script, la revue et le graphe ; juste après, CTRL+Z défait l'acceptation (ou réaffiche la proposition refusée) | surchargeable par la page (usage courant : Linear, Slack) ; 20.13 |
| ALT+1 / 2 / 3 | Vue Script / Graphe / Jouer | **pas CTRL+1–3** : CTRL+1–9 changent d'onglet dans les navigateurs |
| CTRL+\ | Mode Focus | `components/scene/shell/useSceneFocus.ts` (20.16) |
| L | Lentille Technique, hors champ de texte | **pas ALT** : sous Windows, ALT relâché seul donne la main aux menus du navigateur (barre de menus de Firefox, menu de Chrome et d'Edge) |
| TAB (vue Script) | Suite vide suivante (aucun contrôle focalisé), chemin le plus court ; « k / N », N = suites atteignables depuis l'ouverture (125 sur 209 pour le forgeron) ; MAJ+TAB : la précédente ; flèches : réponses et issues. Dans un champ ouvert ou sur un bouton du bloc, TAB suit la chaîne du bloc (même ordre que la carte) ; au-delà de ses bouts, il reprend ce sens | en Graphe, TAB va de carte en carte dans l'ordre du flux (Epic 14.1, absorbée : 18.9 lot B) |
| CTRL+Z / CTRL+Y | Annuler / rétablir, frappes regroupées | Epic 18.4 |
| CTRL+J · CTRL+, | Aller à une réplique (Graphe et Script ; le Script reste ouvert si elle est sur le chemin lu) · Réglages | existent |
| ALT+N | Nouvelle scène : curseur dans le titre, texte sélectionné | **pas CTRL+N** (nouvelle fenêtre, non interceptable) |
| ? | Aide clavier cherchable, générée depuis la table des raccourcis | corrige l'aide actuelle |
| Jouer : 1–9, RETOUR ARRIÈRE, R | Choisir, revenir d'un choix, rejouer | existe dans l'aperçu de scénario |
| Revue en série : J / K, G, R, TAB, ÉCHAP | Suivante / précédente (bornées), garder, rejeter, à valider suivante (MAJ+TAB : la précédente, en boucle), revenir au Script ; hors champ de texte, sans CTRL / ALT. Dans le Script, tant qu'une réplique du lot est À VALIDER, TAB va à la suivante dans l'ordre du lot (« TAB · À VALIDER SUIVANTE ») | 20.12 lot C. Réécrire (20.13) : bouton « Réécrire CTRL+K » après Rejeter, ou CTRL+K ; la sélection de la réplique ou d'une réponse courante, sinon toute la réplique ; G, R, J, K, TAB et ÉCHAP n'agissent pas pendant la réécriture |

⚠ Chaque raccourci est à vérifier dans Chrome, Edge et Firefox en onglet, et en PWA installée (critère de la story 20.14).

## 9. Qualité de vie

Sources : [`research/ux-refonte-scene-2026-11-19.md`](../../../_bmad-output/initiative-dialoguegenerator/research/ux-refonte-scene-2026-11-19.md).

- **Thème Papier** en plus de Nuit, et « suivre le système » (NN/g).
- **Mesure bornée** (640 px ≈ 75 caractères ; 64 / 72 / 80) et **taille des répliques** 16–24 px ; la **densité** agit aussi sur les métadonnées.
- **Mode Focus** coupé dès qu'on sélectionne (iA Writer).
- **Fil du chemin** et compteurs ; **TAB → suite vide suivante** (Cursor, Copilot).
- **Générer en lot** puis **revoir en série** (J/K) : l'arbre exponentiel ne se remplit pas une suite à la fois.
- **Variantes `‹ 2/3 ›`** sans perdre l'original (Final Draft) ; **provenance** teintée jusqu'à la retouche (iA, Sudowrite).
- **Accepter mot à mot**, **refuser sans friction**, **Réessayer** (Cursor, Notion AI).
- **Rejouer d'ici / revenir d'un choix** (inklewriter, Arcweave, Inky).
- **Versions** par réplique et **versions de la scène** (« fiche de scène ▾ », « Actions ▾ », palette) ; **toast d'annulation** après toute suppression ; **états vides qui parlent**.
- **Mouvement** : 100 / 160 / 240 ms, sortie plus courte, rien sous `prefers-reduced-motion` (NN/g, WCAG C39).

## 10. Tokens

Les valeurs vivent dans `frontend/src/theme/tokenValues.ts`. **Nuit** : inchangé, sauf les gris passés au-dessus de
4,5:1 et les bords de champ au-dessus de 3:1 (story 14.3), contrastes sur `#17171b` :

| Rôle (Nuit) | Valeur | Contraste |
|---|---|---|
| secondaire · atténué · étiquette | `#9a9aa4` · `#9696a1` · `#92929d` | 6,4 · 6,1 · 5,8:1 |
| contour de champ, listes et champs des panneaux compris | `#6a6a78` | 3,4:1 |
| en-tête de carte sélectionnée | `#173250` (étiquette et atténué y deviennent secondaire) | — |

**Papier**, contrastes calculés sur `#f5f2ea` :

| Rôle | Valeur | Contraste |
|---|---|---|
| fond · champ/carte · relief | `#f5f2ea` · `#fbfaf6` · `#ebe6da` | — |
| texte fort · corps · réplique | `#1b1916` · `#2c2924` · `#1f1c18` | 15,7 · 13,0 · 15,2:1 |
| secondaire · atténué · étiquette | `#5c574d` · `#625d53` · `#6b665b` | 6,4 · 5,9 · 5,1:1 |
| accent / bouton plein | `#2f5bd3` (texte blanc 5,9:1) | 5,3:1 |
| validé · à valider · erreur | `#1d7a44` · `#9a5b06` · `#b83232` | 4,8 · 4,9 · 5,3:1 |
| contour de champ | `#8a8477` | 3,3:1 |
| anneau de focus | `#2f5bd3` (Nuit : `#8fb0ff`, token `focus.ring`) | 5,3 · 5,6 · 4,7:1 |

⚠ Sur le fond relief `#ebe6da`, validé et à valider tombent à 4,3:1 : n'y poser que du texte fort, corps ou secondaire.
« RÉUSSITE » sur l'en-tête d'une carte y prend `state.okOnHeader`, `#1a6f3e` (5,0:1) ; « À VALIDER », `PENDING_ON_HEADER_COLOR`
(`outcomeColors.ts`, l'orange foncé de 10 % vers le texte fort : 4,95:1, carte sélectionnée 4,88:1).

**Contraste élevé** (story 14.3, board `Reglages`) : réglage Normal / Élevé / Suivre le système (défaut), pour les deux
thèmes. Mêmes fonds, sauf l'en-tête sélectionné de Nuit (`#142a45`) ; texte ≥ 7:1, bords de champ, de carte et de
bouton ≥ 4,5:1. Écarts partiels dans `nightHighTokens` et `paperHighTokens` :

| Rôle | Nuit élevé | Papier élevé |
|---|---|---|
| texte fort · corps · réplique | `#ffffff` · `#ececf2` · `#fbfaf5` (17,9 · 15,2 · 17,1:1) | `#000000` · `#1b1916` · `#0f0d0b` (18,8 · 15,7 · 17,3:1) |
| secondaire · atténué · étiquette | `#cacad4` · `#c4c4cf` · `#bebeca` (11,0 · 10,3 · 9,7:1) | `#3a362f` · `#403c34` · `#46423a` (10,7 · 9,8 · 8,9:1) |
| accent · bouton plein | `#b9cfff` · `#a9c3ff` sous `#0c0c10` (11,4 · 11,1:1) | `#1b3a8f` · `#1f3f9a` sous blanc (9,2 · 9,4:1) |
| validé · à valider · erreur | `#6fdc9a` · `#ffc45c` · `#ffb0b0` (10,5 · 11,3 · 10,3:1) | `#0f4f2a` · `#643a02` · `#861c1c` (8,6 · 8,7 · 8,5:1) |
| bords | `#9a9aa8` (6,4:1) | `#69645a` (5,3:1) |
| anneau de focus | `#d3e0ff` (13,5:1) | `#1f3f9a` (8,4:1) |

Les filets qui séparent deux rangées restent plus légers : ils ne bordent aucun contrôle.

**Couleurs forcées** (thèmes de contraste de Windows) : le système choisit les couleurs. Liens du graphe, ports et
pastilles passent à celle du texte ; une sélection et le focus prennent un contour (`publishTokens.ts`).

**Jouer** : une réplique passée pâlit par ses couleurs, jamais par une opacité (`text.past`, `text.pastAnswer`) : 7,3:1
en Nuit, 6,5:1 en Papier, ses étiquettes à 5,8 et 5,1:1.

**Anneau de focus** (story 18.9, absorbe 14.2) : `outline` 2 px, décalé de 2 px, en `:focus-visible` seulement, jamais
au clic de souris ; sur la carte, ses lectures, ses champs ouverts au clavier et ses boutons, et dans le bloc du Script.
Nuit : `#8fb0ff`, 8,9:1 sur le canvas, 7,7:1 sur une carte, 6,1:1 sur un en-tête de carte sélectionnée (≥ 3:1,
WCAG 1.4.11). Papier (story 20.16) : la valeur du tableau ci-dessus.

**Mode Focus** : les blocs hors focus passent à l'opacité 0,5. La réplique atténuée garde 4,7:1 et le corps 4,2:1.
Didascalies et puces atténuées descendent à 2,6:1, **volontairement** : elles ne se lisent pas pendant le premier
jet, et un clic ou une sélection rend la pleine opacité. Au contraste élevé, rien n'est atténué.

**Locuteur** : un point de couleur par personnage (Grish : `#5fb8ac` Nuit, `#1f7a72` Papier), jamais sur le texte.

## 11. Accessibilité

- Texte ≥ 4,5:1 et bords de champ ≥ 3:1 dans les deux thèmes, sauf l'atténuation du Focus décrite au § 10 ; au contraste
  élevé, texte ≥ 7:1 et bords ≥ 4,5:1, sans exception. Contrôles inactifs exemptés (WCAG 1.4.3). Tenu par
  `nightContrast`, `paperContrast` et `highContrast.test.ts`, et mesuré à l'écran par `e2e/scene-contrast.spec.ts`.
- **Plancher typographique** : aucun texte sous 10 px ; les puces cliquables en 10,5 px.
- **Cibles** : ≥ 24 px partout (WCAG 2.5.8), ≥ 44 px sous 1024 px et dans les barres d'outils ; les puces cliquables du graphe font 24 px.
- Tout au clavier ; une carte du graphe est un widget composite (Epic 18 D5) ; palette et tiroirs piègent le focus puis le rendent.
- Un état n'est jamais porté par la couleur seule (libellé mono à côté).

## 12. Responsive

| Largeur | Comportement |
|---|---|
| ≥ 1280 px | Classeur ouvert, fil visible. |
| 1024–1280 px | Classeur en rail, fil replié dans la barre de vue. |
| 768–1024 px | Classeur en tiroir, Script pleine largeur, graphe éditable au toucher (Epic 18.10). |
| < 768 px | Script et Jouer (`Mobile`) ; graphe en lecture ; barre d'état réduite. |

**Téléphone, écarts au board `Mobile` (20.18 lot A).** Trois écarts voulus, pour ne perdre aucune fonction :
la recherche reste dans l'en-tête, entre le titre et ⋯ (le board n'a que ‹, titre et ⋯) ; une seconde rangée de
44 px, défilable, garde ↶ ↷, « Actions ▾ », les outils de la vue et ÉDITER sous la grille des onglets ; la barre
d'état garde santé, modèle (en points de suspension) et « ? ». La fiche de scène repliée est le bandeau de 44 px du
board ; quand elle attend une vérification, « 2 à vérifier ▾ » y remplace « fiche de scène ▾ ». Au téléphone,
le graphe se lit seulement : tout geste « écrire » qui y mènerait (« Nouvelle réplique », « Générer une réplique », CTRL+G, « écrire » de
Santé hors Script) reste dans le Script ou ne s'offre pas.

**Au doigt (20.18 lot B, pointeur grossier, à toute largeur).** Un appui long sur le texte d'une réplique ou d'une
réponse (rendu ou champ) sélectionne le texte, sans menu de la carte ; un champ ouvert au toucher porte « Terminé »
(44 px, la sortie sans ÉCHAP) et reste au-dessus du clavier logiciel (le Script défile, le graphe se décale, du seul
dépassement). Carte et bloc du Script passent en densité tactile : × visible sans survol, « ■ Fin », puces, « + » et
« + Réponse » à 44 px, 8 px entre eux ; à la souris, rien ne change. La barre de vue, la barre d'état et le rail de
Jouer font 44 px au doigt et, à la souris aussi, sous 1024 px (§ 11). Au téléphone, le fil d'Ariane de la rangée de
commandes garde 64 px au moins, la rangée défile au-delà.

## 13. Rien ne se perd : où va chaque fonction actuelle

La colonne « Story » dit qui livre le déplacement ; « Test e2e » se coche (☐ → ☑, avec le nom de la spec) quand un
parcours le prouve. Le panneau de droite, l'onglet Éditer et la
section Graphe de `/` sont supprimés, réglage « Ancien éditeur » compris.

| Aujourd'hui | Demain | Story | Test e2e |
|---|---|---|---|
| Page Générer (scène, brief, onglets Brief/Flags/Templates, réglages LLM) | Fiche de scène ; flags dans « fiche de scène ▾ › Flags de la scène » ; templates par « fiche de scène ▾ › Appliquer un template… » ; profil d'auteur (voix d'écriture) dans la fiche ; modèle et raisonnement dans la barre d'état et le tiroir Contexte ; règles du jeu, prompt système, nombre de réponses (libre ou plafonné) et longueur maximale dans Réglages › Modèles et budget › Génération des scènes, lus par suite, test, lot, régénération, estimation et expand-tree ; région et sous-lieu : le lieu de la fiche, rangé en région + sous-lieu par le serveur ; voix et templates dans Profils d'auteur. La page est retirée en 20.11 lot D : `/` sans section mène au Script de la scène chargée, sinon à l'Accueil ; le tirage au hasard de la distribution et du lieu (ALT+S) part avec elle | 20.4, 20.5, 20.25, 20.27, 20.11 | ☑ 20.11 lot D : templates (`templates-*.spec.ts`, Profils d'auteur et « fiche de scène ▾ »), modèle (`multi-provider-llm.spec.ts`, Réglages), redirection de `/` (`scene-old-links.spec.ts`) |
| « Sauvegarder ce brief comme template » | « fiche de scène ▾ › Enregistrer comme template » (distribution, lieu, brief, fiches liées) ; « Appliquer un template… » les remplace | 20.4 | ☐ |
| Colonne Contexte GDD | Fiche (PNJ, PJ, `@`), tiroir Contexte (fiches liées : retirer, COMPLET / EXTRAIT, « + Ajouter une fiche @ », BUDGET de la fiche ; « Règles de contexte » en fenêtre), écran Fiches du GDD ; règles de contexte aussi dans Réglages › Notion et GDD | 20.4, 20.25, 20.27 | ☐ (tiroir : ☑ `scene-context-drawer.spec.ts` ; écran Fiches du GDD : ☑ `gdd-fiches.spec.ts`) |
| Colonne droite (Prompt, Dialogue, Détails, Trace) | Tiroir Contexte (« Voir le prompt complet › » : prompt de la prochaine suite, construit comme la génération par `POST /graph/prompt-preview`), emplacement à écrire (en direct + « TRACE ▸ »), aperçu de fiche, Versions | 20.25, 20.11, 20.17 | ☑ (tiroir : ☑ `scene-context-drawer.spec.ts` ; emplacement à écrire livré en 20.11 lot B — consigne, en direct, « TRACE ▸ », interrompre — ☑ `graph-test-node-generation-4results.spec.ts` ; en direct, « TRACE ▸ », Interrompre et ÉCHAP : ☑ `write-slot-streaming.spec.ts` ; colonne retirée avec la page Générer en 20.11 lot D ; Versions de la réplique — pastille « VERSIONS · n », tiroir, diff, Restaurer, journal relu après rechargement : ☑ `scene-versions.spec.ts`, 20.17) |
| Options ×N, comparaison Liste / Côte à côte | `‹ 1/4 ›` dans l'emplacement + « comparer les 4 côte à côte » (vue 2b conservée) | 20.11 | ☑ lot C : « OPTION n SUR N » au Script, « ‹ n/N › » sur la carte (dès deux options), 4 au plus, côte à côte en dialogue (`writeSlotStore.options.test.ts`, `ScriptView.test.tsx` ; e2e : `graph-node-accept-reject.spec.ts`) |
| Lire deux répliques l'une contre l'autre (rien : aller-retour entre deux cartes) | « Comparer » de la barre de sélection (exactement deux répliques), « Comparer avec… » du menu de la carte, de l'en-tête du bloc du Script et de la palette | 12.2 | ☑ `scene-compare.spec.ts` |
| Section Éditer (liste, métadonnées, partage, permissions, suppression) | Classeur ; Script ; titre dans la fiche ; « fiche de scène ▾ » (métadonnées, partage, permissions, supprimer). `/?section=edition[&dialogue=X]` mène au Script de X (sinon à l'Accueil), sans entrée d'historique | 20.4, 20.5, 20.15 | ☑ (section redirigée : ☑ `scene-old-links.spec.ts` ; un arbre d'essai A/B se lit dans la fenêtre de l'essai, « Garder comme scène » en fait une scène : ☑ `templates-ab-test.spec.ts`) |
| Titre et locuteur d'un nœud | En-tête du bloc et de la carte, éditables (Epic 18.7) ; une réplique générée arrive avec un titre de 3 à 5 mots | 18.7 | ☑ `scene-graph.spec.ts`, `scene-script.spec.ts` |
| Graphe : inspecteur 5 onglets, panneaux flottants | Plus d'inspecteur nulle part ; `/?section=graph[&dialogue=X]` mène à la vue Graphe de X (sinon à l'Accueil). Nœud → la carte (la réplique et le texte des réponses s'écrivent dans la carte et dans le bloc du Script, où « + Réponse » ajoute une réponse et le bouton de 24 px au survol la supprime, toast « Annuler » en bas de la surface d'écriture (20.10) ; supprimer une réplique (menu de la carte, Suppr, Retour arrière, sélection multiple) ne pose plus de question non plus : une étape d'undo, toast « Réplique supprimée · Annuler CTRL+Z » de 6 s avec barre de décompte (20.18 lot C)) ; Santé → barre d'état ; Qualité, Slop → relecture en marge ; Coût → « Actions ▾ » (en scène, « Qualités ▾ » et le badge de santé ouvrent « Note de qualité », « Tics d'écriture IA », « Coût de chaque réplique générée » et « Vérifier l'export Unity » en panneaux flottants) ; simulation, règles de contexte, systèmes de jeu : fenêtres ponctuelles ouvertes depuis « Actions ▾ » (« Règles de contexte », même éditeur que le tiroir Contexte, ajoutée en 20.15) | 20.7, 18.5b, 18.6, 20.9, 20.14, 20.5, 20.15 | ☑ (« Actions ▾ » vers « Vérifier les chemins », Systèmes de jeu et Règles de contexte : ☑ `scene-actions-menu.spec.ts` ; nouveau nœud, suite et réponse reliées depuis leur port, influence par le popover, « Dupliquer » du menu de carte, glisser de l'en-tête, parcours complet jusqu'à l'export Unity : ☑ `graph-manual-node.spec.ts`, `graph-suite-link.spec.ts`, `documents-layout-adr008.spec.ts`, `graph-authoring-journey.spec.ts` ; cartes, chrome du Graphe, cadre « jamais atteintes », chemin Script ↔ Graphe, `/graph-editor` redirigé vers la scène, réplique et réponse écrites dans la carte : ☑ `scene-graph.spec.ts` ; réplique et réponse écrites dans le bloc : ☑ `scene-script.spec.ts` ; ajouter ou supprimer une réponse, carte et bloc : ☑ `scene-graph.spec.ts`, `scene-script.spec.ts` ; supprimer une réplique sans question, toast « Annuler » de 6 s puis Suppr, relu par GET : ☑ `scene-graph.spec.ts`, `useNodeRemovalToast.test.ts`) |
| Nœud de test, nœud Fin | Sorties de la réponse (4 issues ; « 4 ISSUES · À ÉCRIRE » ouvre l'emplacement de groupe : consigne commune, un job par issue vide, chaque issue arrive dans son emplacement (20.11 lot D) ; « À ÉCRIRE » d'une ligne sur cette issue seule) ; puce ■ FIN d'une réponse terminée exprès, posée par « ■ Fin » au survol, retirée d'un clic (20.8 lot B) | 20.8 | ☑ `graph-4-test-results.spec.ts`, `graph-test-node-generation-4results.spec.ts` (issue seule, groupe des 4 issues et refus 429 compris) ; ■ FIN : Vitest `TextCardNode`, `ScriptView`, `graphStore.intendedEnd` |
| Sélection multiple, opérations par lot, génération de lot | Lasso du graphe + barre de lot actuelle ; tiroir Lot (`Lot`) : portées, estimation en euros, suivi, reprise, heure d'arrêt (« Interrompu par l'auteur à 11:24. ») | 20.12, 18.11 | ☑ tiroir, lancement et arrivées À VALIDER : `scene-lot.spec.ts` ; lasso et barre de lot : ☐ (18.11) |
| Accepter / Rejeter / Régénérer, historique, Voir le prompt | Pied de carte « à valider », revue en série, Versions, Contexte | 20.7, 20.12, 20.17, 20.25 | ☐ (revue en série J / K / TAB, correction au clic, G, R, « REVUE TERMINÉE », relue par GET : ☑ `scene-lot.spec.ts` ; pied de carte « Garder » : ☑ `scene-graph.spec.ts` ; Garder / Rejeter / Régénérer en variante sur place, Script et carte : ☑ 20.11 lot C ; « Régénérer » du menu de la carte, interrompu et mené à son terme : ☑ `graph-node-accept-reject.spec.ts` ; historique des générations, régénérations et retouches dans le tiroir Versions : ☑ `scene-versions.spec.ts`, 20.17) |
| Tags de nœud, badge GDD↑, COND. | Lentille Technique (L hors champ, ou bascule TEXTE · TECHNIQUE, gardée au rechargement) : au palier « écrire », rangée mono id · tag · GDD↑ · COND., réplique sur 2 lignes sans mise en forme, réponses sur une ligne avec puces « Cond. » et « Effets », pied ENTRÉE / POSE qui ouvre le popover « Mécaniques de la réplique » (condition d'entrée, flag posé en majuscules) ; aux paliers « lire » et « situer », la carte reste en vue texte (20.9 lot B) | 20.9 | ☑ Vitest `TextCardNode.technique.test.tsx` (tag, GDD↑, COND., puces « Cond. » / « Effets », chaîne) ; `scene-graph.spec.ts` (L, id, ENTRÉE, flag posé par POSE relu par GET) |
| Mécaniques d'une réponse dans `ChoiceEditor` du panneau (test, trait requis, respect, influence, condition, effets) | Puces de la réponse et « + » au bout de la rangée, sur la carte et dans le bloc du Script : popover ancré « Mécaniques de la réponse », un seul dans l'app, éditeurs du panneau réutilisés, écrit au fil de la saisie ; un test posé sur une réponse suivie fait de sa suite l'issue « Réussite » ; « ■ FIN » se retire d'un clic, sans popover (20.9 lot A). Mécaniques de la réplique (condition d'entrée, flag posé) : popover « Mécaniques de la réplique » de la lentille Technique (20.9 lot B) | 20.9 | ☑ `scene-graph.spec.ts` (réponse et réplique), `scene-script.spec.ts` (réponse) |
| Export PNG/SVG, export Unity, filtres, CTRL+J, carte | « Actions ▾ » dans la barre de vue des trois vues, et palette ; inchangés | 20.5, 20.1 | ☐ (palette : ☑ `scene-palette.spec.ts`, spec `spec-20-25c-palette-ctrl-k.md`) |
| Aperçu de scénario (P) | Vue Jouer : P, l'onglet JOUER et « Jouer » de Qualités ▾ y mènent ; la surimpression plein écran est retirée ; rail de l'état (effort, réputation, flags compteur et énumération, issue imposée, visibilité, limites, historique effaçable, couverture), J et G ; téléphone sans rail, choix en bas | 20.24 | ☑ `scene-play.spec.ts` (lots A, B, C, 375 px) |
| `/usage`, Profils d'auteur | `/usage` : redessiné par l'epic 13 (board `Usage`), dans la coque commune depuis le 2026-12-31 (colonne des parties de la page, CTRL+K, barre d'état ; écart au board : titre en serif, comme les autres écrans) ; Profils d'auteur : `/profils?section=voix\|templates`, dans la coque des Réglages (20.27 lot B) ; Profils d'auteur sans board : Voix (20.27 lot B) et Templates (2026-12-31) partagent la même liste à filets et son détail | 20.5, 20.27 | ☑ `/usage` (`e2e/usage-durations.spec.ts`, `e2e/usage-evolution.spec.ts`) · ☑ Profils d'auteur |
| Liste des dialogues : collections, export et validation par lot, journal d'export, filtres date et auteur | Accueil (`/unity-dialogues` y redirige) : recherche, Collection, Personnage, « Plus ▾ » (date, auteur), puces ÉTAT et Tri dans la barre « Filtrer et trier » (lot B) ; case dans la marge de chaque ligne, barre « n SÉLECTIONNÉES » (Tout sélectionner, Vérifier l'export Unity, Aperçu de l'export, Exporter, Ajouter à une collection ▾, Désélectionner), « Exports ▾ » à gauche de « Nouvelle scène » (journal, options de téléchargement), « Nouvelle collection… », « Modifier » et « Supprimer » dans le menu Collection, menu d'une scène au clic droit ou par « ⋯ » (lot C) ; invité : ni case, ni collection, ni export | 20.26 | ☑ `scene-home.spec.ts` (recherche et filtres, redirection, collection créée avec deux scènes cochées, filtrée, supprimée), `unity-dialogues-crud.spec.ts` (lister, ouvrir, supprimer depuis l'Accueil) ; lots, aperçu, journal d'export, menu d'une scène : Vitest `SceneHome.test.tsx` |
| Colonne Contexte (suggestions, pertinence, usage, comparaison, optimisation) et aperçu jouable (réglage de la partie, choix testés), hors maquette | Gardés : tiroir Contexte (suggestions et OPTIMISER sur la fiche de scène ; pertinence, usage et comparaison de la réplique sélectionnée), écran Fiches, vue Jouer ; la colonne du contexte global part avec la page Générer (20.11 lot D) | 20.25, 20.24 | ☐ |
| Recherche des fiches utiles à la scène (`POST /context/select-context`, sans écran avant 15.4) | Tiroir Contexte, « RECHERCHE DANS LE GDD » (écrivain, jamais au téléphone) : coût au plus, durée, interrompre, raison et passages envoyés de chaque fiche choisie, refaire, effacer ; jointe à toutes les générations de la scène | 15.4 | ☑ `scene-context-search.spec.ts` (recherche, prompt, export sans elle, rechargement, effacement, scène changée, interruption) |
| Fiches choisies par une recherche et GDD synchronisé depuis (rien ne le disait) | Tiroir Contexte : « ▲ RECHERCHE À REFAIRE » et ses raisons (brief, PNJ, PJ, lieu, tons, fiche introuvable) à la place du bilan ; ligne INTROUVABLE avec « retirer » ; « Les passages choisis n’existent plus : extrait habituel envoyé. » ; « ▲ À REFAIRE » dans CONTEXTE de la barre d'état. La recherche reste envoyée, seul l'auteur relance ; lecteur : lignes sans mention | 15.6 | ☑ `scene-search-journey.spec.ts` (chercher, garder, écarter, générer, recharger, changer le brief, relancer ; fiche et passages disparus) |
| Retour à un état précédent de la scène (rien : une réplique supprimée était perdue au rechargement) | Tiroir « Versions de la scène » (« fiche de scène ▾ », « Actions ▾ », palette) : liste par jour, changements depuis, « Nommer… », « Restaurer cette version » en une étape annulable ; lecteur : lecture seule ; jamais au téléphone ni pour l'invité | 10.5 | ☑ `scene-history.spec.ts` (suppression, rechargement, nom, restauration, annulation, renommage, lot, restauration pendant un lot) |
| Scène supprimée par erreur, ou disque du serveur perdu (rien : aucune sauvegarde) | Réglages › Sauvegardes : une archive de toutes les scènes par nuit, « Sauvegarder maintenant », téléchargement, « Récupérer une scène » (absente : elle revient à l'Accueil de son propriétaire ; présente : une version de plus), copie dans un dépôt Git privé ; absente pour l'invité | 10.3 | ☑ `scene-backup.spec.ts` (suppression, récupération avec fiche et versions, Accueil sans rechargement, scène présente intacte, 375 px) |
| Options, Admin | Réglages `/reglages` (navigation gauche : Apparence, Modèles et budget, Notion et GDD, Raccourcis, Compte) ; tout s'enregistre seul, la modale Options est retirée. Admin (`/admin`) : même coque depuis le 2026-12-31, ses quatre onglets en sections de la colonne (`/admin?tab=` inchangé) ; `/login` aussi, sans colonne | 20.27, 20.16 | ☑ `settings.spec.ts` (CTRL+, depuis une scène, quotas, modèle, règles du jeu relus par GET) · `scene-appearance.spec.ts` (Papier choisi dans Apparence, enregistré au compte, relu au rechargement) |
| Mode écriture (CTRL+\) | Mode Focus (même raccourci, aussi le bouton « Focus » de la barre de vue du Script) : classeur, fiche et fil masqués, en-tête à 0,4, barre d'état réduite, blocs hors focus à 0,5 ; ÉCHAP en sort quand rien d'autre ne le prend | 20.16 | ☑ `scene-appearance.spec.ts` (A+ du Script, CTRL+\, ÉCHAP dans un champ garde le Focus, un second en sort) |
| Aide de l'app (page `/aide` sans menu qui y mène, sans recherche ; guides en partie faux) | « Aide » sur chaque écran : pied commun du classeur et des colonnes (`AppNavFooter` : Réglages, Profils, Fiches, Usage, Administration, Aide), « ? » du classeur replié, « Autres écrans » sous 1024 px, « Ouvrir l'aide » de la palette (CTRL+K), de « ? RACCOURCIS » (aussi en mode Focus) et de Réglages › Raccourcis ; page cherchable, « ‹ Retour à la scène » dans la vue quittée ; onze guides relus sur l'app, dont « Premiers pas » ; téléphone : lecture et recherche, sans question à l'IA ; compte requis. | 11.2 | ☑ `scene-help.spec.ts` (« Premiers pas » suivi à la lettre jusqu'au JSON téléchargé, retour, recherche, thèmes, 375 px, invité sans accès) |
| Question sur le lore ou sur l'outil (hors de l'app : écran Fiches, documentation) | Palette CTRL+K, groupe DEMANDER en tête (« Demander au GDD », « Demander comment faire dans l'outil ») : tiroir « Demander » prérempli, extraits envoyés et coût estimé avant tout appel, réponse qui cite ses sources en puces vers la fiche (`/fiches`) ou la section du guide (`/aide?guide=…#section`, guides d'auteur `docs/guides/auteur/`) ; jamais au téléphone ni pour l'invité | 20.22 | ☑ `scene-ask.spec.ts` (GDD jusqu'à l'écran Fiches, outil jusqu'à la page d'aide) |

## 14. Articulation avec l'existant

- **Maquette 2026** : la charte reste ; 1c, 2a, 2b, 2e sont absorbés (page Générer → fiche + Script ; 2a/2b →
  emplacement ; 2e → Graphe).
- **Epic 18 (édition in-situ)** : **intégrée à l'epic 20**. Tranche 1 bis : 18.4 (reste à faire), 18.5a (champ seul,
  testé hors graphe) et 18.8 ; 18.5b, 18.6, 18.7, 18.9 et 18.11 passent en tranche 2, après 20.6 et 20.7, parce
  qu'elles s'écrivent contre le bloc de script et la carte ; 18.10 dans 20.18 ; 18.1 à 18.3 remplacées. Elle reste la
  fondation, avec trois écarts nommés.
  - Reprises : D1 (clic simple), D2 (ÉCHAP), **D4 (`<textarea>`) intact** — la réplique entière passe en texte brut à
    l'entrée, aucun éditeur de blocs —, D5 (widget composite), 18.4 (annulation transactionnelle).
  - Écart 1 : **largeur 360 px** au lieu de 280 (mesuré : la réplique d'ouverture de Grish en Instrument Serif 16 px
    fait 19 lignes à 280 px, 14 à 360 px ; le nœud actuel tient en 14 lignes parce qu'il descend à 12,5 px).
  - Écart 2 : **D3 rouverte** — texte lisible hors sélection via les paliers (`Paliers`), conditionné à la preuve 20.2.
  - Écart 3 : **pas de hauteur maximale de carte** (Epic 18 : 440 px et défilement interne). Seule la réplique est
    bornée (12 lignes, défilement interne une fois sélectionnée) ; les réponses ne sont jamais coupées, parce que
    chacune porte le port de son lien. Une carte peut donc dépasser l'écran à 100 % : la sélectionner la fait défiler
    en vue ; aux paliers « lire » et « situer », le texte remplit la place qu'elle garde de son palier « écrire », et la
    vue Script la montre entière.
  - Écart 4 (2026-12-17, demande de l'auteur) : **issues d'un test en colonne à droite**, pas sous la réponse comme
    au board `Carte`. La carte passe à 500 px dès qu'une réponse porte un test (`textCardWidth`), réplique et texte
    des réponses gardent la largeur de lecture d'une carte de 360 px ; la disposition et le routage des fils lisent
    cette largeur (`textCardNodeSize`). Une carte sans test garde ses 360 px.
- **Epic 19 (squelette)** : **remplacée**. Elle demandait un retour d'usage d'Epic 18 et la réversibilité. Réponse :
  le panneau de droite est resté disponible **derrière un drapeau** pendant la tranche 2. La condition prévue pour le
  retirer (un mois d'usage sans recours au panneau, mesuré par un compteur d'ouverture) est levée par l'auteur le
  2026-12-18 : le panneau, l'onglet Éditer et la section Graphe de `/` sont supprimés, sans réglage pour les rendre.

## 15. Décisions (état au 2026-11-20)

1. **Cartes de 360 px** — **prise**, sur la mesure de longueur de ligne ci-dessus (§ 14, écart 1). Confirmée à part
   par la preuve de performance 20.2 le 2026-11-27 : seuils d'`epic-20.md` tenus à 500 répliques, sur le prototype
   derrière son drapeau (sans nœuds de test), avec peu de marge sur le glisser en vue ajustée.
2. **Graphe de gauche à droite** — **prise** : le lien part de la phrase, plus d'étiquette de lien. Coût : une
   redisposition par dialogue, positions précédentes conservées.
3. **Paliers de zoom** — **prise** : trois paliers contigus, écrire ≥ 75 %, lire ≥ 40 % et < 75 %, situer < 40 % (A10) ;
   calculés à la fin du zoom, une valeur dans le store, carte en écriture exemptée ; la disposition se calcule sur
   la hauteur au palier « écrire » et les cartes ne bougent pas d'un palier à l'autre (board `Paliers`). Contenu
   (2026-12-09, sur retour d'usage) : au palier « lire », la réplique occupe toute la place que la carte garde de son
   palier « écrire » (deux lignes au moins) ; au palier « situer », le titre s'il y en a un, puis la première phrase,
   allongée jusqu'à 40 caractères pour ne pas montrer une interjection seule (« Ha. »), sur les lignes que la place
   permet. **Plan B si la preuve 20.2 échoue** : cartes de 280 px et dépliage à la sélection
   (Epic 18 D3 inchangée), le texte complet restant lisible dans la vue Script. **Plan B non retenu** : la preuve
   20.2 tient les seuils à 360 px
   (`_bmad-output/initiative-dialoguegenerator/tickets/epic-refonte-scene-une-scene-un-texte-trois/tickets/story-preuve-de-performance-cartes-360-px-flux-lr-plan.md`).
4. **Tests en sorties** — **prise** (le nœud de test est déjà une vue dérivée, `testNodeSync.ts`).
5. **Monnaie** — **ouverte** ; d'ici là, la règle actuelle s'applique (§ 6). Options : garder la règle actuelle (estimation en €, dépense en $) ou tout afficher en euros avec un taux fixé
   dans les réglages.
6. **Thème Papier** — **prise** : livré en option, Nuit par défaut (20.16).
7. **Notes d'intention** — l'IA noterait à la génération pourquoi elle écrit ce qu'elle écrit (seul « pourquoi »
   fiable, ≈ 0,001–0,002 $ par nœud). **Prise** : expérience mesurée à l'aveugle d'abord (story 20.23), activation
   seulement si la qualité ne baisse pas.
8. **Insertion par « / » dans une carte** (montrée par le board `Carte`) — **hors epic 20** : aucune story ne la porte ;
   le board la garde comme piste, à reprendre si l'usage du Script et du Graphe la réclame.
9. **Texte tapé dans l'emplacement** — **prise** (2026-11-28) : c'est la réplique ; la consigne a un champ distinct.
10. **Promesses de la maquette que le serveur ne tenait pas** — **prise** (2026-11-28) : elles sont construites (texte
    et trace en direct, issue de test générée seule, lots par emplacement retrouvés au rechargement, Jouer avec traits,
    respect, influence et flags).
11. **Test dans Jouer** — **prise** (2026-11-28) : score comparé à la difficulté, pas de dé ; à revoir si la règle du
    jeu est donnée.
12. **Accueil et Réglages** — **prise** (2026-11-28) : deux stories (20.26, 20.27) avant 20.11.
13. **Fonctions actuelles hors maquette** — **prise** (2026-11-28) : rien ne disparaît sans décision écrite.
