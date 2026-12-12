---
title: "Story 20.27 lot B — écran Profils d'auteur, enregistrement en quittant la scène"
type: 'feature'
created: '2026-12-12'
status: 'done'
baseline_commit: '04c04bc59e8352493c114ef228f517820f2bc572'
route: 'dispatch'
review_loop_iteration: 1
context:
  - '{project-root}/docs/guides/templates-et-profils-auteur.md'
  - '{project-root}/.claude/rules/guest_first_auth.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Voix d'écriture et templates ne se gèrent que dans la page Générer (tiroir de réglages, onglet Templates), que 20.11 doit retirer ; modifier le texte ou le nom d'une voix enregistrée n'existe nulle part. Et quitter une scène autrement que par Réglages n'enregistre rien : prouvé par `useDialogueLoader.leaveScene.test.ts` (2 échecs avant correctif), une frappe dans la fenêtre d'autosave ou pendant un PUT en vol ne part jamais au serveur, et fermer l'onglet hors de la scène la perd (plus d'écouteur `pagehide`).

**Approach:** Un écran `/profils?section=voix|templates` dans la coque de Réglages (en-tête 48 px, colonne 252 px, barre d'état 28 px ; aucun board, README § 13 « non redessiné »). Voix : liste et éditeur qui s'enregistre seul. Templates : le catalogue de `PresetSelector` en mode gestion, avec ses fenêtres existantes. Quitter la scène : `useDialogueLoader` appelle au démontage `saveGraphBeforeLeaving`, qui attend d'abord le PUT en vol ; toute sortie (palette, liens, retour arrière) passe par là.

## Boundaries & Constraints

**Always:**
- Entrées : « Profils d'auteur » du classeur (entre Fiches du GDD et Usage et coûts, README § 4), commande de palette (scène, Fiches, Réglages, Profils), lien de la colonne « Autour des scènes » de Réglages et de Fiches. Section dans l'URL ; absente ou inconnue → Voix.
- **Voix** : trois groupes mono, MES VOIX, ÉQUIPE, VOIX FOURNIES. « Nouvelle voix » crée et ouvre l'éditeur : nom, texte de la voix, Partagée / Privée, Supprimer avec confirmation. Une voix fournie se lit et se duplique (« Dupliquer en voix »), sans s'éditer. Droits = serveur : qui voit une voix peut la modifier (`can_write == can_read`). Texte et nom s'enregistrent 800 ms après la dernière frappe et au blur (modèle `BudgetSettings`) ; barre d'état « ENREGISTREMENT… », « ENREGISTRÉ · HH:MM », « NON ENREGISTRÉ » avec la raison. Après chaque écriture, `useSceneProfileStore.getState().load()`.
- **Templates** : catalogue, filtres, statut partagé/privé, suppression confirmée, Suggestions, Essai A/B, édition (`TemplateEditorModal` : nom = renommer, instructions, configuration, versions et Restaurer). Ni « Appliquer », ni création (elle reste « fiche de scène ▾ › Enregistrer comme template »), ni « Remplacer par la config actuelle ».
- Invité : listes lisibles, aucun champ, aucun bouton d'écriture ni « Lancer » de l'essai A/B ; barre d'état « LECTURE SEULE · INVITÉ ».
- Sous 1024 px, colonnes empilées et cibles de 44 px ; charte de la refonte (un bouton plein au plus, chiffres en mono, raccourcis en CTRL).
- Quitter la scène : une seule voie, l'enregistrement au démontage du graphe ; une erreur reste dite par l'indicateur, on part quand même.
- **Décision (2026-12-12) : `TemplateEditorModal` s'enregistre seul** dès ce lot, aussi sur la page Générer : plus de bouton Enregistrer ni d'Annuler (seul « Fermer », qui enregistre ce qui reste). Nom et instructions 800 ms après la dernière frappe et au blur ; configuration, règles et Restaurer au changement. L'état s'affiche en mono dans la fenêtre (ENREGISTREMENT… / ENREGISTRÉ · HH:MM / NON ENREGISTRÉ + raison). Invité : la fenêtre le dit et n'a aucun champ éditable. Un nom vide est dit en place, sans envoi.
- Spec gardée entière (≈ 2 800 tokens) avec le correctif de départ de scène (décision de l'auteur, 2026-12-12).

**Never:**
- Lot C (règles du jeu, prompt système, nombre de réponses, longueur maximale, région, sous-lieu) ; retirer la page Générer ou son tiroir (20.11).
- Aucune taxonomie de templates nouvelle : la visibilité est un statut. Aucun changement serveur.
- Pas de garde d'enregistrement ajoutée lien par lien.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Voix modifiée | frappe dans le texte, pause 800 ms | `PUT` une fois, ENREGISTRÉ · HH:MM | échec → NON ENREGISTRÉ + message, saisie gardée, renvoi au blur |
| Nom vide | nom effacé | dit en place, aucun envoi | — |
| Voix fournie | clic « Dupliquer en voix » | `POST` d'une copie à moi, éditeur ouvert dessus | échec → message en place |
| Sortie pendant l'autosave | frappe puis CTRL+K › Fiches dans les 50 ms | `saveDialogue` appelé une fois au démontage | échec → indicateur, navigation faite |
| Sortie pendant un PUT | frappe pendant un PUT en vol, puis sortie | second `saveDialogue` après la fin du premier | délai d'attente dépassé → on enregistre quand même |

</frozen-after-approval>

## Code Map

- `frontend/src/hooks/useDialogueLoader.ts` -- autosave à 50 ms (:680), `pagehide`/`visibilitychange` (:500–529) ; ajouter l'effet de démontage.
- `frontend/src/store/utils/saveGraphBeforeLeaving.ts` -- attendre `isSaving` faux (même borne que `handleSave` :760, `API_TIMEOUTS.DOCUMENT_IO + 15 s`) avant la boucle.
- `frontend/src/hooks/useOpenSettings.ts` -- son `await` devient inutile : le garder comme simple navigation (une seule voie).
- `frontend/src/components/settings/` -- modèle de coque : `SettingsPage.tsx` (en-tête, palette, barre d'état), `SettingsSectionsColumn.tsx`, `settingsModel.ts` (`settingsSaveLabel`), `settingsStyles.ts`, `BudgetSettings.tsx` (enregistrement seul).
- `frontend/src/api/authorProfiles.ts` -- list / prebuilt / create / update (nom, contenu, visibilité) / delete. `relation` sur chaque voix.
- `frontend/src/store/sceneProfileStore.ts` -- `load()` à rappeler après écriture.
- `frontend/src/components/generation/AuthorProfilePanel.tsx` -- reste sur la page Générer (applique un texte, pas d'édition) ; s'en inspirer pour la liste et la migration localStorage (`migrateLocalAuthorProfiles`).
- `frontend/src/components/generation/PresetSelector.tsx` -- `readOnly` (:124), catalogue (:619), modales (:462–506), `buildSuggestionRequest` (:59, stores globaux, gardé) ; ajouter un mode gestion (sans Appliquer ni création, `getCurrentConfiguration` absent).
- `frontend/src/components/generation/TemplateEditorModal.tsx` -- `captureSnapshot` → `() => null` et bouton « Remplacer… » masqué (:425).
- `frontend/src/components/generation/TemplateABTestingModal.tsx` -- « ouvrir l'arbre » (:240) suppose le Dashboard : naviguer vers `/?section=graph` après chargement ; masquer le lancement pour l'invité.
- `frontend/src/components/scene/shell/SceneBinder.tsx` (:243), `SceneShell.tsx` (palette), `fiches/GddFichesPage.tsx` / `FichesCategoryColumn.tsx`, `App.tsx` -- entrées et route.
- Tests à étendre : `__tests__/PresetSelector.test.tsx`, `TemplateABTestingModal.test.tsx`, `SceneBinder`/`SceneShell` tests, `SettingsPage.test.tsx` (lien). E2E existants `e2e/templates-*.spec.ts` (page Générer, inchangés).

## Tasks & Acceptance

**Execution:**
- [x] `frontend/src/__tests__/useDialogueLoader.leaveScene.test.ts` -- preuve écrite, rouge avant correctif.
- [x] `saveGraphBeforeLeaving.ts`, `useDialogueLoader.ts`, `useOpenSettings.ts` -- attente du PUT en vol, enregistrement au démontage.
- [x] `frontend/src/components/profiles/profilesModel.ts` -- sections, `profilesHref`, `resolveProfilesSection`.
- [x] `frontend/src/components/profiles/ProfilesPage.tsx` (+ `ProfilesSectionsColumn.tsx`, `VoicesSection.tsx`, `VoiceEditor.tsx`, `TemplatesSection.tsx`) -- écran.
- [x] `TemplateEditorModal.tsx` (+ `__tests__/TemplateEditorModal.test.tsx`) -- enregistrement seul, état mono, invité ; le reste du modal inchangé.
- [x] `PresetSelector.tsx`, `TemplateABTestingModal.tsx` -- mode gestion, invité.
- [x] `App.tsx`, `SceneBinder.tsx`, `SceneShell.tsx`, `SettingsPage.tsx`, `SettingsSectionsColumn.tsx`, `GddFichesPage.tsx`, `FichesCategoryColumn.tsx` -- route et entrées.
- [x] `frontend/src/components/profiles/ProfilesPage.test.tsx`, `VoiceEditor.test.tsx` -- matrice voix, groupes, dupliquer, supprimer, statut, invité, section par URL, mode gestion des templates.
- [x] `e2e/author-profiles.spec.ts` -- classeur › Profils d'auteur ; voix créée, texte modifié relu par `GET`, passée privée, supprimée ; template renommé relu par `GET` puis restauré ; invité en lecture. Nettoyage en `finally`.
- [x] README § 13 (ligne « `/usage`, Profils d'auteur » : cocher la partie Profils), `CLAUDE.md` (une ligne), `docs/guides/templates-et-profils-auteur.md`, `deferred-work.md` (retirer le lot B et la perte au départ de scène).

**Acceptance Criteria:**
- Given une scène ouverte, when l'auteur clique « Profils d'auteur » du classeur, then `/profils` s'ouvre sur Voix et « ‹ Toutes les scènes » revient à l'Accueil.
- Given une voix modifiée sur l'écran, when l'auteur rouvre la fiche de scène, then le sélecteur de voix montre le nouveau nom.
- Given le texte d'une carte modifié, when l'auteur quitte la scène par CTRL+K › Fiches puis ferme l'onglet, then le fichier sur disque contient ce texte.

## Design Notes

Pourquoi au démontage et pas par lien : le store survit à la navigation, donc un aller-retour vers la même scène finit par enregistrer au remontage ; la perte vient d'une session qui se termine hors de la scène, ou d'un chargement d'une autre scène depuis un écran sans écouteur. Le démontage de `GraphEditor` est le seul point par lequel passent toutes les sorties.

## Verification

**Commands:**
- `cd frontend && npx vitest run src/__tests__/useDialogueLoader src/components/profiles src/__tests__/PresetSelector.test.tsx src/components/generation src/components/scene/shell src/components/settings --reporter=dot` -- expected : vert
- `npm --prefix frontend run lint` et `npm --prefix frontend run typecheck` -- expected : zéro erreur
- `npx playwright test e2e/author-profiles.spec.ts e2e/settings.spec.ts` -- expected : vert
- `npm run test:premerge` -- expected : vert

**Manual checks (if no CLI):**
- Captures headless de `/profils` (Voix, Templates, invité) à 1440 et 375 px.

## Implementation Notes

- Poste partagé et chargé : le sous-agent d'implémentation n'a joué que des Vitest ciblés, lint et typecheck ; la session qui dispatche a joué l'e2e (`author-profiles`, `settings`, `templates-edit`, `templates-apply`, 8/8), le premerge et la preuve UI headless. Aucune fenêtre de navigateur, aucun processus tué.
- `e2e/templates-edit.spec.ts` et `templates-apply.spec.ts` cliquaient « Enregistrer comme template » (`template-save-as-btn`), retiré en 41755c2a9 : ils créent désormais le template par l'API. `templates-create.spec.ts`, qui ne teste que ce bouton, est reporté (`deferred-work.md`).

## Spec Change Log

- **2026-12-12 — aucune frappe perdue, onglet fermé compris** (demande de l'auteur, relayée par la session de boucle : « je n'ai jamais vu une perte d'info sur Notion parce que j'aurais fermé un onglet »). Constat prouvé par `frontend/src/__tests__/journalBeforeNetwork.test.ts`, rouge avant correctif : une frappe faite pendant un PUT en vol n'entrait au journal local (20.28) qu'au `saveDialogue` suivant, et une frappe dans la fenêtre d'autosave n'y entrait pas du tout ; onglet fermé ou navigateur tué, elle était perdue. Correctif : `frontend/src/store/graphJournalWriter.ts`, abonnement au store installé une fois dans `graphStore.ts`, copie au journal toute saisie non acquittée au plus `JOURNAL_WRITE_DELAY_MS` (150 ms) après la frappe, et aussitôt à `visibilitychange: hidden` / `pagehide` (écouteurs de module : valent aussi hors scène). Reprise inchangée : `JournalRecoveryBanner`. L'invariant « rien dans `markDirty` » tient (l'écrivain vit hors du store) ; celui d'« une écriture par `saveDialogue` » devient « une écriture coalescée par délai, plus celle du départ de PUT, jamais deux fois le même instantané » (`isJournaled` dans `utils/graphJournal.ts`). Le test d'inventaire `journalRecovery.test.ts` reste vert sans modification. Rejeté : un PUT `keepalive` de plus au `pagehide` (64 Ko, non garanti), déjà tenté par `useDialogueLoader` et qui ne couvre ni le navigateur tué ni le PUT en vol. Reste hors de portée : un navigateur tué moins de 150 ms après la dernière frappe.
- **2026-12-12 — versions d'un template regroupées par séance** (triage n° 2, `intent_gap` resté sans réponse ; tranché ici parce que l'enregistrement automatique, décidé par l'auteur, rendait l'historique inutilisable). Lève pour ce seul point « Aucun changement serveur » : `TemplateService._archive_version` n'archive plus si la dernière version a moins de `VERSION_COALESCE_SECONDS` (10 min) ; une restauration s'archive toujours. Test : `tests/api/test_templates_crud.py::test_template_versions_one_per_writing_session`.

## Review Triage Log

Revue du 2026-12-12 : trois couches (blind-hunter, edge-case-hunter, verification-gap), plus l'e2e joué localement. Itération 1.

| # | Constat | Verdict | Preuve | Route |
|---|---|---|---|---|
| 1 | La liste des versions (et l'historique) de `TemplateEditorModal` n'est relue qu'à l'ouverture : après un enregistrement automatique, pas de « Restaurer » | high | `useEffect` d'ouverture seul appelle `listTemplateVersionsApi` ; e2e `author-profiles.spec.ts:124` en échec (aucun `template-version-restore-*`) | patch |
| 2 | Chaque PUT automatique archive une version (plafond 10) : quelques pauses de frappe évincent les versions utiles | medium | `TemplateService.update_template` appelle `_archive_version` à chaque mise à jour ; la correction (regrouper côté serveur) touche le serveur, exclu par « Aucun changement serveur » | intent_gap → résolu (Spec Change Log) |
| 3 | `handleRestore` ignore un PUT en vol ou en file : le serveur peut garder la saisie, `savedKeyRef` est réécrit avec l'ancien brouillon | medium | minuteur seul coupé ; `finally` de l'envoi en vol réécrit la clé enregistrée | patch |
| 4 | « Fermer » / ÉCHAP / fond avec un nom vide referme et jette description et instructions ; un échec après fermeture n'est dit nulle part | medium | `handleClose` ferme sans attendre ; `saveState` démonté ; l'ancien `handleSubmit` affichait un toast | patch |
| 5 | Démontage du graphe : la voie de sortie ne partage pas les gardes de l'autosave (génération en cours, suppression en cours, graphe vide non modifié) ; des nœuds générés après la sortie restent non enregistrés | medium | `saveGraphOnUnmount` ne lit que `hasUnsavedChanges`/`isSaving` ; `isGenerating` continue dans `generationSlice` après démontage | patch |
| 6 | Un échec de l'enregistrement de sortie n'est dit que dans la console | medium | `.catch` → `console.warn` ; l'indicateur de la scène est démonté | patch |
| 7 | Contrôle d'entrée de `saveGraphOnUnmount` avant la microtâche : un formulaire enfant qui se vide à son démontage arrive trop tard | low | React démonte les effets passifs du parent avant l'enfant ; correction = déplacer le contrôle après la microtâche | patch |
| 8 | Preuve de sortie mince : un seul appel après le PUT en vol non vérifié, `pagehide` inutile ; pas de cas store propre, scène changée, délai dépassé | medium | `useDialogueLoader.leaveScene.test.ts` ; aucun test de `IN_FLIGHT_SAVE_WAIT_MS` | patch |
| 9 | `VoiceEditor` : supprimer pendant un PUT en vol/en file renvoie un PUT sur la voix supprimée ; double clic = deux DELETE | medium | `handleDelete` coupe le minuteur seulement ; pas de garde « en cours » | patch |
| 10 | Statut Partagée/Privée affiché avant la réponse, jamais rétabli en cas d'échec | medium | `changeVisibility` pose la radio, le `catch` de `save` ne la remet pas | patch |
| 11 | `VoiceEditor` au démontage n'enregistre que si le minuteur court : après un échec, changer de voix perd la saisie | medium | effet de démontage conditionné à `timerRef` | patch |
| 12 | Trois façons de reconnaître l'invité (écran vs fenêtres) ; `user` nul → fenêtres modifiables, écran en lecture | low | `ProfilesPage` vs `role === 'guest'` dans `TemplateEditorModal`/`TemplateABTestingModal` | patch |
| 13 | Barre d'état de Templates : garde l'état de la dernière voix | low | seul `VoicesSection` remonte `onSaveStateChange` ; rien ne remet à zéro au changement de section | patch |
| 14 | Sous-titre « n TEMPLATES » absent tant que Templates n'a pas été visité ; « 0 VOIX » après un chargement en échec | low | `templateStore` chargé par `PresetSelector` seul ; `status === 'error'` non lu | patch |
| 15 | Texte de voix > 20 000 caractères : 422 à chaque envoi | low | `AUTHOR_PROFILE_CONTENT_MAX_LENGTH = 20000` ; correction directe `maxLength` | patch |
| 16 | `justCreatedId` jamais remis à nul : resélectionner la voix sélectionne tout son nom | low | `VoicesSection` ; correction directe | patch |
| 17 | « Ouvrir dans le graphe » depuis `/profils`, sauvegarde au démontage de `TemplateEditorModal`, commande de palette Profils des Réglages : non testés | medium | aucun test ne passe `onAbGraphOpened` ni `AB_TREE_HREF` ; aucun `unmount` dans `TemplateEditorModal.test.tsx` ; `SettingsPage.test` ne lit pas la palette | patch |
| 18 | e2e : relecture d'une voix privée par la liste (filtrée par relation pour l'admin fictif) ; Restaurer par `.first()` ; `afterEach` supprime un document jamais créé | low | `list_visible` filtre ; `GET /author-profiles/{id}` lit pour l'admin | patch |
| 19 | Commentaire faux : « `saveDialogue` refuse de partir pendant un autre » | low | `persistenceSlice` met les envois en file (`saveQueue`) | patch |
| 20 | Entrée `deferred-work.md` sur `userInstructions` : « le graphe est enregistré avant de partir » n'est plus exact | low | la sortie enregistre au démontage | patch |
| 21 | `test-tiers.md` ne liste pas `author-profiles.spec.ts` (@smoke) ; fait « Autosave du graphe » de `CLAUDE.md` muet sur le démontage | low | fichiers de contexte agent | defer → corrigé ensuite (liste @smoke complétée, fait CLAUDE.md ajouté) |
| 22 | Logique d'enregistrement seul écrite deux fois (`VoiceEditor`, `TemplateEditorModal`) | low | dette de conception ; refactor en hook non trivial | rejeté |
| 23 | « Ouvrir dans le graphe » remplace le store sans enregistrer une sortie encore en attente | low | fenêtre de quelques secondes, comportement préexistant de `loadDialogueFromRawJson` | rejeté |
| 24 | Scène remplacée pendant l'attente du PUT en vol : la sortie abandonne | low | le chargement suivant passe par `saveBeforeLeaving` ; seul `loadDialogueFromRawJson` y échappe (#23) | rejeté |
| 25 | Fermer l'onglet pendant l'attente du PUT en vol perd la frappe | low | même limite que dans la scène (`keepalive` ne part qu'au `pagehide`, en file derrière le PUT) ; fenêtre = durée d'un PUT | rejeté |
| 26 | Suggestions en mode gestion lisent l'état global de génération et de contexte | false | ce contexte est global à l'app (tiroir Contexte, CLAUDE.md « panneau de contexte global »), pas propre à la page Générer | rejeté |
| 27 | Nom d'une voix fournie > 112 caractères : la copie dépasse 120 | low | noms fournis courts (`config/author_profile_templates.json`) | rejeté |
| 28 | Rechargement des voix sans numéro de séquence | low | bascule invité pendant un chargement : improbable ; correction = garde supplémentaire | rejeté |
| 29 | « génèrera » | false | orthographe rectifiée de 1990, admise | rejeté |
| 30 | La spec nomme `saveGraphBeforeLeaving` au démontage, le code `saveGraphOnUnmount` | low | correction = éditer la spec | rejeté |
