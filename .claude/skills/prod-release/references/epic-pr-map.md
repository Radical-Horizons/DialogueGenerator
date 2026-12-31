# Jalons epic — merges PR → semver

**Règle** : 1 PR epic mergée = **+1 mineure** (1.0.0 → 1.1.0 → … → 1.7.0). Numéro d'epic ≠ numéro de version.

| Tag | Semver | PR | Epic | Commit | Date |
|-----|--------|-----|------|--------|------|
| `v1.1.0` | 1.1.0 | #5 | Epic 1 — Génération | `1e7c100b` | 2026-02-21 |
| `v1.2.0` | 1.2.0 | #25 | Epic 2 — Graphe | `bccc8fcb` | 2026-03-13 |
| `v1.3.0` | 1.3.0 | #27 | Epic 3 — Contexte | `81a00d59` | 2026-03-30 |
| `v1.4.0` | 1.4.0 | #33 | Epic 4 — Validation QA | `f6cc4fd0` | 2026-04-10 |
| `v1.5.0` | 1.5.0 | #39 | Epic 17 — Responsive/PWA | `03729b00` | 2026-06-04 |
| `v1.6.0` | 1.6.0 | #43 | Epic 9 — Variables | `a73255ce` | 2026-06-10 |
| `v1.7.0` | 1.7.0 | #46 | Epic 5 — Export Unity | `2c5a1ed8` | 2026-06-21 |
| `v1.7.1` | 1.7.1 | — | patch main post–Epic 5 | `2dcf3a24` | 2026-06-26 |
| `v1.7.2` | 1.7.2 | — | patch main (playthrough + GDD sync) | `60c779ec` | 2026-07-06 |
| `v1.8.0` | 1.8.0 | Epic 7 | Epic 7 — Collaboration / RBAC | `1ccce9d2` | 2026-07-20 |
| `v1.8.1` | 1.8.1 | — | patch main (login /login isLoading) | `8ed1fcbe` | 2026-07-21 |
| `v1.8.2` | 1.8.2 | — | patch main (silent model migrate + budget quota) | `7732ec87` | 2026-07-23 |
| `v1.8.3` | 1.8.3 | — | patch main (OpenRouter + admin unifié) | `ecfa11ae` | 2026-07-23 |
| `v1.8.4` | 1.8.4 | — | patch main (recherche GDD inter-onglets + sync) | `0fb49e8e` | 2026-07-25 |
| `v1.9.0` | 1.9.0 | Epics 6 + 8 | PR #82 — refonte UI 2026, design system, options côte à côte | `c0829271` | 2026-10-29 |
| `v1.9.1` | 1.9.1 | — | patch main — corrections de recette v1.9.0 (PR #84, #85, #87) | `993cbf88` | 2026-11-11 |
| `v1.9.2` | 1.9.2 | — | patch main | `12285d4b` | 2026-11-12 |
| `v1.9.3` | 1.9.3 | #92 | patch — autosave stable, mustExist | `37145f0d` | 2026-11-12 |
| `v1.9.4` | 1.9.4 | #93 | patch — guillemets doublés des répliques à didascalie | `aa472ff8` | 2026-11-18 |
| `v1.9.5` | 1.9.5 | #94 | patch — titres dans la bibliothèque | `3a80d410` | 2026-11-18 |
| `v1.10.0` | 1.10.0 | #95–#98 | suites de dialogue depuis le graphe (PJ/PNJ du dialogue, reste du dialogue lu, contexte GDD, cache de prompt) | `2809a302` | 2026-11-19 |
| `v1.10.1` | 1.10.1 | #100 | patch — action du PJ « *[Vous …]* » recollée | `a5680ed9` | 2026-11-19 |
| `v1.11.0` | 1.11.0 | #101 | modèles GPT-6.x par rôles, défaut GPT-6.2 Sol | `a853c503` | 2026-11-19 |
| `v1.12.0` | 1.12.0 | #102 | disposition et tracé des fils du graphe (Voknir) | `f9aa1515` | 2026-11-19 |
| `v1.13.0` | 1.13.0 | #103–#162 | Epic 20 en cours (refonte « Scène » : fiche, enveloppe, Script, cartes de texte, écriture dans la carte) + correctifs lot/export | merge de `release/v1.13.0` | 2026-12-09 |
| `v1.13.1` | 1.13.1 | #164–#165 | Correctifs : un flag invalide n'empêche plus l'autosave en brouillon ; texte lisible aux paliers « lire » et « situer » | merge de `release/v1.13.1` | 2026-12-09 |
| `v1.14.0` | 1.14.0 | #167–#219 | Epic 20 terminée (refonte « Scène ») : emplacement à écrire et options sur place, lots et revue en série, réécriture CTRL+K, diagnostics, discussion avec l'IA, journal et Versions, thème Papier, Réglages et profils, accueil des scènes, ancien éditeur masqué, téléphone et tactile, mécaniques tirées des catalogues, ambiance (teintes, portraits, couvertures), notes d'intention (case des Réglages) | merge de `release/v1.14.0` | 2026-12-19 |
| `v1.14.1` | 1.14.1 | #221 | patch — portraits retrouvés par le nom du locuteur dans l'accueil des scènes (scènes sans fiche) | merge de `release/v1.14.1` | 2026-12-19 |
| `v1.14.2` | 1.14.2 | #223, #224 | patch — lieu déduit des anciennes scènes (marque DÉDUIT), décors, cartes écartées des couvertures, portrait du PJ en couverture | merge de `release/v1.14.2` | 2026-12-19 |
| `v1.14.3` | 1.14.3 | #226 | patch — accueil des scènes : filtres fixes sous le titre, REPRENDRE défile avec la liste, extrait coupé net | merge de la PR #226 (bump inclus) | 2026-12-19 |
| `v1.14.4` | 1.14.4 | PR `release/v1.14.4` | patch — lot de scène : les répliques générées se posent (le `choiceId` des réponses part au serveur) ; rétrospective de l'epic 20 | merge de la PR (bump inclus) | 2026-12-23 |
| `v1.14.5` | 1.14.5 | PR `release/v1.14.5` | patch — aucun texte payé perdu (story 20.29, PR #232) : reprise de lot, rechargement, options, rejet annulé, versions | merge de la PR (bump inclus) | 2026-12-23 |
| `v1.14.6` | 1.14.6 | PR `release/v1.14.6` | patch — historique après « SUITE », droits d'édition avant génération, notes d'intention des lots, renommage des options masquées (PR #234) | merge de la PR (bump inclus) | 2026-12-23 |
| `v1.14.7` | 1.14.7 | branche `hotfix/1.14.7`, puis PR vers `main` | patch de sécurité — invité refusé par défaut (`api/authz.py`), budget et plafond des routes payantes, journaux réservés à l'admin, regex du slop retirées, worker gunicorn jamais recyclé, déploiement avec sauvegarde | déployée depuis le tag `v1.14.6` par `-GitRemoteBranch hotfix/1.14.7` | 2026-12-24 |
| `v1.15.0` | 1.15.0 | PR #266 | ancien éditeur retiré, app plus légère, chaîne LLM et données fiabilisées | merge de `release/v1.15.0` (`9656d1017`) | 2026-12-25 |
| `v1.16.0` | 1.16.0 | #267–#276 | chantier dette technique (PR #273) : conflits réunis sans perte de texte, coûts comptés une fois, scènes fermées aux invités par défaut, export Unity non conforme refusé, une seule chaîne de génération ; flags sans doublon ; Python 3.13 | merge de `release/v1.16.0` | 2026-12-27 |
| `v1.16.1` | 1.16.1 | #278–#282 | GDD à jour depuis Notion, aide depuis tous les écrans (story 11.2), illustration d'en-tête fondue, CTRL+↵ gardé pendant la lecture d'un lot, coût d'un essai A/B au jour UTC | merge de `data/synchro-gdd-2026-12-27` (`0706be8a8`) | 2026-12-27 |
| `v1.17.0` | 1.17.0 | #285, #286, #288 | explications sur place des réglages, des refus et des erreurs (story 11.3), scène d'exemple « Le passeur du gué » (11.4), lecteur d'écran (14.4) ; epics 10 à 15 fermés | merge de `release/v1.17.0` | 2026-12-28 |
| `v1.17.1` | 1.17.1 | #292, #293 | patch — réglages du prompt pris en compte dans les scènes, « Flag posé » accepte les flags du GDD | `732506603` | 2026-12-28 |
| `v1.18.0` | 1.18.0 | #294–#301 | polish après les epics : prompt recentré sur l'essentiel des fiches, scène au quotidien, un seul vocabulaire, démarrage et graphe plus rapides, droits et quota de l'équipe, Templates en liste, scènes retrouvées après un déplacement du projet | `a0d33723c` | 2026-12-31 |
| `v1.19.0` | 1.19.0 | #303–#306 | montants, budget et quotas en euros ; export Unity refusé sur un lien mort ou un identifiant en double ; grande scène ouverte sur la dernière réplique travaillée ; une scène sans PNJ n'envoie plus la fiche d'Uresaïr ; session expirée annoncée ; portraits dans Jouer | merge de `release/v1.19.0` | 2026-12-31 |

Baseline : `v1.0.0` → `fe9c3374`. Doc complète : `docs/releases/semver-and-tags.md`.

Prochaine mineure → **1.20.0**. Patches entre deux mineures → **1.19.1**, **1.19.2**, …

```powershell
git log --oneline --merges --grep="Epic" -20
git rev-list --count <commit_epic_N>..<commit_epic_N+1>
git rev-list --count v1.7.0..HEAD   # patches depuis dernière mineure
```
