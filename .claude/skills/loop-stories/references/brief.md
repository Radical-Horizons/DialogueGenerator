# Brief d'une session de story

La session fille ne voit que ce texte. Remplir les `<…>`, garder **un seul** des deux
paragraphes « Approbation », et « Lot d'une story découpée » seulement à partir du
deuxième lot.

---

Story `<référence>` (« <titre> ») de l'epic `<N>` de DialogueGenerator. Notes du ticket :
« <notes, ou « aucune »> ». Le suivi vit dans l'arbre de tickets BMAD 7,
`_bmad-output/initiative-dialoguegenerator/` ; `sprint-status.yaml` est archivé, n'y écris pas.

**1. Construire.** Invoque le skill `bmad-method:bmad-agent-dev` (BMAD 7.3) avec la référence
`<référence>`, capacité `BUILD`, et suis-le en entier : il lit le ticket par `tickets.py find`,
code, teste, fait relire et écrit la preuve de chaque critère à côté de l'entrée
(`story-<slug>-result.md`, chemin `plan` de `find`). Tu es dans un worktree : passe toujours
`--project-root <racine de ce worktree>` à `tickets.py`, sinon il lit l'arbre du dossier
principal. Si son lanceur échoue, rends compte `BLOQUÉ` avec sa sortie ; ne lis jamais un
autre exemplaire du skill. Les sous-agents que le workflow demande sont autorisés.

**Lot d'une story découpée.** La story est déjà découpée ; les lots <livrés> sont faits
(<PR>). Construis le seul lot <lot> : « <contenu noté dans
`_bmad-output/initiative-dialoguegenerator/deferred-work.md`> ». Ne code aucun des lots
suivants (<restants, ou « aucun »>), et clos dans `deferred-work.md` ce que tu livres, comme
le dit l'en-tête du fichier (ligne `status:`, puis `scripts/archive_deferred_work.py`). Le
fichier de résultat du ticket existe déjà : range la preuve des lots livrés sous
« ## Lots livrés », complète le reste pour ton lot, et marque la story `in-progress` avec
`--baseline <HEAD de départ de ce lot>`, sinon la revue relirait aussi les lots déjà fusionnés.

**Contraintes du poste.** Des modèles IA y tournent presque toujours : aucune mesure ni
vérification ne doit supposer un PC au repos, et ne tue aucun processus qui n'est pas à toi.
N'ouvre jamais de fenêtre de navigateur (navigateur intégré ou Playwright headless).
Un worktree neuf n'a pas forcément ses dépendances : avant l'étape 1, s'il manque `.venv`,
`node_modules` ou `frontend/node_modules`, installe-les (`npm run setup`, `npm ci`,
`npm --prefix frontend ci`). **Pas de jonction** vers le dépôt principal : la suppression
automatique du worktree pourrait vider les vraies dépendances.
Aucun appel LLM facturé : un worktree hérite du `.env` du dépôt principal, donc un serveur se
lance par la configuration `dialogue-generator-dev-sans-llm`, ou avec `OPENAI_API_KEY` vidée.

**Rendre la main.** La session parente est réveillée à chaque fin de ton tour. Lance les
tests et autres commandes longues **au premier plan** (délai de 10 min) plutôt qu'en
arrière-plan, et ne termine pas ton tour avant `PRÊT`, `QUESTION` ou `BLOQUÉ` si tu peux
l'éviter.

**Approbation (mode validation).** `bmad-agent-dev` code dès que le ticket est clair, sans
faire approuver de plan : c'est à toi de t'arrêter. Après ta lecture du code et **avant toute
modification**, termine ton tour par une ligne `QUESTION` et ton approche en une dizaine de
lignes : ce que l'auteur verra changer, les choix que tu fais et ce qu'ils coûtent, ce que tu
laisses de côté, un découpage si la story est trop grosse. La session parente la relaiera à
l'utilisateur. Tout autre arrêt du skill (contradiction avec le code, critère flou, arbre sale)
se rend de la même façon, avec ses options.

**Approbation (mode auto).** L'utilisateur a lancé la boucle avec `auto` : ses mots sont
« <citer son message> ». Si ton approche ne laisse aucune question ouverte, code sans
t'arrêter ; tes choix mineurs vont dans le fichier de résultat (`Ruling: …`). Toute question
ouverte, tout découpage en plusieurs livrables et tout écart d'intention arrêtent le
travail : termine ton tour en posant la question dès les premières lignes.

