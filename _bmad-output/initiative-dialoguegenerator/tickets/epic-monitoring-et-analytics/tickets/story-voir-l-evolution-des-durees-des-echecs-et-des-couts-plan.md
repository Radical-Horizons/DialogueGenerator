---
title: "Voir l'évolution des durées, des échecs et des coûts"
type: feature
ticket: '2'
created: '2026-12-25'
status: done
baseline_revision: 'a2f7e148d840b59c40e2d1bc78d967d8265bde1c'
route: full
route_source: auto
risk: low
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - docs/design/refonte-scene/Usage.dc.html
  - docs/design/refonte-scene/README.md
  - docs/design/refonte-scene/Reglages.dc.html
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Traces:** R2

**Problem:** Usage et coûts ne montre dans le temps que le coût du mois en cours, pour son propre compte. Après un changement de modèle, rien ne dit si les générations sont devenues plus lentes, moins fiables ou plus chères.

**Approach:** Ajouter à l'écran de la 13.1, sur les mêmes appels et les mêmes filtres, les écarts avec la période d'avant, trois graphiques par jour et un export CSV, selon le board `Usage` (états `evolution…`).

## Boundaries & Constraints

**Always:**
- Chiffres, écarts, graphiques, historique et export partent des mêmes appels filtrés (période, modèle, compte) : leurs totaux sont égaux.
- **Jour local :** un jour va de minuit à minuit à l'heure du poste de l'auteur, heure d'été comprise, pour tout l'écran et l'export. La 13.1 découpait en temps universel ; budget et fichiers d'usage y restent.
- **Période d'avant :** même nombre de jours, juste avant, mêmes filtres.
- **Part d'échecs :** échecs ÷ tous les appels, interruptions comprises au dénominateur mais jamais comptées comme échecs, comme le chiffre ÉCHECS. C'est le sens donné à « interruptions exclues » dans la story.
- **Graphique du mois en cours :** retiré, remplacé par le coût par jour de la période. Le budget du mois reste en haut.
- **CSV :** une ligne par appel, du plus récent au plus ancien. Colonnes : Date, Action, Modèle, Compte, Scène, Réplique, Tokens envoyés, Tokens reçus, Tokens, Coût ($), Durée (s), Statut. UTF-8 avec BOM, séparateur `;`, virgule décimale sans séparateur de milliers, date `2026-12-11 14:18:05` à l'heure de l'auteur. Un texte qui commence par `=`, `+`, `-` ou `@` est précédé d'une apostrophe.
- **Même fichier pour tous les comptes :** titres de la scène et de la réplique, jamais un identifiant, un extrait de texte, un prompt ni un message d'erreur. Réplique sans titre : cellule vide.
- Invité refusé (403) sur l'export comme sur les autres lectures d'usage.

**Never:**
- Prévisions, annotations, moyennes mobiles, comparaison libre de deux périodes, temps de réponse de l'API, bibliothèque de graphiques.
- Changer le budget, le refus de dépense, l'inscription des appels, ou réécrire un fichier d'usage.
- Étendre l'ancien éditeur (`NodeEditorPanel`, sections Éditer et Graphe de `/`).

## I/O & Edge-Case Matrix

| ID | Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----|----------|--------------|---------------------------|----------------|
| R2 | Séries | 60 jours connus, 2 modèles | Valeurs par jour et écarts exacts | — |
| R2 | Minuit | 23 h 30 à Paris, été et hiver | Compté ce jour-là partout | Fuseau inconnu : 422 |
| R2 | Jour sans appel | Trois jours vides | Trou dans la durée, aucune barre, « aucun appel » | — |
| R2 | Jour sans réussite | Échecs seuls | Trou dans la durée, « aucun appel réussi » ; échecs comptés | — |
| R2 | Rien avant | Période d'avant vide | Une phrase datée sous les six chiffres, aucun écart | — |
| R2 | Mesure absente d'un côté | Moins de 20 réussis avant ou maintenant | Pas d'écart : « avant : 31,2 s » ou « avant : moins de 20 réussis » | — |
| R2 | Beaucoup de modèles | Plus de trois | Les trois plus chers, puis « Autres modèles (n) » hachuré | — |
| R2 | Un modèle filtré | Filtre Modèle | Une couleur, sans légende | — |
| R2 | Longue période | Plus de 366 jours | Graphiques du premier au dernier jour qui a un appel | Année à demi tapée : pas d'échec |
| R2 | Export | 120 appels, trois pages | 120 lignes, total des coûts égal à l'écran | Échec dit à l'écran ; aucun appel : bouton inactif |
| R2 | Scène d'un autre | Deux comptes, un seul peut ouvrir la scène | Export identique à l'octet : titres seuls, ni extrait, identifiant, prompt ni message d'erreur | Invité : 403 |
| R2 | Totaux | Échecs, interruptions, recherche de fiches à plusieurs tours, filtres posés | Même nombre d'appels et même coût pour la somme des jours, les six chiffres, l'historique (toutes pages) et le CSV | — |
| R2 | Changement d'heure | Jours de 23 h et de 25 h à Paris, période d'avant qui les traverse | Bon nombre de jours, aucun appel perdu ni compté deux fois | — |

