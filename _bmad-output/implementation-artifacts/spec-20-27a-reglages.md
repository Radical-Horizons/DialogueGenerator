---
title: 'Story 20.27 lot A — écran Réglages, retrait de la modale Options'
type: 'feature'
created: '2026-12-12'
status: 'draft'
route: 'dispatch'
review_loop_iteration: 0
context:
  - '{project-root}/docs/design/refonte-scene/Reglages.dc.html'
  - '{project-root}/.claude/rules/guest_first_auth.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Les réglages vivent dans la modale Options (9 onglets, bouton « Appliquer »), hors de la coque Scène et contraire au principe « tout s'enregistre seul ». 20.11 ne peut retirer la page Générer que si chaque réglage a sa place.

**Approach:** Un écran `/reglages?section=…` dans la coque du board `Reglages` (en-tête 48 px, colonne de 252 px, barre d'état 28 px), avec quatre sections : Modèles et budget, Notion et GDD, Raccourcis, Compte. Apparence arrive avec 20.16. Les composants des onglets y sont réutilisés, le quota s'enregistre seul, et la modale est retirée. Lots B (Profils d'auteur) et C (réglages de la page Générer) sont reportés (`deferred-work.md`).

## Boundaries & Constraints

**Always:**
- Répartition (README § 13) :
  - **Modèles et budget** : modèle par défaut (`llmStore`, celui de MODÈLE), budget, organisation du prompt et prévisualisation, Prompts, Usage IA, Logs.
  - **Notion et GDD** : Notion avec sa bannière de reprise, Contexte, Métadonnées, Vocabulaire & Guides, « Réinitialiser » (`resetToDefault`).
  - **Raccourcis** : la table `GENERAL_SHORTCUTS`.
  - **Compte** : identifiant, « Changer mon mot de passe », Déconnexion, et lien Administration pour l'admin actif.
- Aucun bouton Enregistrer ni Appliquer. Le quota s'enregistre 800 ms après la dernière frappe valide et au blur. Un quota invalide est dit en place, sans envoi. La barre d'état affiche « ENREGISTREMENT… », puis « ENREGISTRÉ · HH:MM » (mono), ou « NON ENREGISTRÉ » avec la raison.
- Entrées : CTRL+, (scène, page `/`, Fiches), lien « Réglages CTRL+, » du classeur et de la colonne Fiches, commande « Réglages » de la palette, bouton « Réglages » de l'en-tête de `/`. « réglages du budget » ouvre `section=modeles`.
- La section se lit dans l'URL ; une section absente ou inconnue renvoie à Modèles et budget. Fil d'Ariane « RÉGLAGES / Section ». Colonne gauche selon le board, sous-titres mono : le nom du modèle ; « n FICHES », ou « REPRISE » quand une sync Notion est reprenable.
- Sous 1024 px, les colonnes s'empilent comme Fiches. Cibles ≥ 24 px, ≥ 44 px sous 1024 px. Raccourcis en CTRL. Charte de la refonte : un seul bouton plein au plus, chiffres en mono.
- Invité : ni entrée, ni CTRL+, (comme aujourd'hui). Par l'URL, l'écran dit « Les réglages demandent un compte » avec Connexion ; Raccourcis reste lisible.

**Never:**
- Ni Apparence, ni Profils d'auteur, ni règles du jeu, prompt système, nombre de réponses ou longueur maximale (lots B et C, 20.16).
- Ne pas réécrire les panneaux réutilisés. Aucune fonction des 9 onglets ne disparaît.
- L'Administration ne change pas.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Quota valide | frappe `25`, pause 800 ms | `PUT` budget une fois, « ENREGISTRÉ · HH:MM » | échec API → « NON ENREGISTRÉ » + message, valeur gardée |
| Quota invalide | `-3` ou `0.001` | message en place, aucun envoi | — |
| Quota inchangé | blur sans modification | aucun envoi | — |
| Section inconnue | `/reglages?section=zz` | Modèles et budget | — |
| Budget atteint | clic « réglages du budget » | `/reglages?section=modeles` | — |

</frozen-after-approval>

## Code Map

- `frontend/src/components/generation/GenerationOptionsModal.tsx` -- source des onglets (`ContextTab`, `GeneralTab`, `ShortcutsTab`, `UsageTab`, `LogsTab`, bannière de reprise Notion, `handlePreview`, `handleDetectAll`) : à éclater dans les sections, puis à supprimer avec son test.
- `frontend/src/components/settings/BudgetSettings.tsx` -- `apply()` par ref : à remplacer par l'enregistrement seul, avec un callback d'état (`saving`/`saved`/`error`) remonté à l'écran.
- `frontend/src/components/fiches/GddFichesPage.tsx`, `FichesCategoryColumn.tsx`, `fichesStyles.ts` -- modèle de coque (en-tête, `SceneSearchButton`, `AccountMenu`, `ScenePalette`, empilement < 1024 px) ; ajouter le lien Réglages et CTRL+,.
- `frontend/src/components/layout/AccountMenu.tsx` -- logique de compte à reprendre (`ChangePasswordModal`, `logout`, Admin si `role === 'admin' && is_active`).
- `frontend/src/components/generation/ModelSelector.tsx` / `store/llmStore.ts` -- modèle par défaut (localStorage `llm-model`).
- `frontend/src/components/shared/generalShortcuts.ts` -- `ctrl+,` : « Ouvrir les réglages ».
- `frontend/src/components/scene/shell/SceneShell.tsx` -- état `settingsOpen` (:256), `openSettings` (:258, ferme d'abord le tiroir), palette (:504) et modale (:687) → `navigate`.
- `frontend/src/components/scene/shell/SceneBinder.tsx` -- bouton Réglages (:246) → `Link`.
- `frontend/src/components/layout/Header.tsx` (:75–126, :378–392, :481–486), `Dashboard.tsx` (:491, gestionnaire vide) -- modale et CTRL+, de la page `/`.
- `frontend/src/components/graph/AIGenerationPanel.tsx` (:72, :797, :863–874) -- « réglages du budget ».
- `frontend/src/components/generation/GddNotionSyncSection.tsx:276` -- texte « rouvrez Options ».
- `frontend/src/index.css:200` -- règle des onglets de la modale, à retirer si elle ne sert plus.
- `frontend/src/App.tsx` -- routes, sur le modèle de `/fiches`.
- Tests touchés : `SceneShell.test.tsx` (:92, :586, :617, :967, :1025, :1048), `AIGenerationPanel.budget.test.tsx` (:19, :86, :150), `GddFichesPage.test.tsx:270`, mocks nuls dans `Header.admin.test.tsx`, `Header.section-nav.test.tsx`, `disclosureArrow.test.tsx`. Aucune spec e2e n'ouvre Options.

## Tasks & Acceptance

**Execution:**
- [ ] `frontend/src/components/settings/settingsModel.ts` -- sections (id, libellé, slug d'URL), `settingsHref(section)`, `resolveSettingsSection` -- source unique des liens.
- [ ] `frontend/src/components/settings/SettingsPage.tsx` (+ `SettingsSectionsColumn.tsx`, `SettingsModelsSection.tsx`, `SettingsNotionSection.tsx`, `SettingsShortcutsSection.tsx`, `SettingsAccountSection.tsx`) -- écran et sections à partir des composants de la modale ; CTRL+K et palette comme Fiches.
- [ ] `frontend/src/components/settings/BudgetSettings.tsx` -- enregistrement seul, tests à jour.
- [ ] `frontend/src/App.tsx` -- route `/reglages` sous `ProtectedRoute`.
- [ ] `SceneShell.tsx`, `SceneBinder.tsx`, `Header.tsx`, `Dashboard.tsx`, `AIGenerationPanel.tsx`, `GddFichesPage.tsx`, `FichesCategoryColumn.tsx`, `generalShortcuts.ts`, `GddNotionSyncSection.tsx` -- entrées vers `/reglages`, modale retirée.
- [ ] Supprimer `GenerationOptionsModal.tsx` et `GenerationOptionsModal.test.tsx` après avoir porté leurs 12 cas.
- [ ] `frontend/src/components/settings/SettingsPage.test.tsx` -- un test par fonction déplacée : modèle, quota (les cas de la matrice), organisation, prévisualisation, Prompts, Usage, Logs, Notion et reprise, Contexte, Métadonnées, Vocabulaire, Réinitialiser, Raccourcis, mot de passe, Déconnexion, Admin seulement pour l'admin, section par URL, invité.
- [ ] Mettre à jour les tests existants de la Code Map.
- [ ] `e2e/settings.spec.ts` -- CTRL+, depuis une scène ouvre Réglages ; les quatre sections ; quota modifié, relu par `GET` et restauré dans `finally` ; « réglages du budget » n'est pas joué en e2e (Vitest).
- [ ] `docs/design/refonte-scene/README.md` § 13 -- cocher « Options, Admin » avec `settings.spec.ts` ; `CLAUDE.md` -- une ligne sur `/reglages`.

**Acceptance Criteria:**
- Étant donné une scène ouverte, quand l'auteur presse CTRL+, ou clique Réglages dans le classeur, alors `/reglages` s'ouvre sur Modèles et budget, et « ‹ Toutes les scènes » revient à l'Accueil.
- Étant donné l'écran Réglages, quand l'auteur change le modèle par défaut, alors MODÈLE de la barre d'état de la scène affiche ce modèle.
- Étant donné le dépôt, quand on cherche `GenerationOptionsModal`, alors il n'apparaît plus nulle part.

## Design Notes

Notion et GDD et Modèles et budget empilent des blocs, chacun sous un titre mono séparé par un filet. Une grille 240 px plus contenu, comme le board Apparence, serrerait le sélecteur de champs. Le choix de section passe par l'URL (`setSearchParams`), sans état local, pour que F5 et le retour arrière fonctionnent.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/components/settings src/components/scene/shell src/components/graph/AIGenerationPanel.budget.test.tsx src/components/fiches src/components/layout --reporter=dot` -- expected : vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected : zéro erreur
- `npx playwright test e2e/settings.spec.ts` -- expected : vert
- `npm run test:premerge` -- expected : vert

**Manual checks (if no CLI):**
- Captures headless de `/reglages`, une par section, à 1440 et à 375 px, comparées au board `Reglages`.
