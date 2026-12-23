# Epic 20 — critères de fin à confirmer

Préparé le 2026-12-23 sur la v1.14.6. « Parcours » : test dans un vrai navigateur, sur le vrai serveur avec un modèle factice (`npm run test:e2e:scene`, joué par la CI). Certains parcours simulent les réponses de l'IA (Lot, Réécrire, Discussion, Demander, Relecture, emplacement) ; la génération, le lot et les notes d'intention ont aussi été essayés avec GPT-6 Luna le 2026-12-23, en local.

| Critère | En clair | Stories | Parcours (`e2e/`) |
|---|---|---|---|
| R1 | Écrire une réplique d'un clic, dans le Script et sur la carte | 18.5a, 18.5b | `scene-script`, `scene-graph` |
| R2 | Les cartes montrent la réplique sans la couper à 100 caractères, selon le zoom | 20.7 | `scene-graph` |
| R3 | Lire et écrire les réponses sur place, liens intacts | 20.7, 18.6 | `scene-script`, `scene-graph` |
| R4 | Écrire locuteur et titre dans l'en-tête | 18.7 | `scene-script`, `scene-graph` |
| R5 | Tout s'enregistre seul ; ÉCHAP sort, CTRL+Z annule | 18.4, 18.5a, 18.8, 20.28 | `scene-script`, `scene-states` |
| R6 | Un seul endroit écrit chaque texte | 18.5b à 18.7, 20.15 | `legacy-editor-setting` |
| R7 | Écrire au clavier et au doigt | 18.9, 20.18 | `scene-keyboard`, `scene-mobile` ; **pas de vrai téléphone** |
| R8, R9 | Plus de panneau de droite obligatoire, aucune fonction perdue | 20.9, 20.15, 20.25 | `legacy-editor-setting`, `scene-context-drawer` |
| R10 | La fiche de scène nourrit toutes les générations | 20.4, 20.25 | `scene-context-drawer` ; tests serveur et interface pour l'usage dans chaque appel |
| R11 | Vue Script : un chemin lu et écrit en continu | 20.6 | `scene-script` |
| R12 | Emplacement à écrire : taper ou générer, avec le coût | 20.11, 20.25, 20.29 | `write-slot-streaming`, `scene-paid-text` |
| R13 | Options sur place : garder, réessayer, variante, rejeter | 20.11, 20.17, 20.29 | `scene-paid-text`, `scene-versions` ; reste en tests d'interface |
| R14 | Réécrire une sélection avec CTRL+K | 20.13 | `scene-rewrite` |
| R15 | Graphe à cartes de texte, trois paliers de zoom | 20.7 à 20.9 | `scene-graph` |
| R16 | Barre d'état dont chaque élément ouvre son détail | 20.5, 20.25 | `scene-health`, `scene-context-drawer`, `settings` ; **écart ci-dessous** |
| R17 | Diagnostics continus et relecture à la demande | 20.14 | `scene-health`, `scene-review` |
| R18 | Thème Papier, taille, mesure, Focus | 20.16 | `scene-appearance` |
| R19 | Versions d'une réplique, comparées et restaurées | 20.17, 20.29 | `scene-versions` |
| R20 | Remplir en lot, puis revoir en série | 20.12, 20.29 | `scene-lot`, `scene-paid-text` |
| R21 | Mécaniques tirées des catalogues Unity, renommage global | 20.19 | `scene-graph`, `scene-rename-mechanic` |
| R22 | Teinte du lieu, portraits, couvertures | 20.20 | `scene-ambiance` |
| R23 | « Pourquoi ? » : discuter avec l'IA d'une réplique | 20.21, 20.23 | `scene-discussion` |
| R24 | Demander depuis la palette, réponse sourcée | 20.22 | `scene-ask` |
| R25 | Jouer la scène, forcer une issue, revenir | 20.24 | `scene-play` |

## À trancher par l'auteur

**R16.** Les tokens par réplique, les mots et le temps de lecture s'affichent sans ouvrir de détail. La maquette (`Main.dc.html`) les dessine aussi comme du simple texte. Proposition : aligner le texte de R16 sur la maquette. L'autre option est d'ajouter un détail pour chacun, dans une nouvelle story.

## Réserves connues

- Aucun essai sur un vrai téléphone (R7).
- Aucune génération réelle faite sur le serveur de production.
- Constats de la rétrospective laissés de côté : F11, F15, F16 (défauts), F17, F18 (structure du code).
- Le reste des petits défauts est dans `deferred-work.md`, trié le 2026-12-23.