</frozen-after-approval>

## Code Map

- `services/llm_usage_stats.py` -- `UsageCall`, `filter_calls`, `duration_figures` (médiane, 95 % dès 20 réussis) : à réutiliser tels quels. `calls_in_period` compare en UTC : reçoit le fuseau.
- `services/llm_usage_service.py:582` `get_period_calls` -- marge d'un jour ; un jour local déborde sur deux fichiers UTC, une recherche de fiches sur un troisième : marge de deux jours, bornes `date.min`/`date.max` gardées.
- `api/routers/llm_usage.py` -- `_period_bounds`, `/statistics`, `/history` ; routes en `def` (tenues par `tests/api/test_blocking_handlers_off_loop.py`).
- `services/llm_usage_reply.py` -- `UsageReplyResolver.resolve` : `node_title` d'une réplique `present` sans titre est un **extrait du texte**, puis l'identifiant ; interdit dans l'export.
- `api/authz.py` `GUEST_DENIED_READS` ; `tests/api/test_guest_deny_by_default.py`.
- `api/routers/audit_logs.py:50` `_csv_safe` -- à partager.
- `tzdata` déjà dans `requirements.txt` ; `ZoneInfo` lève aussi `ValueError` et `OSError` sur une clé fantaisiste.
- `frontend/src/components/usage/` -- `UsageDashboard`, `UsageSummary` (`UsageFigures`, `UsageMonthChart` à retirer), `usageModel` (`defaultPeriod` en UTC, `monthDays` à retirer), CSS en requêtes de conteneur (1160 et 640 px).
- `frontend/src/utils/downloadBlob.ts`, `api/sceneBackups.ts` `downloadSceneArchive` -- modèle de téléchargement ; `utils/formatCurrency.ts`.
- `frontend/src/theme/tokenValues.ts` -- couleurs de graphique absentes ; gardes `hardcodedColors.test.ts`, `paperContrast.test.ts`.
- `e2e/usage-durations.spec.ts` -- appels écrits dans `LLM_USAGE_DIR` ; `node scripts/e2e-dummy-llm.cjs`.
- `GET /costs/usage` perd son seul client ; route gardée, hors périmètre.

## Tasks & Acceptance

**Execution:**
- [x] `services/llm_usage_stats.py`, `services/llm_usage_service.py` -- fuseau, série par jour (appels, issues, médiane, coût par modèle), période d'avant -- fonctions pures, communes à tout l'écran
- [x] `services/llm_usage_export.py` (nouveau), `services/csv_cells.py` (nouveau, pris à `audit_logs.py`) -- lignes et format du CSV -- testables sans HTTP
- [x] `services/llm_usage_reply.py` -- titres sans extrait ni identifiant pour l'export
- [x] `api/routers/llm_usage.py`, `api/schemas/llm_usage.py`, `api/authz.py` -- paramètre `timezone` (défaut UTC) sur les trois lectures, `days` et `previous` dans `/statistics`, `GET /llm-usage/export` fermé à l'invité
- [x] `frontend/src/theme/tokenValues.ts` -- famille `chart`, deux thèmes, valeurs du board
- [x] `frontend/src/api/llmUsage.ts`, `components/usage/*` -- écarts, trois graphiques et leurs tableaux, export, jours locaux ; retirer le graphique du mois et `getUsage`
- [x] tests pytest et Vitest de la matrice ; `e2e/usage-evolution.spec.ts` -- filtres, clavier, tableau, export, téléphone, Réglages
- [x] `docs/api/api-contracts-api.md`, `docs/guides/auteur/reglages-et-profils.md` -- contrat, mode d'emploi
- [ ] `CLAUDE.md` -- fait technique (reporté, voir Implementation Notes)

**Acceptance Criteria:**
- R2: WHEN la période, le modèle ou le compte change, the system shall recalculer écarts, graphiques, historique et export sur les mêmes appels.
- R2: WHEN l'auteur atteint un jour à la souris, au doigt ou au clavier (← → Début Fin), the system shall donner sa date et sa valeur, lues aussi par un lecteur d'écran.
- R2: The system shall offrir pour chaque graphique un tableau de tous ses jours, du plus récent au plus ancien, atteignable au clavier.
- R2: The system shall reprendre libellés, ordre et couleurs du board, dans les deux thèmes, dans Réglages et au téléphone, sans débordement horizontal.
- R2: The system shall produire un CSV dont accents, dates et nombres se lisent dans un tableur français.

