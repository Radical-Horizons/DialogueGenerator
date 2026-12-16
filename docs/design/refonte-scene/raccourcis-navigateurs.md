# Raccourcis de la scène × navigateurs (story 20.14)

Table du README § 8, vérifiée dans Chrome, Edge, Firefox (onglet) et en PWA installée.
Source unique des raccourcis : `frontend/src/components/shared/generalShortcuts.ts` (aide « ? »,
Réglages › Raccourcis, palette).

Légende : **auto** = couvert par une spec Playwright headless (nom de la spec) ; **unit** = couvert
par Vitest (jsdom, indépendant du navigateur) ; **☐** = à cocher à la main.

| Raccourci | Risque navigateur | Chrome | Edge | Firefox | PWA |
|---|---|---|---|---|---|
| `?` hors champ (aide) · caractère dans un champ | aucun connu | auto (`scene-health`) | auto (`scene-health`, `PW_EDGE=1`) | ☐ | ☐ |
| ALT+1 / 2 / 3 | ALT seul relâché ouvre les menus (Firefox) | auto (`scene-health`, `scene-script`, `scene-play`) | ALT+1 auto (`scene-health`) ; ALT+2 / 3 ☐ | ☐ | ☐ |
| CTRL+K (palette, réécriture) | CTRL+K = barre de recherche (Firefox, Chrome sans focus page) | auto (`scene-rewrite`) | ☐ | ☐ | ☐ |
| CTRL+J (aller à) | CTRL+J = téléchargements (Chrome, Edge, Firefox) | ☐ | ☐ | ☐ | ☐ |
| CTRL+, (Réglages) | aucun connu | auto (`settings`) | ☐ | ☐ | ☐ |
| CTRL+\ (Focus) | aucun connu | unit (`SceneShell.test`) | ☐ | ☐ | ☐ |
| CTRL+↵ · CTRL+MAJ+↵ | aucun connu | auto (`write-slot-streaming`, `scene-lot`) | ☐ | ☐ | ☐ |
| CTRL+Z / CTRL+Y / CTRL+MAJ+Z | aucun (pris dans les champs `data-store-undo`) | auto (`scene-rewrite`) | ☐ | ☐ | ☐ |
| CTRL+→ (réécriture) | aucun connu | unit (`useRewriteKeys`) | ☐ | ☐ | ☐ |
| ALT+N (nouvelle scène) | ALT+N peut ouvrir un menu (Firefox) | ☐ | ☐ | ☐ | ☐ |
| TAB / MAJ+TAB (Script, cartes, revue) | aucun | auto (`scene-keyboard`, `scene-lot`) | ☐ | ☐ | ☐ |
| L, P, W / A / S / D (Graphe) · 1–9, R, D, J, G, RETOUR ARRIÈRE (Jouer) · J, K, G, R (revue) | aucune touche seule n'agit depuis un champ | unit (`singleKeyShortcuts.textarea.test`) + auto (`scene-play`, `scene-lot`) | ☐ | ☐ | ☐ |
| ÉCHAP | ferme d'abord la couche la plus proche | auto (`scene-health`, `scene-rewrite`) | auto (`scene-health`) | ☐ | ☐ |

Rejouer la colonne Edge : `PW_EDGE=1 npx playwright test e2e/scene-health.spec.ts --project=msedge`
(Edge installé sur le poste ; la CI Linux n'a que Chromium).
