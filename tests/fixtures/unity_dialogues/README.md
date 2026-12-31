# Golden de l'export Unity

Référence de sortie de l'export Unity (Story 20.1, risque R-01 du plan de test de l'epic 20).
Deux tests `p0` lisent cette arborescence et échouent sur le moindre caractère différent :

- `frontend/src/__tests__/unityExport.golden.test.ts` : ce que l'éditeur enregistre ;
- `tests/services/test_unity_export_golden.py` : ce que le serveur livre au jeu.

Les deux tournent dans la CI de PR (Vitest sans `VITEST_FULL`, pytest `not slow`) et le
pytest dans `npm run test:backend:smoke`.

## Entrées (`inputs/`)

Copies octet pour octet, renommées en ASCII, sauf `passeur-du-gue.json`, écrit pour le golden. `inputs/.gitattributes` les soustrait à la
normalisation `eol=lf` du dépôt : le forgeron et les Plis d'ossements sont en CRLF.

| Fichier | Source (dépôt principal) | Ce qu'il couvre |
|---|---|---|
| `forgeron-itinerant.json` | `Assets/Dialogue/rencontre_avec_le_forgeron_itinérant.json` | 19 nœuds, 48 tests, métadonnées éditeur (`status`, `contextGddHash`…), test au niveau du nœud (`START`), choix vides `__idx_N` |
| `voknir-atelier-cartographe.json` | `Assets/Dialogue/voknir_latelier_du_cartographe.json` | import Notion, `title` en tête, `*[Vous`, choix à la fois testés et ciblés |
| `rencontre-plis-ossements.json` | `Assets/Dialogue/rencontre_dans_les_plis_dossements.json` | 11 nœuds, 21 tests, espace insécable |
| `offre-sous-les-braises.json` | `Assets/Dialogue/Loffre_sous_les_braises.json` | instantané de contexte GDD (`gddContextSelectionsSnapshot`, empreintes) |
| `nef-centrale.json` | ancien `data/interactions/rencontre_dans_la_nef_centrale_unity.json` (LF), retiré du dépôt : ce fichier en est la copie exacte | artefact d'un seul nœud (id uuid) dont `line` contient un tableau JSON sous forme de chaîne ; gardé pour l'enveloppe du tableau nu (forme legacy, sans `schemaVersion`) |
| `passeur-du-gue.json` | écrit pour la story 20.8, au modèle actuel (réponses uniques, test = 4 issues) | une issue à `END`, un test en partie écrit, un test sans aucune suite |

Toute nouvelle entrée déposée dans `inputs/` est prise d'office par les deux tests ; sans
attendu, ils échouent en demandant `UPDATE_GOLDEN=1`.

`frontend/src/__tests__/dialogueLineRoundTrip.test.ts` lit aussi ces entrées : chaque `line`
et texte de réponse doit survivre à l'aller-retour réplique ↔ blocs. Le même contrôle sur
`Assets/Dialogue/` (hors CI) : `node scripts/dialogue-roundtrip-local.cjs [--source <dossier>]`.

## Attendus (`expected/<chemin>/`)

Un seul rendu livre au jeu, celui du document enregistré (`services/unity_export_rendering.py`) ;
les attendus figent ce qu'il rend, avant et après un passage par l'éditeur :

| Chemin | Test | Code exercé |
|---|---|---|
| `export-fichier` | pytest | `render_persisted_export` et `render_deliverable_export` sur le fichier tel quel : aperçu, validation, export par lot, téléchargement et archive rendent ce texte. Refusé par le schéma : `.error.txt` |
| `front-canonique` | Vitest | le document que l'éditeur envoie au `PUT` après ouverture, sans rien toucher : `loadDialogueByDocumentId` (scène sans layout) puis `buildSavePayload` |
| `export-apres-edition` | pytest | `front-canonique` passé par le vrai `PUT /documents/{id}`, puis `GET /dialogues/{id}/download` : ce que reçoit le jeu d'une scène ouverte dans l'éditeur |

`<fixture>.json` contient la sortie telle quelle ; si le rendu refuse l'entrée,
`<fixture>.error.txt` fige l'erreur (`Type: message`). Seule la Nef centrale est refusée (id uuid
nu, voir plus bas). La comparaison porte sur le texte UTF-8, fins de ligne ramenées à LF. Aucune
normalisation JSON : l'ordre des clés et l'indentation font partie du contrat. Un attendu sans
fixture, ou rangé sous un chemin inconnu (ou hors de tout chemin, directement sous `expected/`),
fait échouer le pytest.