## Implementation Notes

- **Reste à faire** : l'entrée de `CLAUDE.md`. Reportée : ce fichier d'instructions ne se modifie pas sur la seule demande d'un autre agent ; texte proposé dans `_bmad-output/initiative-dialoguegenerator/deferred-work.md`. Contrat d'API et guide sont à jour.
- Calculs du front dans `components/usage/evolutionModel.ts` (et non `usageEvolution.ts` : même nom que `UsageEvolution.tsx` à la casse près, confondus sous Windows).
- Titre de la scène écrit dans le CSV dès que la scène existe, même si l'appel n'a écrit aucune réplique ou si elle a disparu ; scène sans titre : cellule vide.
- Écart nul : « inchangé ». `previous` vaut `null` quand rien ne peut précéder (année à demi tapée, période à l'envers) : l'écran ne dit alors rien de la période d'avant.
- Coût par modèle : sans colonne TOTAL quand il n'y a qu'une série. Au-delà de 62 jours, les points de la durée ne restent que sur les jours isolés et le jour lu.
- `test:e2e:scene` joue désormais toutes les specs (PR 262, fusionnée ici) : `usage-evolution.spec.ts` n'est inscrite dans aucune liste.

## Plan Change Log

- **2026-12-25, à l'approbation** (réponse de l'utilisateur relayée par la session cheffe : « Oui, approuve ») : jours à l'heure de l'auteur, graphique du mois retiré et règle de la part d'échecs confirmés ; cette règle passe dans le bloc gelé, avec trois preuves de test (totaux égaux, changement d'heure, export identique à l'octet).

## Review Triage Log

| # | Lentille | Constat | Verdict | Suite | Preuve |
|---|---|---|---|---|---|
| 1 | quick | Filtre changé pendant l'export : l'échec n'est jamais dit, un second export peut partir | medium | patch | `setFilter` appelle `exporting.reset()` même en cours, ce qui détache l'observateur ; délai de l'export 120 s |
| 2 | quick | Nom du fichier lu à la fin de l'export : `usage-ia_undefined_undefined.csv` possible | medium | patch | `onSuccess` lit `stats`, indéfini dès que la relecture des chiffres échoue |
| 3 | quick | Au doigt, la bulle reste collée après un défilement ou un glisser | medium | patch | ni `pointercancel`, ni focus, donc jamais de `blur` |
| 4 | quick | La souris qui traverse le graphique efface le jour choisi au clavier | medium | patch | `onPointerLeave` vide `chosen` sans regarder le focus ; `position` repart au dernier jour |
| 5 | quick | Fait technique absent de `CLAUDE.md` | low | defer | fichier d'instructions des agents : inscrit au registre des reports avec le texte proposé |

## Design Notes

- **Jour local contre temps universel** : la story approuvée demande le jour de l'auteur ; l'historique affiche déjà l'heure locale. Tout l'écran y passe d'un coup, sinon un appel de 0 h 30 serait daté du 22 dans la liste et compté le 21 dans le graphique.
- **Une seule lecture** : `days` et `previous` vont dans `/statistics`, pas dans une route de plus. Seuls les jours qui ont un appel sont servis ; le front complète les vides.
- **Couleurs** : bleu, orange et vert du board, vérifiés pour les daltoniens dans les deux thèmes ; « Autres modèles » est hachuré parce que le gris s'y confond avec le vert en Papier.

## Verification

**Commands:**
- `node scripts/getPythonPath.js -m pytest tests/api/test_llm_usage_evolution.py tests/services/test_llm_usage_stats.py tests/services/test_llm_usage_export.py tests/api/test_guest_deny_by_default.py -q` -- expected: vert
- `npm run test:premerge` et `npm --prefix frontend run typecheck` -- expected: vert
- `node scripts/e2e-dummy-llm.cjs e2e/usage-durations.spec.ts e2e/usage-evolution.spec.ts` -- expected: vert

**Contraintes d'exécution:**
- Aucun appel LLM facturé : tout serveur lancé à part a `OPENAI_API_KEY` et `MISTRAL_API_KEY` vidées. Ne jamais lire `.env`. Données d'usage toujours dans un dossier temporaire.
- Dépôt public : ni vraie scène, ni vrai prompt, ni compte réel. Playwright headless seulement, ni `preview_start` ni fenêtre de navigateur ; arrêter ses propres serveurs, jamais un processus d'autrui ; ne pas supposer un poste au repos.
- Tests ciblés pendant le travail ; jamais deux suites pytest complètes à la fois. Ni commit, ni push, ni `git stash` ; travailler dans ce worktree seulement, rien à la main sous `_bmad/`.