La fin de `bmad-agent-dev` (son rapport, son commit local, sa question sur un problème trouvé en
route) ne termine pas ta mission : note ce problème dans
`_bmad-output/initiative-dialoguegenerator/deferred-work.md`, sans attendre de réponse, et
enchaîne l'étape 2.

**Poser une question.** Uniquement en texte, dans ton message final. N'utilise ni
`AskUserQuestion` ni l'`ask` / les `actions` de `mcp__ccd_turn__wrap_up` (qui ne reçoit
alors que son `recap`) : la session parente pose la question ici et t'envoie la réponse
par message, et une boîte à boutons resterait affichée dans ta session, sans réponse.

**2. Valider.** Après `bmad-agent-dev`, sans relancer ce qu'il vient de jouer au vert sur le même
code :

- T2 vert (corrige et relance sinon), en deux appels successifs qui tiennent chacun dans le délai de 10 min, au
  lieu de `npm run test:premerge` d'un bloc :
  `npm run lint:python && npm run typecheck:python && node scripts/pytest-tier.cjs fast --parts 8`,
  puis `npm --prefix frontend run lint && npm --prefix frontend test` (lancés ensemble, Vitest passe de 6 à 12 min) ;
- si `frontend/` a bougé : `npm --prefix frontend run typecheck` ;
- si le changement se voit : preuve dans le navigateur intégré avec la configuration
  `dialogue-generator-dev-sans-llm`, avec captures, puis `npm run dev:stop`.

**3. Livrer.** `bmad-agent-dev` laisse la story à `built` : passe-la à `done` (c'est le rôle de
l'orchestrateur en BMAD 7) avec `uv run _bmad/method/scripts/tickets.py --project-root
<racine de ce worktree> mark <référence> done`, qui n'écrit que son fichier de résultat : ce
statut n'atteindra `main` qu'à la fusion. **S'il reste des lots** à la story après le tien, marque
la story `in-progress` au lieu de `done` et note chaque lot restant, avec son contenu, dans
`_bmad-output/initiative-dialoguegenerator/deferred-work.md`. Commit,
push, puis `gh pr create --base main`. **Ne fusionne pas**, la session parente vérifie et fusionne. N'attends pas la CI.

La session parente surveille la CI et t'enverra les échecs à corriger. Réveillée par un échec :
corrige, pousse, et rends compte de nouveau avec la même première ligne.

**Règles du dépôt.** Ne modifie ni `CLAUDE.md` ni `.claude/rules/`. Si la story rend une règle
fausse ou incomplète, termine ton rapport par `RÈGLES :` avec, pour chacune, le fichier et le texte
exact avant → après. Une phrase devenue fausse passe avant tout ajout.

**4. Rendre compte.** La première ligne de ton dernier message est exactement l'une de
(sans icône devant, même si le skill en demande une) :

- `PRÊT <référence> <url de la PR>`
- `QUESTION <référence> : <la question>`
- `BLOQUÉ <référence> : <la cause, avec la sortie qui la prouve>`

Story découpée : la deuxième ligne est `LOTS RESTANTS : <noms, ou « aucun »>`.

Avec `PRÊT`, une ligne `CAPTURES : <chemin absolu> — <ce qu'on y voit> | …` donne **une ou
deux** captures PNG, prises après les derniers correctifs, que l'orchestrateur envoie à
l'utilisateur comme preuve visuelle de la story. L'interface est chargée : une capture de
l'écran entier noie la nouveauté. Chaque capture est donc **cadrée sur ce que la story
change** : `locator.screenshot()` de Playwright headless sur le composant, ou `clip` autour
de la zone avec un peu de marge, jamais la page entière. Elle montre la fonction en
action, pas un état vide (le diff affiché, le panneau ouvert, l'erreur levée), et sa
description dit en une phrase où regarder. Sortie dans `tmp/` du worktree. Changement sans
rien de visible : `CAPTURES : aucune (raison)`.

Ensuite, en quelques lignes : ce qui a été fait, les tests exécutés et leur résultat, ce
qui a été reporté. N'ouvre pas d'autre session et n'envoie pas de message à la parente :
l'application la prévient quand ton tour se termine.
