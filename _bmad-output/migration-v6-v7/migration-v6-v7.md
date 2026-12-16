---
type: migration
title: Migration des artefacts BMAD 6 vers BMAD 7 (initiative et arbre de tickets)
status: done
created: 2026-12-16
---

# Migration des artefacts BMAD 6 → 7

Exécute la migration officielle `migration-1` du module `method` 7.2.1 (`bmod-method/migration-1.toml`) :
le dossier de planification devient une initiative, `sprint-status.yaml` et les épics deviennent un arbre
de tickets avec leurs plans, et les sources de suivi v6 partent dans `archive-v6/`. **Rien n'est déplacé
avant ton approbation.** Seules écritures faites jusqu'ici : la sauvegarde et ce fichier.

Branche : `chore/bmad-7-artefacts`, partie de `chore/bmad-7-migration` (PR #191, outillage 7). Un commit
par étape (6 à 14 du guide), aucun push sans ton accord.

## Sources et sauvegarde

| Rôle | Dossier | Contenu |
|---|---|---|
| Sortie (`core.output_folder`) | `_bmad-output/` | 357 fichiers |
| Planification (`modules.bmm.planning_artifacts`) | `_bmad-output/planning-artifacts/` | PRD éclaté (`prd/`), architecture v10 éclatée, spec UX éclatée, épics éclatés (`epics/`, 22 épics + index), recherches, brief, rapports de readiness, divers |
| Implémentation (`modules.bmm.implementation_artifacts`) | `_bmad-output/implementation-artifacts/` | 212 fichiers : `sprint-status.yaml`, 171 fichiers de build de story, 12 specs isolées, 10 rétros, 4 caches `epic-N-context.md`, 9 revues de code, `deferred-work.md`, divers |

Sauvegarde : `.v6-v7-migration-backup-20261216-1515/` (copie de `_bmad/` et de `_bmad-output/`,
115 + 357 fichiers vérifiés identiques, `.gitignore` à `*`, jamais commitée).

Signaux de `detect` présents : `sprint-status.yaml` sous le dossier d'implémentation ; fichiers de story
`<epic>-<story>-<slug>.md` et `spec-<epic>-<story>-<slug>.md`. Aucun `active_initiative`, aucun dossier
`initiative-*/` : la migration s'applique. Aucun dossier de spec pré-release 6.13 (`spec-<slug>/` avec
`.memlog.md`) : l'étape « Pre-release spec folders » sera vide.

## Questions — à trancher avant d'exécuter

Valeur proposée en gras. **Approuvé tel quel le 2026-12-16** (« Oui, exécute »).