`front-canonique` est à la fois un attendu (il fige ce que l'éditeur enregistre) et l'entrée
d'`export-apres-edition` : l'aller-retour ouvrir → enregistrer → livrer est ainsi testé de bout en
bout, sans e2e. `test_opening_a_scene_does_not_change_its_export` compare les deux livraisons : ouvrir
une scène ne change rien à son fichier de jeu, hors la `targetNode` d'un choix testé (`END` au
départ, retirée puis reposée ; six choix de Voknir visaient une réplique que leurs issues
remplacent).

## Figé : ce qui est voulu, ce qui reste

Voulu, figé tel quel :

- **Nef centrale refusée** : artefact de l'ancien stockage `data/interactions/` (obsolète),
  un seul nœud à id uuid dont `line` contient tout le dialogue en chaîne JSON. Le refus
  vient de l'id ; l'exporter produirait un nœud illisible dans Unity.
- **Noms de test périmés** (`Raison`, `Force`…, absents de Notion) : l'export réel refuse ces scènes.
  Le pytest neutralise le catalogue pour ne figer que le format ; le refus est testé par
  `test_unity_export_integrity.py`.
- **Choix testé et ciblé** : les 4 issues routent le choix, sa `targetNode` n'est qu'un
  champ requis par le schéma (`END`). La copie livrée garde la cible d'un fichier source
  jamais réédité : elle part du document tel quel.
- **Réponses où rien n'est écrit retirées, même testées** : sans texte ni suite, elles feraient des
  boutons vides dans Unity, quel que soit leur `choiceId` (`__idx_N` d'autrefois, `choice_…` de
  l'éditeur). `END`, que l'éditeur pose sur une réponse sans suite, n'en est pas une.
  L'enregistrement garde ces réponses dans le fichier : seule la copie livrée les perd.
- **Réponse sans texte mais reliée, livrée telle quelle** : la retirer couperait la réplique ou
  l'issue de test écrite derrière, sans rien dire. Le Script la montre en « ▲ RÉPONSE VIDE ».
- **Champs d'éditeur retirés** (`status`, `contextGddHash`, `lastGenerationInstructions`,
  `intendedEnd`… listes `EDITOR_ONLY_*_FIELDS` de `unity_export_normalizer.py`) : le document
  enregistré les garde, le jeu ne les voit jamais. Le schéma n'en exige aucun.
- **Ids `NODE_…`** de l'ancien générateur (`NODE_START_CHOICE_3`…) acceptés par le schéma, jamais
  réécrits ; flags translittérés (`RéparationImparfaite` → `REPARATIONIMPARFAITE`).

La reprise de dette du 2026-12-26 a ramené les six chemins d'origine à ces trois : `front-payload`,
`python-graphe`, `python-lot`, `python-lot-valide` et `python-apercu` figeaient des rendus que
personne ne livrait, ou cinq fois le même. Écarts avec les anciens attendus :

- `export-fichier` (repris de `python-apercu`) : champs d'éditeur en moins, aucune autre ligne ;
- `front-canonique` : `status` y revient et Voknir garde son `title`, parce que le test fige
  désormais le document réellement envoyé au `PUT` et non une projection amputée ;
- `schemaVersion` `1.2.0` partout : une scène ne redescend plus de version à l'enregistrement.

Corriger un de ces écarts se fait dans une PR à part, qui régénère les attendus et dit
pourquoi dans sa description. Un attendu ne s'écrit jamais à la main.

## Régénérer

**Vitest d'abord** : `front-canonique` alimente `export-apres-edition`.

```bash
# racine du dépôt
cd frontend && UPDATE_GOLDEN=1 npx vitest run src/__tests__/unityExport.golden.test.ts && cd ..
UPDATE_GOLDEN=1 node scripts/getPythonPath.js -m pytest tests/services/test_unity_export_golden.py
```

PowerShell : `$env:UPDATE_GOLDEN='1'` avant les commandes, puis `Remove-Item Env:UPDATE_GOLDEN`.
Relancer ensuite les deux tests sans la variable, puis relire `git diff` des attendus.

## Contrôle local des dialogues d'`Assets/Dialogue/`

`Assets/Dialogue/` n'est pas dans la CI. Avant et après un changement d'export ou du chargement d'une
scène, par les chemins `export-fichier` (serveur) et `front-canonique` (éditeur, joué par Vitest) :

```bash
.venv/Scripts/python.exe scripts/golden-export-local.py --snapshot   # avant
.venv/Scripts/python.exe scripts/golden-export-local.py --check      # après : liste les écarts
```

L'instantané va dans `tmp/golden-local/` (ignoré par git). Depuis un worktree, le script lit
`Assets/Dialogue/` du dépôt principal ; `--source` choisit un autre dossier. `--snapshot`
note la source dans `tmp/golden-local/source.txt`, et `--check` refuse (code 2) de comparer
à un instantané pris depuis une autre source. Un dialogue
ajouté depuis l'instantané est signalé : relancer `--snapshot`.