| # | Question | Proposition |
|---|---|---|
| Q1 | Planification = `planning-artifacts/`, implémentation = `implementation-artifacts/`, rien ailleurs ? (`test-artifacts/` reste à TEA, `docs/design/refonte-scene/` et `docs/architecture/` restent dans `docs/`) | **Oui** |
| Q2 | `workspace` : le store dans un dépôt à part ou un espace partagé ? | **Non**, il reste dans ce dépôt |
| Q3 | Une seule initiative, `initiative-dialoguegenerator/`, ou deux (MVP epics 0–17, refonte « Scène » 18–20) ? | **Une seule.** Un seul conteneur de premier niveau suffit à `tickets.py` sans `active_initiative` : indispensable, car `config.user.toml` est gitignoré et n'atteint pas les worktrees des sessions de story |
| Q4 | 18.1, 18.2, 18.3 et 18.10 sont `done` au tableau avec la note « remplacée par 20-x, non implémentée ». Les passer à `dropped` ? | **Oui, `dropped`** : `done` mentirait sur ce qui est livré (la migration interdit d'en décider sans toi) |
| Q5 | Epic 19 (« remplacée par epic-20 », aucune story) : épic `dropped` ou pas d'épic du tout ? | **Épic créé, statut `dropped`**, pour garder la trace de ses FR |
| Q6 | Les stories 18.x rangées dans le bloc epic-20 du tableau (18.4, 18.5a, 18.5b, 18.6, 18.7, 18.8, 18.9, 18.11) : entrées de l'epic 18 ou de l'epic 20 ? | **Epic 18**, où est leur texte ; toutes sont `done`, l'ordre de build n'a plus d'effet. L'epic 18 devient `done` avec Q4 |
| Q7 | Les 12 specs isolées (`spec-<slug>.md` sans numéro) : stories de `backlog/` avec leur plan, ou laissées hors arbre ? | **`backlog/story-<slug>.md` + plan** (5 ont un statut non terminé, voir « Fichiers isolés ») |
| Q8 | Versions datées d'un même document (3 rapports `implementation-readiness-report-*`) : tout garder ou archiver les anciens dans `archive/` ? | **Tout garder** : rapports historiques, pas des versions concurrentes |
| Q9 | Plier les fichiers des stories non commencées dans leur entrée ? | **Sans objet** : aucune story `backlog` n'a de fichier de build |
| Q10 | Stories en cours ou en revue à finir en v6 d'abord ? | **Sans objet** : aucune story `in-progress` ni `review` au tableau |

## Arborescence visée

```
_bmad-output/
  initiative-dialoguegenerator/                 # = planning-artifacts/ renommé, tout son contenu suit
    initiative-dialoguegenerator.md              # enveloppe : PRD résumé, R1..R146 (FR1..FR146), contraintes, « Done when »
    prd/prd.md                                   # prd/index.md renommé ; prd-rlm-context-selector.md et les sections restent
    architecture/architecture.md                 # architecture/index.md renommé (architecture v10, historique)
    ux-design-specification/ux-design-specification.md   # index.md renommé (remplacée pour l'epic 20)
    product-brief-DialogueGenerator-2026-01-13/product-brief-DialogueGenerator-2026-01-13.md
    research/ …                                  # inchangé (1 rapport daté, 3 notes)
    implementation-readiness-report-*.md, COHERENCE_REVIEW.md, gdd-systems-reference.md,
    quickdev-plan-architecture-v10.md, bmm-workflow-status.yaml, implementation-readiness-clarifications-2026-01-15.md
    deferred-work.md                             # depuis implementation-artifacts/
    tickets/
      tickets.toml                               # 21 [[epic]] dans l'ordre des numéros 0 → 20
      epic-<slug>/
        epic-<slug>.md                           # enveloppe ; Requirements = lignes R de l'initiative couvertes (FR Coverage Map)
        epic-<slug>-retrospective.md             # rétros v6 combinées, quand il y en a
        tickets/
          tickets.toml                           # une [[entry]] par story, v6_key conservée
          story-<slug>-plan.md                   # fichier de build v6 → plan, statut mappé
    archive-v6/                                  # sprint-status.yaml, epics/ (éclaté), epic-N-context.md, fichiers repliés et builds antérieurs
  backlog/                                       # specs isolées (Q7)
  archive/                                       # vide (Q8) + .gitkeep
  migration-v6-v7/migration-v6-v7.md             # ce plan, puis le compte rendu de vérification
  test-artifacts/, analysis/, excalidraw-diagrams/, project-context.md, … # restent en place (voir plus bas)
```

## Documents

Le dossier de planification devient `initiative-dialoguegenerator/` (nommé d'après `core.project_name`). Chaque
document éclaté reste un dossier qui garde son nom v6 ; seul son `index.md` est renommé comme son dossier et
reçoit `type`, `title`, `created` s'il ne les a pas. Le brief plat va dans un dossier à son nom. Les fichiers
non reconnus suivent sans changement. `epics/` (l'`epics.md` éclaté) part dans `archive-v6/` après
l'écriture de l'arbre.

Remarque : les vraies références de l'epic 20 vivent hors du store (`docs/design/refonte-scene/`,
`docs/architecture/refonte-scene-architecture.md`). Elles deviennent des `companions:` de l'épic 20, sans
bouger.

## Arbre de tickets

- **Initiative** : Requirements `R<n> (FR<n>)` pour FR1 à FR146 : FR1–FR117 tirées de
  `prd/functional-requirements.md`, FR118–FR146 de `epics/requirements-inventory.md` (le PRD renvoie
  lui-même vers ce fichier pour elles).
- **Épics** : un `[[epic]]` par épic ; `covers` d'après la « FR Coverage Map » de
  `requirements-inventory.md`. Statuts repris du tableau ; aucune ligne `status` pour `backlog`. Les
  « Done when » sont tirés des exigences : je te les montrerai pour confirmation pendant l'étape 8.
- **Entrées** : une `[[entry]]` par story du tableau (197), avec `id` = numéro v6 (`"5a"` entre
  guillemets), `v6_key`, `description`, `verify` et `covers` tirés du texte de l'épic.
- **Story sans titre `### Story`** : 0-11 et 0-12 ont un fichier de build sans titre dans
  `epic-00.md`. Elles reçoivent une entrée écrite depuis leur fichier, avec un id libre suivant ; l'entrée
  est signalée. Leur fichier dit `Status: done`, donc leur plan sera `done`.
- **Titres absents du tableau** : `### Story 0.10` (son fichier `0-10-…` existe) devient une entrée `done`
  avec son plan. `### Story 18.5` a été découpée en 18.5a / 18.5b : elle ne devient pas une entrée, et son
  texte passe en note de l'épic 18.
- **Plans** : chaque fichier de build devient `story-<slug>-plan.md`, avec le statut mappé et un
  `type` de build (`feature` par défaut, `bugfix` / `refactor` / `chore` selon le titre).
  - `baseline_revision` n'est repris que s'il est écrit dans le fichier : 78 fichiers en ont un.
  - **Plusieurs fichiers pour un même numéro** (19 cas, surtout les lots A/B/C de l'epic 20 : 20-4, 20-5,
    20-11, 20-24…) : le plus récent devient le plan. Les autres versent leurs critères et leur historique
    sous `## Prior builds`, et leur fichier part dans `archive-v6/`.
  - **Stories `done` sans fichier de build** (1.1, 1.2, 1.3, 1.5, 1.8, 1.9, 1.13) : plan minimal `done`
    qui le dit.
  - **Fichiers sans statut** : 95 fichiers de build n'ont pas de `status` dans leur frontmatter (les
    plus anciens). C'est le tableau qui fait foi.
  - **Désaccord de statut** : 6.8 a deux fichiers, `spec-6-8-partager-…` en `done` et
    `spec-6-8-liste-unique-statut-visibilite` en `in-review`. Le premier est le plan, le second va dans
    `## Prior builds`, et le statut reste `done` comme au tableau.
- **Rétros** : les 10 rétrospectives v6 deviennent `epic-<slug>-retrospective.md` dans leur épic. Une
  ligne `Retrospective:` est ajoutée aux Notes des épics dont la rétro est `done` au tableau.
  - L'epic 9 a sa rétro `done` au tableau, mais aucun fichier : sa ligne le dira, et le rapport aussi.
- **Actions** : les 6 actions `open` de `action_items` (epic 7) deviennent des lignes `Action item:`
  dans les Notes de l'initiative. L'action `done` est abandonnée.
- **Dette hors épic** : `tech-debt-e2e-datetime-helper` (`backlog`, rangée dans le bloc epic-10)
  devient `backlog/story-tech-debt-e2e-datetime-helper.md`.

## Fichiers isolés (Q7)

Les 12 specs isolées deviennent `backlog/story-<slug>.md` + `story-<slug>-plan.md` : `done` pour 7
d'entre elles. Les 5 qui ne sont pas terminées gardent leur statut, signalé dans le rapport :

- `spec-profils-auteur-serveur` (in-review) ;
- `spec-refonte-ui-phases-4-8` (in-progress) ;
- `spec-templates-objet-unique-statut-visibilite` (draft) ;
- `spec-ui-colonne-generation-onglets-tiroir` (in-review) ;
- `spec-6-8-liste-unique-statut-visibilite` (in-review, traitée avec 6.8 ci-dessus).

D'après `CLAUDE.md`, les templates à objet unique et les profils d'auteur sont livrés : je pense que ces
statuts sont restés en retard. Je ne les corrige pas sans ton accord.

Les autres fichiers d'implémentation vont dans l'épic qu'ils concernent :

- les 9 revues de code (`code-review-*`) et `epic-6-code-review-closure` ;
- `graph-connection-targets-…` (épic 2) ;
- `recette-2026-11-03.md` (initiative) ;
- `sprint-plan-2026-01-15.md` (`archive-v6/`).

`deferred-work.md` va dans l'initiative.

## Ce qui reste en place

| Chemin | Raison |
|---|---|
| `test-artifacts/`, `test-design-epic-all.md`, `test-design-review.md`, `automation-summary-epic-00.md` | TEA : `modules.tea.test_artifacts` pointe sur `test-artifacts/`, hors du dossier de planification |
| `project-context.md` | `bmad-project-context` propose de l'absorber |
| `analysis/` (brainstorming, notes), `excalidraw-diagrams/` | Non reconnus par la migration : à toi de les ranger si tu veux |

## Chemins à réécrire

- **Dans le store** : `inputDocuments:`, `sources:`, `companions:`, sections References et liens relatifs des
  fichiers déplacés hors `archive-v6/`. Les fichiers archivés et ceux laissés en place ne changent pas.
- **Hors du store** : la migration ne les édite pas ; je les mets à jour juste après, dans la même PR, car
  ce sont nos fichiers de harnais et de doc. Fichiers concernés :
  - harnais : `.claude/skills/loop-stories/scripts/loop.py`, `references/brief.md` et `tests/test_loop_stories.py`
    (la boucle lit `sprint-status.yaml`) ; `.claude/rules/ui_refonte_scene.md`, `CLAUDE.md`,
    `.claude/rules/ui_redesign_2026.md`, `.claude/skills/dialogue-frontend/` ;
  - doc : `docs/design/refonte-scene/README.md`, `docs/architecture/refonte-scene-architecture.md` et une
    dizaine d'autres fichiers de `docs/` ;
  - commentaires de trois tests de contexte.

  Les skills de l'éditeur (`bmad-loop-*`, `bmad-testarch-*`) ne sont pas modifiés.

## Configuration

- `_bmad/custom/config.user.toml` : `[core] active_initiative = "initiative-dialoguegenerator"` (exigé
  par le guide). Les worktrees n'en ont pas besoin : l'initiative est le seul conteneur.
- Aucune surcharge de `_bmad/custom/` ne cite un chemin déplacé. `modules.tea.test_artifacts` ne bouge
  pas.
- Pas de `migrate_v6.py --clean` : `bmad-loop-setup` lit encore `_bmad/_config/` et `_bmad/bmm/`.
- Les dossiers v6 vidés sont supprimés, et un `.gitkeep` est posé dans tout dossier créé vide.

## Suite immédiate, dans la même PR

1. **`/loop-stories`** :
   - `loop.py` lit la file avec `tickets.py status/next` au lieu de `sprint-status.yaml` ;
   - `verify` contrôle le plan `done` de l'entrée (`tickets.py find 20.<M>`) ;
   - le brief passe à `bmad-build` la référence de ticket (`20.12`), qu'il résout lui-même ;
   - la session pose `done` par `tickets.py mark` ;
   - tests réécrits.
2. **`CLAUDE.md` § BMAD** et `ui_refonte_scene.md` : le tableau de sprint est l'arbre de tickets. Sofia
   (`bmad-agent-po`) remplace sprint-planning et correct-course.
3. **T2** (`npm run test:premerge`), puis PR vers `main`.

## Compte rendu d'exécution (2026-12-16)

Commits : `a7f098a62` (307 renommages seuls, contenu v6 intact, pour que `git log --follow` suive chaque fichier)
puis `7973fbeea` (arbre, plans, enveloppes, chemins réécrits). Script rejouable gardé hors dépôt ; la sauvegarde
`.v6-v7-migration-backup-20261216-1515/` reste en place, à supprimer par toi quand tu veux (git a aussi l'état v6).

### Arbre obtenu

`uv run _bmad/method/scripts/tickets.py --project-root <racine> status initiative-dialoguegenerator` : sortie 0,
205 tickets — 157 done, 4 dropped, 44 à faire. `next` propose 20.12 en premier.

| Épic (dossier) | done | dropped | à faire |
|---|---|---|---|
| `epic-infrastructure-setup-brownfield` | 18 | 0 | 0 |
| `epic-amelioration-et-peaufinage-de-la` | 17 | 0 | 0 |
| `epic-editeur-de-graphe-de-dialogues` | 14 | 0 | 0 |
| `epic-gestion-du-contexte-narratif-gdd` | 11 | 0 | 0 |
| `epic-validation-et-assurance-qualite` | 14 | 0 | 0 |
| `epic-export-et-integration-unity` | 6 | 0 | 0 |
| `epic-templates-et-reutilisabilite` | 11 | 0 | 0 |
| `epic-collaboration-et-controle-d-acces` | 10 | 0 | 0 |
| `epic-gestion-des-dialogues-et-recherche` | 9 | 0 | 0 |
| `epic-variables-et-integration-systemes-de-jeu` | 6 | 0 | 0 |
| `epic-implementation-adr-008-pipeline` | 6 | 0 | 0 |
| `epic-experience-mobile-et-responsive-web` | 11 | 0 | 0 |
| `epic-edition-in-situ-du-dialogue-dans-le` | 8 | 4 | 0 |
| `epic-refonte-scene-une-scene-un-texte-trois` | 16 | 0 | 12 |
| `epic-gestion-de-session-et-sauvegarde` | 0 | 0 | 6 |
| `epic-onboarding-et-guidance` | 0 | 0 | 11 |
| `epic-experience-utilisateur-et-workflow` | 0 | 0 | 3 |
| `epic-monitoring-et-analytics` | 0 | 0 | 2 |
| `epic-accessibilite` | 0 | 0 | 4 |
| `epic-rlm-context-selector-selection` | 0 | 0 | 6 |

L'epic 19 (`epic-canvas-first-surfaces-a-la-demande`) est `dropped` et n'a aucune entrée. Ordre de build de
`tickets/tickets.toml` : épics clos par numéro, puis l'epic 20 (prioritaire), puis les épics 10 à 15.

### Décisions prises pendant l'exécution (en plus de Q1–Q10)

- **0.10 « OpenRouter »** : absente du tableau v6, mais livrée (commit `0d9e40f43`, release v1.8.3) par la spec isolée
  `spec-openrouter-aion-models` (done) : cette spec est devenue son plan au lieu d'aller dans `backlog/`.
- **0.9.1–0.9.4 (« Production readiness »)** : présentes dans `epic-00-9.md` mais jamais suivies au tableau. Close
  `done` **par déduction** (épic 0 clos, application en production) ; plan minimal qui le dit. À rouvrir si besoin.
- **0.11, 0.12, 0.13** : fichiers de build 0-11, 0-12 et 0-10 (« tests à 4 résultats ») sans titre « Story » dans
  `epic-00.md` (le titre 0.10 y désigne OpenRouter) : entrées écrites depuis les fichiers.
- **6.11, 6.12** : les clés `6-1-1` et `6-1-2` deviennent les ids `11` et `12` (règle du tiret de la migration) ;
  6.1 n'a plus de fichier de build, plan minimal `done`.
- **0.55** : la story 0.5.5 devient l'id `55` (même règle).
- **18.5** : découpée en 18.5a / 18.5b, pas d'entrée (noté dans l'épic 18).

### Signalements

- 6-1-1-creer-templates-custom-generation-dialogue-fr55 : au tableau sans titre « Story » dans l'épic, entrée écrite depuis le tableau
- 6-1-2-filtrer-templates-nom-categorie-contexte-fr55 : au tableau sans titre « Story » dans l'épic, entrée écrite depuis le tableau
- Story 18.5 découpée (5a/5b) : pas d'entrée, notée dans l'épic
- 0-11-header-refactoring-ui-consolidation.md : aucun titre « Story » correspondant dans epic-00.md ; entrée 0.11 écrite depuis le fichier
- 0-12-ui-refactoring-generation-panel-sliders-tooltips.md : aucun titre « Story » correspondant dans epic-00.md ; entrée 0.12 écrite depuis le fichier
- 0-10-tests-4-resultats-critiques.md : aucun titre « Story » correspondant dans epic-00.md ; entrée 0.13 écrite depuis le fichier
- 0.10 OpenRouter : plan = spec-openrouter-aion-models (done, commit 0d9e40f43)
- 0.91 « Correction bugs comportement (nodes qui changent de place, e » : jamais suivie en v6, close done par déduction (app en production)
- 0.92 « Vérification fluidité UX et correction friction points » : jamais suivie en v6, close done par déduction (app en production)
- 0.93 « Refactorisation code critique si nécessaire » : jamais suivie en v6, close done par déduction (app en production)
- 0.94 « Organisation application pour mise en ligne (deployment read » : jamais suivie en v6, close done par déduction (app en production)
- 1.1 : done sans fichier de build, plan minimal
- 1.2 : done sans fichier de build, plan minimal
- 1.3 : done sans fichier de build, plan minimal
- 1.5 : done sans fichier de build, plan minimal
- 1.8 : done sans fichier de build, plan minimal
- 1.9 : done sans fichier de build, plan minimal
- 1.13 : done sans fichier de build, plan minimal
- 6.1 : done sans fichier de build, plan minimal
- épic 9 : rétro done au tableau, aucun fichier
- backlog/story-profils-auteur-serveur : statut in-review conservé (voir plan, possiblement en retard)
- backlog/story-refonte-ui-phases-4-8 : statut in-progress conservé (voir plan, possiblement en retard)
- backlog/story-templates-objet-unique-statut-visibilite : statut draft conservé (voir plan, possiblement en retard)
- backlog/story-ui-colonne-generation-onglets-tiroir : statut in-review conservé (voir plan, possiblement en retard)

### Bases (`baseline_revision`) manquantes : 94 plans

Jamais déduites de HEAD (règle de la migration) ; ce sont les fichiers de build v6 les plus anciens.

| Où | Plans sans base |
|---|---|
| `epic-editeur-de-graphe-de-dialogues` | 14 |
| `epic-validation-et-assurance-qualite` | 14 |
| `epic-infrastructure-setup-brownfield` | 13 |
| `epic-gestion-du-contexte-narratif-gdd` | 11 |
| `epic-experience-mobile-et-responsive-web` | 11 |
| `epic-amelioration-et-peaufinage-de-la` | 10 |
| `epic-export-et-integration-unity` | 6 |
| `epic-variables-et-integration-systemes-de-jeu` | 6 |
| `epic-implementation-adr-008-pipeline` | 6 |
| `backlog` | 3 |

### Ce qui reste en place

`test-artifacts/`, `test-design-epic-all.md`, `test-design-review.md`, `automation-summary-epic-00.md` (TEA),
`project-context.md` (`bmad-project-context` propose de l'absorber), `analysis/` et `excalidraw-diagrams/` (non
reconnus par la migration : les ranger est ton choix).

### Chemins hors du store

La migration elle-même n'édite rien hors du store. Dans cette même PR, je mets à jour à part nos propres fichiers :
22 fichiers de docs, de règles et de commentaires de tests, `loop-stories` et `CLAUDE.md`. Je ne touche pas aux
skills de l'éditeur (`bmad-loop-*`, `bmad-testarch-*`, `bmod-bmad-loop`), qui citent `sprint-status.yaml` de
façon générique.

### Checklist

| # | Point | Résultat |
|---|---|---|
| 1 | Chaque fichier v6 placé ou laissé en place avec sa raison | ✅ 307/307 fichiers placés ; laissés en place : voir plus haut |
| 2 | Dossiers de documents gardés, fichier principal à leur nom, `backlog/` et `archive/` créés | ✅ prd, architecture, ux-design-specification, brief ; `archive/.gitkeep` |
| 3 | Versions datées toutes présentes | ✅ 3 rapports de readiness + clarifications, rien archivé (Q8) |
| 4 | `tickets.py status` sort en 0 ; comptes égaux au tableau | ✅ 198 clés v6 hors épics et rétros = 197 stories (205 entrées, dont 8 non suivies en v6 : 0.10, 0.11–0.13, 0.91–0.94) + la dette e2e (`backlog/`) ; backlog : 44 + 1 = 45, comme au tableau |
| 5 | Une entrée par story, un plan par story construite, aucun fichier de story d'épic | ✅ 161 plans joints à 161 tickets ; 11 plans de backlog joints par nom de fichier ; aucun `story-*.md` dans les épics |
| 6 | Type de build et statut mappé sur chaque plan ; rien en `built` ; bases manquantes listées | ✅ feature 148, refactor 13, bugfix 8, chore 3 ; 0 `built` ; 94 bases manquantes ; rétros avec `epic`, sans verdict ni type |
| 7 | `covers` cohérents ; chaque exigence a une entrée | ⚠️ aucun id orphelin ; **FR75** (limites de coût par équipe, V1.5+) et **FR95** (sauvegarde continue, livrée via ADR-006 sans story) n'ont aucune entrée, déjà le cas en v6 |
| 8 | Aucun dossier de spec pré-release | ✅ aucun |
| 9 | Chemins vivants résolus | ✅ 1217 chemins vérifiés, 0 cassé par la migration ; 73 déjà morts en v6 (liste ci-dessous) |
| 10 | Initiative active | ✅ `_bmad/custom/config.user.toml` (local) ; et un seul conteneur de premier niveau, ce qui suffit aux worktrees |
| 11 | Clés de config déplacées | ✅ sans objet : `modules.tea.test_artifacts` est hors du dossier renommé |
| 12 | Store sous git comme répondu | ✅ dépôt du projet (Q2), aucun fichier suivi deux fois |
| 13 | Sauvegarde complète et jamais commitée | ✅ 0 fichier manquant, absente de tout commit |
| 14 | Plan : questions, réponses, sauvegarde, résultats | ✅ ce document |

### Liens déjà morts en v6 (laissés tels quels)

- …/implementation-readiness-report-2026-01-15.md -> …/ux/
- …/implementation-readiness-report-2026-11-20.md -> ../../../docs/design/refonte-scene/README.md
- …/implementation-readiness-report-2026-11-20.md -> ../../../docs/architecture/refonte-scene-architecture.md
- …/implementation-readiness-report-2026-11-20.md -> ../epics/epic-20.md
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md -> ../../frontend/src/hooks/usePresetManagement.ts
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md -> ../../frontend/src/hooks/usePresetManagement.ts
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md -> ../../frontend/src/components/generation/GenerationPanel.tsx
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md -> ../../frontend/src/components/generation/PresetValidationModal.tsx
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-appliquer-templates-a-generation-dialogue-fr57-plan.md -> ../../frontend/src/__tests__/usePresetManagement.templates.test.ts
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-choisir-la-visibilite-d-un-template-fr62-revisee-plan.md -> ../../services/template_sharing_service.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-choisir-la-visibilite-d-un-template-fr62-revisee-plan.md -> ../../services/template_sharing_service.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-choisir-la-visibilite-d-un-template-fr62-revisee-plan.md -> ../../frontend/src/components/generation/TemplateSharingModal.tsx
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-choisir-la-visibilite-d-un-template-fr62-revisee-plan.md -> ../../tests/api/test_templates_share.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-configurer-templates-anti-context-dropping-plan.md -> ../../frontend/src/hooks/usePresetManagement.ts
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-fournir-templates-pre-built-salutations-plan.md -> ../../frontend/src/hooks/usePresetManagement.ts
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-fournir-templates-pre-built-salutations-plan.md -> ../../frontend/src/components/generation/GenerationPanel.tsx
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-marketplace-de-templates-hors-perimetre-fr60-plan.md -> ../../services/template_marketplace_service.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-marketplace-de-templates-hors-perimetre-fr60-plan.md -> ../../services/template_marketplace_service.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-marketplace-de-templates-hors-perimetre-fr60-plan.md -> ../../services/template_marketplace_service.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-marketplace-de-templates-hors-perimetre-fr60-plan.md -> ../../frontend/src/components/generation/TemplateMarketplaceModal.tsx
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-marketplace-de-templates-hors-perimetre-fr60-plan.md -> ../../tests/api/test_templates_marketplace.py
- …/tickets/epic-templates-et-reutilisabilite/tickets/story-suggerer-templates-bases-sur-scenario-dialogue-plan.md -> ../../frontend/src/hooks/usePresetManagement.ts
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-auto-save-dialogues-id-001-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-cost-governance-id-003-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-cost-governance-id-003-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-generation-next-node-avec-gestion-automatique-des-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-generation-next-node-avec-gestion-automatique-des-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-multi-provider-llm-avec-abstraction-mistral-adr-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-preset-validation-id-005-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-preset-validation-id-005-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-presets-systeme-adr-002-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-presets-systeme-adr-002-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-streaming-cleanup-id-004-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-streaming-cleanup-id-004-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-validation-cycles-graphe-id-002-plan.md -> …/prd/epic-00.md
- …/tickets/epic-infrastructure-setup-brownfield/tickets/story-validation-cycles-graphe-id-002-plan.md -> …/prd/epic-00.md
- …/tickets/epic-experience-mobile-et-responsive-web/tickets/story-qualite-mobile-viewport-dynamique-clavier-plan.md -> _bmad-output/implementation-artifacts/17-3-
- …/tickets/epic-experience-mobile-et-responsive-web/tickets/story-qualite-mobile-viewport-dynamique-clavier-plan.md -> _bmad-output/implementation-artifacts/17-6-
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../api/routers/auth.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../api/services/auth_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../api/routers/auth.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../services/document_persistence_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../api/dependencies.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../frontend/src/components/auth/LoginForm.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../frontend/src/components/layout/Header.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../frontend/src/components/graph/GraphEditor.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../frontend/src/components/graph/GraphCanvas.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../frontend/src/hooks/useUnityExport.ts
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-invites-en-lecture-seule-sans-compte-fr68-plan.md -> ../../../tests/api/test_guest_access.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../services/repositories/sqlite/migrations/004_dialogue_shares.sql
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../services/repositories/sqlite/dialogue_shares_repository.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../services/document_persistence_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../services/document_persistence_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../services/dialogue_sharing_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../api/routers/dialogue_shares.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../frontend/src/components/unityDialogues/DialogueSharingModal.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../frontend/src/components/unityDialogues/UnityDialogueDetails.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-partager-dialogues-en-co-edition-entre-writers-plan.md -> ../../../tests/api/test_dialogue_shares.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../services/dialogue_sharing_service.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../api/routers/dialogue_shares.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../services/repositories/sqlite/dialogue_shares_repository.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../api/routers/unity_dialogues.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../frontend/src/components/unityDialogues/UnityDialogueDetails.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../frontend/src/components/unityDialogues/DialoguePermissionsPanel.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../frontend/src/components/unityDialogues/UnityDialogueItem.tsx
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../tests/api/test_dialogue_permissions.py
- …/tickets/epic-collaboration-et-controle-d-acces/tickets/story-voir-qui-a-acces-a-chaque-dialogue-fr70-plan.md -> ../../../frontend/src/components/unityDialogues/DialoguePermissionsPanel.test.tsx
- …/tickets/epic-amelioration-et-peaufinage-de-la/tickets/story-editer-manuellement-le-contenu-des-noeuds-generes-plan.md -> ../implementation-readiness-report-2026-10-01.md
- _bmad-output/backlog/story-audit-rendu-ui-plan.md -> ../../frontend/src/components/generation/GenerationPanel.tsx
- _bmad-output/backlog/story-audit-rendu-ui-plan.md -> ../../frontend/src/components/generation/__tests__/GenerationPanel.integration.test.tsx
- _bmad-output/backlog/story-silent-unity-model-migration-plan.md -> ../../frontend/src/utils/generationConfigNormalization.ts
- _bmad-output/backlog/story-silent-unity-model-migration-plan.md -> ../../frontend/src/hooks/useGenerationDraft.ts
- _bmad-output/backlog/story-silent-unity-model-migration-plan.md -> ../../frontend/src/utils/generationConfigNormalization.test.ts

## Annexe — épics et entrées (projection d'avant exécution)

Tableau écrit avant l'exécution, gardé tel quel. Les slugs réels sont plus courts (40 caractères au plus, pour rester sous la limite de 260 caractères des chemins Windows) : voir le tableau du compte rendu.

| Epic | Dossier v7 | Statut v6 → v7 | Entrées | Plans | Rétro |
|---|---|---|---|---|---|
| 0 | `epic-infrastructure-setup-brownfield-adjustments` | done → done | 10 | 10 | done |
| 1 | `epic-amelioration-et-peaufinage-de-la-generation-de-dialogues` | done → done | 17 | 10 | done |
| 2 | `epic-editeur-de-graphe-de-dialogues` | done → done | 14 | 14 | done |
| 3 | `epic-gestion-du-contexte-narratif-gdd` | done → done | 11 | 11 | done |
| 4 | `epic-validation-et-assurance-qualite` | done → done | 14 | 14 | done |
| 5 | `epic-export-et-integration-unity` | done → done | 6 | 6 | done |
| 6 | `epic-templates-et-reutilisabilite` | done → done | 11 | 11 | optional |
| 7 | `epic-collaboration-et-controle-d-acces` | done → done | 10 | 10 | done |
| 8 | `epic-gestion-des-dialogues-et-recherche` | done → done | 9 | 9 | done |
| 9 | `epic-variables-et-integration-systemes-de-jeu` | done → done | 6 | 6 | done |
| 10 | `epic-gestion-de-session-et-sauvegarde` | backlog → (aucun) | 6 | 0 | optional |
| 11 | `epic-onboarding-et-guidance` | backlog → (aucun) | 11 | 0 | optional |
| 12 | `epic-experience-utilisateur-et-workflow` | backlog → (aucun) | 3 | 0 | optional |
| 13 | `epic-monitoring-et-analytics` | backlog → (aucun) | 2 | 0 | optional |
| 14 | `epic-accessibilite` | backlog → (aucun) | 4 | 0 | optional |
| 15 | `epic-rlm-context-selector-selection-automatique-contexte-gdd` | backlog → (aucun) | 6 | 0 | optional |
| 16 | `epic-implementation-adr-008-pipeline-document-canonique-unity` | done → done | 6 | 6 | done |
| 17 | `epic-experience-mobile-et-responsive-web` | done → done | 11 | 11 | done |
| 18 | `epic-edition-in-situ-du-dialogue-dans-le-noeud` | backlog → (aucun) | 12 | 8 | optional |
| 19 | `epic-canvas-first-surfaces-a-la-demande-recuperation-de-l-espace` | backlog → (aucun) | 0 | 0 | — |
| 20 | `epic-refonte-scene-une-scene-un-texte-trois-vues` | in-progress → in-progress | 28 | 16 | optional |


**Epic 0** — Infrastructure & Setup (Brownfield Adjustments)

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `0-1-fix-graph-editor-stableid-adr-003` | done → done | 1 → plan |
| 2 | `0-2-progress-feedback-modal-avec-sse-streaming-adr-001` | done → done | 1 → plan |
| 3 | `0-3-multi-provider-llm-avec-abstraction-mistral-adr-004` | done → done | 1 → plan |
| 4 | `0-4-presets-système-adr-002` | done → done | 1 → plan |
| 5 | `0-5-auto-save-dialogues-id-001` | done → done | 3 → 1 plan |
| 5 | `0-5-5-génération-next-node-avec-gestion-automatique-des-connexions` | done → done | 3 → 1 plan |
| 6 | `0-6-validation-cycles-graphe-id-002` | done → done | 1 → plan |
| 7 | `0-7-cost-governance-id-003` | done → done | 1 → plan |
| 8 | `0-8-streaming-cleanup-id-004` | done → done | 1 → plan |
| 9 | `0-9-preset-validation-id-005` | done → done | 1 → plan |

**Epic 1** — Amélioration et peaufinage de la génération de dialogues

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `1-1-générer-un-nœud-de-dialogue-single-depuis-un-nœud-parent-dans-le-g` | done → done | aucun : plan minimal |
| 2 | `1-2-générer-batch-de-nœuds-depuis-tous-les-choix-existants-fr2` | done → done | aucun : plan minimal |
| 3 | `1-3-spécifier-instructions-de-génération-tone-style-theme-fr3` | done → done | aucun : plan minimal |
| 4 | `1-4-accepter-ou-rejeter-nœuds-générés-inline-fr4` | done → done | 1 → plan |
| 5 | `1-5-éditer-manuellement-le-contenu-des-nœsquds-générés-fr5` | done → done | aucun : plan minimal |
| 6 | `1-6-créer-manuellement-des-nœuds-sans-llm-fr6` | done → done | 1 → plan |
| 7 | `1-7-dupliquer-des-nœuds-existants-pour-créer-des-variantes-fr7` | done → done | 1 → plan |
| 8 | `1-8-supprimer-des-nœuds-du-dialogue-fr8` | done → done | aucun : plan minimal |
| 9 | `1-9-auto-link-des-nœuds-générés-au-graphe-existant-fr9` | done → done | aucun : plan minimal |
| 10 | `1-10-régénérer-des-nœuds-rejetés-avec-instructions-ajustées-fr10` | done → done | 1 → plan |
| 11 | `1-11-estimer-le-coût-llm-avant-génération-fr72` | done → done | 1 → plan |
| 12 | `1-12-afficher-breakdown-des-coûts-par-dialogue-fr73` | done → done | 1 → plan |
| 13 | `1-13-afficher-coûts-llm-cumulatifs-daily-monthly-fr74` | done → done | aucun : plan minimal |
| 14 | `1-14-afficher-prompt-transparency-prompt-exact-envoyé-au-llm-fr77` | done → done | 1 → plan |
| 15 | `1-15-afficher-logs-de-génération-prompts-réponses-coûts-fr78` | done → done | 1 → plan |
| 16 | `1-16-fallback-vers-provider-llm-alternatif-en-cas-déchec-fr79` | done → done | 1 → plan |
| 17 | `1-17-adr-007-react-flow-controlled` | done → done | 1 → plan |

**Epic 2** — Éditeur de graphe de dialogues

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `2-1-visualiser-la-structure-de-dialogue-comme-graphe-fr22` | done → done | 1 → plan |
| 2 | `2-2-naviguer-dans-de-grands-graphes-500-nœuds-fr23` | done → done | 1 → plan |
| 3 | `2-3-zoom-pan-et-focus-sur-zones-spécifiques-fr24` | done → done | 1 → plan |
| 4 | `2-4-drag-and-drop-nœuds-pour-réorganiser-layout-fr25` | done → done | 1 → plan |
| 5 | `2-5-créer-connexions-entre-nœuds-manuellement-fr26` | done → done | 1 → plan |
| 6 | `2-6-supprimer-connexions-entre-nœuds-fr27` | done → done | 1 → plan |
| 7 | `2-7-rechercher-nœuds-par-contenu-texte-ou-nom-speaker-fr28` | done → done | 1 → plan |
| 8 | `2-8-jump-to-nœud-spécifique-par-id-ou-nom-fr29` | done → done | 1 → plan |
| 9 | `2-9-filtrer-vue-graphe-show-hide-types-nœuds-speakers-fr30` | done → done | 1 → plan |
| 10 | `2-10-sélection-multiple-nœuds-shift-click-lasso-selection-fr31` | done → done | 1 → plan |
| 11 | `2-11-appliquer-opérations-à-nœuds-sélectionnés-delete-tag-validate-fr3` | done → done | 1 → plan |
| 12 | `2-12-actions-contextuelles-sur-nœuds-menu-clic-droit-fr33` | done → done | 1 → plan |
| 13 | `2-13-auto-layout-graphe-pour-lisibilité-fr34` | done → done | 1 → plan |
| 14 | `2-14-undo-redo-opérations-graphe-fr35` | done → done | 1 → plan |

**Epic 3** — Gestion du contexte narratif (GDD)

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `3-1-parcourir-entités-gdd-disponibles-personnages-lieux-régions-thèmes` | done → done | 1 → plan |
| 2 | `3-2-sélectionner-manuellement-contexte-gdd-pertinent-fr12` | done → done | 1 → plan |
| 3 | `3-3-suggestions-automatiques-contexte-gdd-basées-sur-règles-fr13` | done → done | 1 → plan |
| 4 | `3-4-définir-règles-explicites-de-sélection-contexte-lieu-région-person` | done → done | 1 → plan |
| 5 | `3-5-configurer-règles-contexte-par-type-de-dialogue-fr15` | done → done | 1 → plan |
| 6 | `3-6-mesurer-pertinence-contexte-gdd-utilisé-dans-dialogue-généré-fr16` | done → done | 1 → plan |
| 7 | `3-7-voir-sections-gdd-utilisées-dans-génération-nœud-fr17` | done → done | 1 → plan |
| 8 | `3-8-synchroniser-données-gdd-depuis-notion-v20-fr18` | done → done | 1 → plan |
| 9 | `3-9-mettre-à-jour-données-gdd-sans-régénérer-dialogues-existants-fr19` | done → done | 1 → plan |
| 10 | `3-10-configurer-budget-tokens-pour-sélection-contexte-fr20` | done → done | 1 → plan |
| 11 | `3-11-optimiser-contexte-pour-respecter-budget-tokens-tout-en-maintenan` | done → done | 1 → plan |

**Epic 4** — Validation et assurance qualité

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `4-1-valider-structure-nœuds-champs-requis-displayname-stableid-text-fr` | done → done | 1 → plan |
| 2 | `4-2-détecter-nœuds-vides-contenu-texte-manquant-fr37` | done → done | 1 → plan |
| 3 | `4-3-détecter-contradictions-lore-explicites-faits-gdd-conflictuels-fr3` | done → done | 1 → plan |
| 4 | `4-4-signaler-incohérences-lore-potentielles-pour-review-humaine-fr39` | done → done | 1 → plan |
| 5 | `4-5-détecter-nœuds-orphelins-non-connectés-au-graphe-fr40` | done → done | 1 → plan |
| 6 | `4-6-détecter-cycles-dans-flux-dialogue-fr41` | done → done | 1 → plan |
| 7 | `4-7-évaluer-qualité-dialogue-avec-llm-judge-score-0-10-1-marge-fr42` | done → done | 1 → plan |
| 8 | `4-8-détecter-patterns-ai-slop-gpt-isms-répétition-phrases-génériques-f` | done → done | 1 → plan |
| 9 | `4-9-détecter-context-dropping-lore-explicite-vs-subtil-fr44` | done → done | 1 → plan |
| 10 | `4-10-configurer-règles-validation-anti-context-dropping-fr45` | done → done | 1 → plan |
| 11 | `4-11-simuler-flux-dialogue-pour-détecter-dead-ends-fr46` | done → done | 1 → plan |
| 12 | `4-12-afficher-rapport-couverture-simulation-nœuds-accessibles-inatteig` | done → done | 1 → plan |
| 13 | `4-13-valider-conformité-schéma-json-unity-100-fr48` | done → done | 1 → plan |
| 14 | `4-14-refactorer-api-routers-graph-dette-technique` | done → done | 1 → plan |

**Epic 5** — Export et intégration Unity

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `5-1-exporter-dialogue-single-vers-format-unity-json-fr49` | done → done | 1 → plan |
| 2 | `5-2-exporter-batch-plusieurs-dialogues-vers-unity-json-fr50` | done → done | 1 → plan |
| 3 | `5-3-valider-json-exporté-contre-schéma-unity-custom-fr51` | done → done | 1 → plan |
| 4 | `5-4-télécharger-fichiers-json-exportés-fr52` | done → done | 1 → plan |
| 5 | `5-5-prévisualiser-export-avant-téléchargement-structure-json-taille-fr` | done → done | 1 → plan |
| 6 | `5-6-générer-logs-export-avec-métadonnées-date-génération-coût-statut-v` | done → done | 1 → plan |

**Epic 6** — Templates et réutilisabilité

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `6-1-créer-templates-custom-dinstructions-pour-génération-dialogue-fr55` | done → done | 2 → 1 plan |
| 1 | `6-1-1-creer-templates-custom-generation-dialogue-fr55` | done → done | 2 → 1 plan |
| 1 | `6-1-2-filtrer-templates-nom-categorie-contexte-fr55` | done → done | 2 → 1 plan |
| 2 | `6-2-sauvegarder-éditer-et-supprimer-templates-fr56` | done → done | 1 → plan |
| 3 | `6-3-appliquer-templates-à-génération-dialogue-fr57` | done → done | 1 → plan |
| 4 | `6-4-fournir-templates-pré-built-salutations-confrontation-révélation-f` | done → done | 1 → plan |
| 5 | `6-5-configurer-templates-anti-context-dropping-subtilité-lore-vs-expli` | done → done | 1 → plan |
| 6 | `6-6-parcourir-marketplace-de-templates-v15-fr60` | done → done | 1 → plan |
| 7 | `6-7-a-b-tester-templates-et-scorer-qualité-v25-fr61` | done → done | 1 → plan |
| 8 | `6-8-partager-templates-avec-membres-équipe-fr62` | done → done | 2 → 1 plan |
| 9 | `6-9-suggérer-templates-basés-sur-scénario-dialogue-fr63` | done → done | 1 → plan |

**Epic 7** — Collaboration et contrôle d'accès

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 0 | `7-0-fondation-sqlite-application-data-app-db` | done → done | 1 → plan |
| 1 | `7-1-créer-comptes-utilisateurs-admin-only-fr64` | done → done | 1 → plan |
| 2 | `7-2-se-connecter-et-se-déconnecter-du-système-fr65` | done → done | 1 → plan |
| 3 | `7-3-administrateurs-gèrent-les-utilisateurs-fr66` | done → done | 1 → plan |
| 4 | `7-4-writers-peuvent-créer-éditer-et-supprimer-dialogues-fr67` | done → done | 1 → plan |
| 5 | `7-5-invités-lecture-seule-sans-compte-fr68` | done → done | 1 → plan |
| 6 | `7-6-partager-dialogues-co-édition-entre-writers-fr69` | done → done | 1 → plan |
| 7 | `7-7-voir-qui-a-accès-à-chaque-dialogue-fr70` | done → done | 1 → plan |
| 8 | `7-8-système-track-actions-utilisateurs-pour-audit-logs-v15-fr71` | done → done | 1 → plan |
| 9 | `7-9-préférences-utilisateur-synchronisées-serveur` | done → done | 1 → plan |

**Epic 8** — Gestion des dialogues et recherche

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `8-1-lister-tous-les-dialogues-du-système-fr80` | done → done | 1 → plan |
| 2 | `8-2-rechercher-des-dialogues-nom-personnage-lieu-thème-fr81` | done → done | 1 → plan |
| 3 | `8-3-filtrer-les-dialogues-par-métadonnées-date-auteur-statut-fr82` | done → done | 1 → plan |
| 4 | `8-4-trier-les-dialogues-alpha-date-taille-fr83` | done → done | 1 → plan |
| 5 | `8-5-créer-des-collections-dossiers-de-dialogues-fr84` | done → done | 1 → plan |
| 6 | `8-6-indexer-les-dialogues-pour-recherche-rapide-1000-fr85` | done → done | 1 → plan |
| 7 | `8-7-afficher-les-métadonnées-dun-dialogue-nodes-coût-last-edited-fr86` | done → done | 1 → plan |
| 8 | `8-8-valider-en-batch-plusieurs-dialogues-fr87` | done → done | 1 → plan |
| 9 | `8-9-générer-en-batch-depuis-plusieurs-nœuds-de-départ-fr88` | done → done | 1 → plan |

**Epic 9** — Variables et intégration systèmes de jeu

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `9-1-définir-variables-et-flags-dans-dialogues-v10-fr89` | done → done | 1 → plan |
| 2 | `9-2-définir-conditions-de-visibilité-sur-nœuds-si-variable-x-y-affiche` | done → done | 1 → plan |
| 3 | `9-3-définir-effets-déclenchés-par-choix-joueur-set-variable-unlock-fla` | done → done | 1 → plan |
| 4 | `9-4-preview-scénarios-avec-différents-états-de-variables-fr92` | done → done | 1 → plan |
| 5 | `9-5-valider-références-variables-détecter-variables-non-définies-fr93` | done → done | 1 → plan |
| 6 | `9-6-intégrer-stats-systèmes-de-jeu-attributs-personnage-réputation-v30` | done → done | 1 → plan |

**Epic 10** — Gestion de session et sauvegarde

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `10-1-restaurer-session-après-crash-navigateur-fr96` | backlog → — | aucun |
| 2 | `10-2-sauvegarder-manuellement-le-progrès-dialogue-fr97` | backlog → — | aucun |
| 3 | `10-3-commiter-changements-dialogue-vers-dépôt-git-workflow-externe-fr9` | backlog → — | aucun |
| 4 | `10-4-détecter-changements-non-sauvegardés-et-avertir-avant-navigation-` | backlog → — | aucun |
| 5 | `10-5-voir-versions-précédentes-dialogue-historique-basique-mvp-fr100` | backlog → — | aucun |
| 6 | `10-6-voir-historique-détaillé-modifications-dialogue-v20-fr101` | backlog → — | aucun |

**Epic 11** — Onboarding et guidance

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `11-1-accéder-wizard-onboarding-pour-première-création-dialogue-v10-fr1` | backlog → — | aucun |
| 2 | `11-2-accéder-documentation-et-tutoriels-in-app-fr103` | backlog → — | aucun |
| 3 | `11-3-recevoir-aide-contextuelle-basée-sur-actions-utilisateur-fr104` | backlog → — | aucun |
| 4 | `11-4-accéder-dialogues-dexemple-pour-apprentissage-fr105` | backlog → — | aucun |
| 5 | `11-5-détecter-niveau-compétence-utilisateur-et-adapter-ui-power-vs-gui` | backlog → — | aucun |
| 6 | `11-6-activer-mode-avancé-pour-contrôle-complet-power-users-fr107` | backlog → — | aucun |
| 7 | `11-7-activer-mode-guidé-avec-wizard-étape-par-étape-nouveaux-utilisate` | backlog → — | aucun |
| 8 | `11-8-détecter-automatiquement-persona-mathieu-et-activer-mode-guidé-op` | backlog → — | aucun |
| 9 | `11-9-wizard-optimisé-pour-création-premier-dialogue-persona-mathieu-v1` | backlog → — | aucun |
| 10 | `11-10-assistance-contextuelle-renforcée-pour-persona-mathieu-v10` | backlog → — | aucun |
| 11 | `11-11-valider-expérience-premier-run-complète-objectif-30min-v10` | backlog → — | aucun |

**Epic 12** — Expérience utilisateur et workflow

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `12-1-prévisualiser-structure-estimée-nœuds-avant-génération-llm-dry-ru` | backlog → — | aucun |
| 2 | `12-2-comparer-deux-nœuds-dialogue-côte-à-côte-fr110` | backlog → — | aucun |
| 3 | `12-3-accéder-raccourcis-clavier-pour-actions-courantes-fr111` | backlog → — | aucun |

**Epic 13** — Monitoring et analytics

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `13-1-monitorer-métriques-performance-système-temps-génération-latence-` | backlog → — | aucun |
| 2 | `13-2-voir-tendances-performance-dans-le-temps-dashboard-analytics-fr11` | backlog → — | aucun |

**Epic 14** — Accessibilité

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `14-1-naviguer-éditeur-graphe-avec-clavier-tab-arrow-keys-enter-escape-` | backlog → — | aucun |
| 2 | `14-2-afficher-indicateurs-focus-visibles-pour-navigation-clavier-fr115` | backlog → — | aucun |
| 3 | `14-3-personnaliser-contraste-couleurs-wcag-aa-minimum-fr116` | backlog → — | aucun |
| 4 | `14-4-supporter-lecteurs-décran-avec-aria-labels-v20-fr117` | backlog → — | aucun |

**Epic 15** — RLM Context Selector (Sélection Automatique Contexte GDD)

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `15-1-service-rlm-contextselector-outils-gdd-gddtoolsprovider-fondation` | backlog → — | aucun |
| 2 | `15-2-extension-contextfieldmanager-avec-section-filters` | backlog → — | aucun |
| 3 | `15-3-endpoint-api-select-context` | backlog → — | aucun |
| 4 | `15-4-toggle-auto-selection-ui-affichage-justifications` | backlog → — | aucun |
| 5 | `15-5-mode-override-lock` | backlog → — | aucun |
| 6 | `15-6-fallback-gracieux-tests-e2e` | backlog → — | aucun |

**Epic 16** — Implémentation ADR-008 – Pipeline document canonique Unity JSON

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `16-1-schéma-json-v1-1-0-et-choiceid-fondations` | done → done | 1 → plan |
| 2 | `16-2-backend-document-get-put-revision-409` | done → done | 1 → plan |
| 3 | `16-3-backend-layout-sidecar-concurrence` | done → done | 1 → plan |
| 4 | `16-4-frontend-sot-document-layout-projection-ids-stables` | done → done | 1 → plan |
| 5 | `16-5-migration-choiceid-lecture-tolérante-refus-sans-choiceid` | done → done | 1 → plan |
| 6 | `16-6-tests-golden-e2e-perf-non-régression` | done → done | 2 → 1 plan |

**Epic 17** — Expérience mobile et responsive (web)

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `17-1-shell-responsive-breakpoints-layout-320px-fr118` | done → done | 1 → plan |
| 2 | `17-2-touch-targets-gestes-graphe-équivalents-souris-fr119` | done → done | 1 → plan |
| 3 | `17-3-panneaux-contexte-éditeur-narrow-drawers-fr120` | done → done | 1 → plan |
| 4 | `17-4-clavier-logiciel-safe-areas-renfort-mobile-fr118-120` | done → done | 1 → plan |
| 5 | `17-5-pwa-install-manifest-option-fr121` | done → done | 1 → plan |
| 6 | `17-6-typographie-densite-adaptive-panneaux-onglets-fr118` | done → done | 1 → plan |
| 7 | `17-7-selecteur-dialogue-toolbar-narrow-suppression-colonne-gauche-fr12` | done → done | 1 → plan |
| 8 | `17-8-fix-usenarrowinlinesize-ref-tardive-dette-technique` | done → done | 1 → plan |
| 9 | `17-9-extraire-sous-composants-grapheditorheader-tri-state` | done → done | 1 → plan |
| 10 | `17-10-extraire-hook-usegraphtoolbartristate-tri-state` | done → done | 1 → plan |
| 11 | `17-11-hardening-tests-grapheditorheader-anti-double-mount` | done → done | 1 → plan |

**Epic 18** — Édition in-situ du dialogue dans le nœud

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 4 | `18-4-annulation-updatenode-transactionnel-et-coalescence-undo-fr126` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| 8 | `18-8-indicateur-de-synchronisation-et-annonce-accessible-ux-dr4` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| "5a" | `18-5a-champ-decriture-seul-teste-hors-graphe-fr122-fr126` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| "5b" | `18-5b-monter-le-champ-dans-le-bloc-et-la-carte-verrouiller-le-panneau-` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| 6 | `18-6-editer-le-texte-des-reponses-pj-dans-le-noeud-fr124-fr126` (rangée dans le bloc epic-20) | done → done | 2 → 1 plan |
| 7 | `18-7-editer-le-speaker-et-le-titre-dans-le-noeud-fr125-fr126` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| 9 | `18-9-clavier-pattern-composite-focus-visible-curseur-a-la-creation-fr1` (rangée dans le bloc epic-20) | done → done | 2 → 1 plan |
| 11 | `18-11-non-regression-perf-export-selection-multiple-noeuds-pending` (rangée dans le bloc epic-20) | done → done | 1 → plan |
| 1 | `18-1-densite-adaptative-replique-integrale-et-titre-rendu-fr123` | done → **dropped ?** (Q4) | aucun : plan minimal |
| 2 | `18-2-reponses-pj-affichees-en-lignes-dans-le-noeud-fr124` | done → **dropped ?** (Q4) | aucun : plan minimal |
| 3 | `18-3-synchro-descendante-store-vers-panneau-sur-les-champs-texte-fr127` | done → **dropped ?** (Q4) | aucun : plan minimal |
| 10 | `18-10-edition-in-situ-au-tactile-sur-viewport-etroit-fr128` | done → **dropped ?** (Q4) | aucun : plan minimal |

**Epic 20** — Refonte « Scène » — une scène, un texte, trois vues

| id | v6_key | statut v6 → v7 | fichiers de build → plan |
|---|---|---|---|
| 1 | `20-1-conversion-texte-blocs-et-export-golden-en-ci` | done → done | 2 → 1 plan |
| 2 | `20-2-preuve-de-performance-cartes-360-flux-lr-paliers` | done → done | 1 → plan |
| 3 | `20-3-tokens-en-variables-css-theme-nuit` | done → done | 1 → plan |
| 4 | `20-4-fiche-de-scene-dans-le-document-fr131` | done → done | 3 → 1 plan |
| 5 | `20-5-enveloppe-entete-classeur-barre-de-vue-barre-detat-fr137` | done → done | 4 → 1 plan |
| 28 | `20-28-reprise-du-journal-apres-plantage` | done → done | 1 → plan |
| 25 | `20-25-tiroir-contexte-fiches-du-gdd-palette` | done → done | 3 → 1 plan |
| 6 | `20-6-vue-script-fr132` | done → done | 2 → 1 plan |
| 7 | `20-7-graphe-cartes-de-texte-et-flux-gauche-droite-fr136` | done → done | 2 → 1 plan |
| 8 | `20-8-tests-en-sorties-et-liens-hors-champ-fr136` | done → done | 2 → 1 plan |
| 9 | `20-9-lentille-technique-et-popovers-ancres-fr136` | done → done | 3 → 1 plan |
| 10 | `20-10-etats-transverses` | done → done | 1 → plan |
| 24 | `20-24-jouer-fr146` | done → done | 3 → 1 plan |
| 26 | `20-26-accueil-scenes-reprise-et-fonctions-de-liste` | done → done | 3 → 1 plan |
| 27 | `20-27-reglages-voix-et-templates` | done → done | 3 → 1 plan |
| 11 | `20-11-emplacement-a-ecrire-et-options-sur-place-fr133-fr134` | done → done | 4 → 1 plan |
| 12 | `20-12-remplir-et-revoir-en-serie-fr141` | backlog → — | aucun |
| 13 | `20-13-reecrire-une-selection-fr135` | backlog → — | aucun |
| 14 | `20-14-diagnostics-relecture-aide-clavier-fr138` | backlog → — | aucun |
| 21 | `20-21-discuter-dune-replique-avec-lia-fr144` | backlog → — | aucun |
| 22 | `20-22-demander-depuis-la-palette-interface-et-gdd-fr145` | backlog → — | aucun |
| 15 | `20-15-retrait-du-panneau-de-droite` | backlog → — | aucun |
| 16 | `20-16-papier-taille-mesure-focus-fr139` | backlog → — | aucun |
| 17 | `20-17-journal-dedition-versions-variantes-provenance-fr140` | backlog → — | aucun |
| 18 | `20-18-telephone-tactile-et-petits-gestes` | backlog → — | aucun |
| 19 | `20-19-mecanique-tiree-des-catalogues-fr142` | backlog → — | aucun |
| 20 | `20-20-ambiance-teinte-de-lieu-portraits-couvertures-fr143` | backlog → — | aucun |
| 23 | `20-23-notes-dintention-experience-mesuree-fr144` | backlog → — | aucun |
