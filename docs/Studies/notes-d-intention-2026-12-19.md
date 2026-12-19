# Notes d'intention — expérience appariée (story 20.23)

- Date : 2026-12-19T02:23
- Cibles jugées : 20 sur 20 (graine 2023)
- Juge : `gpt-6.2-sol`, à l'aveugle, deux passes (ordre tiré au sort puis inversé)
- Coût réel : 1.9812 $ (plafond 5.00 $)

## Résultat

| Mesure | Valeur |
|---|---|
| Moyenne sans intention | 7.42 / 10 |
| Moyenne avec intention | 7.21 / 10 |
| Écart (avec − sans) | -0.21 |
| Écart-type de la différence | 0.77 |

**Décision (règle : avec ≥ sans − 0.3) : activer `intent_notes_default`.**

> **Décision de l'auteur, le même jour : `intent_notes_default` reste à `false`.** L'écart penche du mauvais
> côté (12 cibles sur 20 moins bonnes) et l'intention n'apporte rien pour une ou quelques répliques. Elle
> servirait plutôt pour un long dialogue ou avec un modèle moins capable, ce que cette expérience ne mesure pas.

## Détail par cible

| Cible | Sans | Avec | Différence |
|---|---|---|---|
| test_uresair_voknir_atelier_20260621 · node-19572842f07a43acb2acf9738df955cd › réponse 1 | 8.25 | 6.25 | -2.00 |
| test_uresair_voknir_atelier_20260621 · node-c77562a6148242039131e0355551f264 › réponse 2 | 7.75 | 8.25 | +0.50 |
| test_uresair_voknir_atelier_20260621 · node-9050314b618543e38129740aa666fc35 › réponse 2 | 8.50 | 8.00 | -0.50 |
| test_uresair_voknir_atelier_20260621 · node-01a3e856686446a9a48e0244506c3828 › réponse 1 | 8.50 | 8.00 | -0.50 |
| dialogue_auto_20260622_112001 · START › réponse 2 | 8.00 | 7.50 | -0.50 |
| dialogue_auto_20260622_112001 · node-fc706a234bf145d58b1fbadc5b295bb7 › réponse 2 | 7.50 | 6.75 | -0.75 |
| dialogue_auto_20260622_112001 · node-32db30bb896c4ba28201d4b52639ddeb › réponse 1 | 7.00 | 7.75 | +0.75 |
| dialogue_auto_20260622_112001 · node-cc30eabcc00344cc862aad9f17a76f30 › réponse 2 | 7.75 | 7.00 | -0.75 |
| Loffre_sous_les_braises · START › réponse 2 | 8.00 | 7.25 | -0.75 |
| test_dramatis_etheree_uresair_20260621 · START › réponse 1 | 8.50 | 8.00 | -0.50 |
| test_dramatis_etheree_uresair_20260621 · START › réponse 2 | 8.00 | 7.25 | -0.75 |
| test_uresair_voknir_orality · node-697c837c9ba54350bf26855a675ca868 › réponse 2 | 5.50 | 6.25 | +0.75 |
| test_uresair_voknir_orality · node-63c315b946fa482ba6fb75dba93660a3 › réponse 3 | 7.75 | 7.00 | -0.75 |
| test_uresair_voknir_orality · node-63c315b946fa482ba6fb75dba93660a3 › réponse 1 | 7.50 | 8.00 | +0.50 |
| test_uresair_voknir_orality · node-63c315b946fa482ba6fb75dba93660a3 › réponse 2 | 7.00 | 7.00 | +0.00 |
| test_uresair_voknir_prog · node-2d2da663a0344e66b82b9aa38996a39a › réponse 3 | 6.00 | 6.50 | +0.50 |
| test_uresair_voknir_prog · START › réponse 2 | 7.50 | 7.00 | -0.50 |
| test_uresair_voknir_prog · node-2d2da663a0344e66b82b9aa38996a39a › réponse 1 | 6.75 | 7.50 | +0.75 |
| test_uresair_voknir_prog · node-2d2da663a0344e66b82b9aa38996a39a › réponse 2 | 7.25 | 6.50 | -0.75 |
| rencontre_dans_la_fosse_aux_idoles_déchues · START › réponse 2 | 5.50 | 6.50 | +1.00 |

## Paires à relire par l'auteur

### 1. test_uresair_voknir_prog · node-2d2da663a0344e66b82b9aa38996a39a › réponse 1

Réponse du joueur : « Je cède : laisse le souvenir partir. Prends-le, rends-moi l'objet scellé. »

**Sans intention** — note 6.75

> **Voknir** — *Le faux fragment frémit une dernière fois, puis Voknir ouvre la gaine d’os et fait glisser la Carte vers vous.* « Ton souvenir tient dans le leurre, mais il ne te reviendra pas. La Carte est à toi ; le vrai Fragment n’était pas dans le marché. »
>   - *[Vous prenez la Carte et vous écartez de l’autel.]*
>   - « Je ne sais même pas ce qui me manque. Toi, tu l’as vu ? »
>   - « Je veux aussi le vrai Fragment, mais je ne te donnerai pas un autre souvenir. Qu’est-ce qui te suffirait ? »

**Avec intention** — note 7.50

*Intention déclarée :* Honorer le marché dès que le souvenir est cédé : le faux fragment retient le fil et Voknir ouvre la gaine. Laisser au joueur le choix de prendre la Carte ou de s'attarder sur le prix payé.

> **Voknir** — *Le fil disparaît dans le faux fragment et Voknir lâche votre poignet. Il ouvre la gaine d’os et fait glisser la Carte vers vous.* « La Carte est à toi. Tout ce qui t’en reste, de ce souvenir, c’est de savoir que tu l’as eu. »
>   - *[Vous prenez la Carte.]*
>   - « Tu as vu ce que j’ai perdu ? Dis-moi seulement si quelqu’un d’autre était là. »
>   - « Et le leurre ? Est-ce que n’importe qui pourra y voir mon souvenir ? »

Justifications du juge : X respecte le format et le tutoiement, et la distinction entre le leurre et le vrai Fragment ouvre une relance de marchandage crédible, mais la voix de Voknir reste assez fonctionnelle. Y respecte les mêmes conventions et donne plus de poids à la perte : la formule de Voknir est sèche et troublante, et les choix distinguent bien le désir de comprendre le souvenir de la crainte qu’il soit exposé. Les deux suites tiennent pourtant le prélèvement pour accepté alors que l’historique ne montre pas ce choix. Le « je » des options parlées prolonge l’usage de la branche et peut s’entendre comme la voix de l’hôte, mais il ne fait pas ressortir la voix collective de L’Éthérée. / X donne du poids à la perte du souvenir par une formule sèche qui sied à Voknir, et la question sur ce que le leurre pourrait révéler ouvre une suite intrigante. Y précise utilement que le vrai Fragment reste hors du marché et propose une relance de négociation, mais la réplique du PNJ est plus explicative et moins singulière. Les deux respectent le format du nœud et le tutoiement de Voknir, mais supposent que l’Éthérée a laissé le prélèvement s’achever sans choix explicite en ce sens ; le « je » prolonge la voix de l’hôte dans l’historique, sans faire entendre le registre collectif de l’Éthérée.

### 2. test_uresair_voknir_atelier_20260621 · node-9050314b618543e38129740aa666fc35 › réponse 2

Réponse du joueur : « Apprenez‑moi l'odeur. Donnez‑moi le chiffon et dites‑moi comment l'approcher sans le poser : je veux distinguer la nuance qui trahit la culpabilité. »

**Sans intention** — note 8.50

> **Voknir Esh'Maradel** — *Voknir vous tend un carré de toile et désigne du doigt le bord éclairé du fragment.* « Tenez-le par un coin, à deux doigts au-dessus de la ride — non, trois, l’atelier a raison. » *Une odeur de cire tiède monte entre la toile et l’os.* « Retirez-le : la cire doit rester ici, mais si le fer vous suit jusque dans le linge, c’est la trace que vous cherchez. »
>   - *[Vous ramenez le chiffon vers vous pour voir si l’odeur de fer a suivi.]*
>   - « Comment savoir si le fer vient du repli ou s’il était déjà dans la toile ? »
>   - « Si l’odeur reste dans le linge, est-ce que l’écho y reste aussi ? »

**Avec intention** — note 8.00

*Intention déclarée :* Faire passer la Seigneuresse de l’observation à un premier essai, sans nommer le repli. Voknir lui apprend à distinguer l’odeur du fragment d’un indice plus fugace en comparant deux bords du chiffon.

> **Voknir Esh'Maradel** — *Voknir vous tend un chiffon de lin plié en deux.* « Présentez un coin au repli, à deux doigts de l’os, puis ramenez-le vers vous sans qu’il touche la carte. La cire, vous la sentirez sur les deux coins ; cherchez sur celui que vous avez avancé une pointe de fer qui ne vient qu’à la seconde respiration. Si le bord du lin se soulève vers la fente, lâchez-le : ce n’est plus vous qui prenez la mesure. »
>   - *[Vous avancez un coin du chiffon, puis comparez son odeur à celle du coin resté en retrait.]*
>   - « Faites le premier essai à ma place. Je veux sentir la différence avant d’approcher la main. »
>   - « Le fer vient toujours après la cire, ou seulement dans ce repli-ci ? »

Justifications du juge : X prolonge concrètement la leçon sans répéter le réglage de la lampe : les deux coins du chiffon donnent un point de comparaison, le lin qui se soulève matérialise le danger, et les trois choix permettent d’essayer, de déléguer ou de vérifier la règle. La précision est bien celle de Voknir, mais son débit reste un peu trop égal. Y rend sa voix plus reconnaissable grâce à la correction en plein geste et à l’aparté à l’atelier ; ses choix ouvrent deux pistes distinctes, la fiabilité du signe et la persistance de l’écho, même si la démonstration donne moins de repères pour trancher. Les deux sorties respectent le format du nœud, les didascalies et le « je » de l’Éthérée lorsqu’elle parle par Uresaïr. / X prolonge le geste annoncé sans refaire la démonstration : le bord éclairé reste un repère, et « non, trois, l’atelier a raison » rend Voknir immédiatement reconnaissable. Ses choix ouvrent trois voies distinctes : essayer, vérifier l’origine de l’odeur ou interroger le risque de rapporter un écho. Y propose une expérience plus rigoureuse avec les deux coins du chiffon, et sa dernière phrase fait du geste de mesure un vrai moment de tension ; la voix reste toutefois moins singulière et la lumière disparaît du protocole. Les deux sorties respectent le format d’un seul nœud, les didascalies et le vouvoiement établi.

### 3. test_uresair_voknir_prog · node-2d2da663a0344e66b82b9aa38996a39a › réponse 3

Réponse du joueur : « Je détruis le fragment posé sur l'autel pour que ni toi ni moi n'y attachions rien. »

**Sans intention** — note 6.00

> **Voknir** — *Le faux fragment éclate sur l’autel ; Voknir vous lâche le poignet et rabat la gaine d’os sur la Carte.* « Tu croyais que le souvenir te reviendrait si tu brisais le leurre ? Essaie de te rappeler ce que tu as vu quand le fil est sorti de ta tempe. La Carte, elle, n’a pas bougé. »
>   - « Je veux savoir ce que j’ai perdu. Toi, tu l’as vue, cette image ? »
>   - « J’ai déjà perdu un souvenir ici. Si tu veux encore traiter, demande-moi autre chose. »
>   - *[Vous vous détournez de l’autel et repartez vers l’entrée des Plis.]*

**Avec intention** — note 6.50

*Intention déclarée :* Donner effet au geste du joueur : le leurre se brise après avoir reçu le souvenir, sans ouvrir la gaine de la Carte. Voknir laisse planer un doute sur ce qui peut encore être sauvé, tandis que la joueuse choisit entre le souvenir, la Carte et le retrait.

> **Voknir** — *Le faux fragment vole en éclats sur l’autel et Voknir vous lâche le poignet.* « Ton souvenir était déjà dedans. La Carte, elle, n’a pas bougé. »
>   - « Est-ce qu’il reste assez du fil pour me rendre mon souvenir ? »
>   - « Je poserai l’ancre de mon plein gré. Ça suffit pour que tu me laisses prendre la Carte ? »
>   - *[Vous vous détournez de l’autel et reprenez le chemin de la sortie.]*

Justifications du juge : X donne à Voknir une cruauté précise et propose un choix intrigant — lui demander ce qu’il a vu du souvenir —, mais prête au PJ le bris du leurre alors que Voknir menaçait de le briser lui-même. Y évite cette attribution et réactive utilement la règle de l’ancre volontaire, mais sa réplique est plus sèche que tranchante et la fermeture du sceau reste hors champ. Les deux nœuds respectent le format et le tutoiement de Voknir, mais supposent un bris qu’aucun choix du PJ ne déclenche dans l’historique fourni et donnent peu de relief à la voix de l’Éthérée. / X respecte le format, le tutoiement et le ton sec de Voknir ; le choix de poser volontairement l’ancre reprend une règle établie, mais la réplique reste un peu plate. Y donne plus de mordant à Voknir en faisant éprouver le trou de mémoire, et propose une bonne relance sur ce qu’il a vu, mais « si tu brisais le leurre » attribue au PJ un geste que le parent annonçait comme une riposte de Voknir. Les deux sorties supposent le bris sans que le retrait de la main figure dans l’historique, et leurs choix au « je », cohérents avec les branches de référence, ne font pas entendre la voix collective de L’Éthérée.

### 4. dialogue_auto_20260622_112001 · node-fc706a234bf145d58b1fbadc5b295bb7 › réponse 2

Réponse du joueur : « Je crée une diversion : je cours vers la galerie en criant et j'accuse le culte d'un complot, pour que tu puisses t'éclipser. »

**Sans intention** — note 7.50

> **Voknir Esh'Maradel** — *Votre cri fait pivoter l’un des escorteurs vers la galerie ; l’autre reste à la porte sud.* *Voknir se baisse derrière une stalle, le masque à hauteur du dossier.* « Un sur deux… non, atelier, ça suffit. Ne crie plus : à chaque mot, l’éclat me remet le clocher devant les yeux. »
>   - *[Vous vous enfoncez dans la galerie sans un mot, l’éclat serré contre vous.]*
>   - *[Vous vous arrêtez à l’entrée de la galerie et levez l’éclat bien en vue.]*

**Avec intention** — note 6.75

*Intention déclarée :* Faire gagner à Voknir le temps de quitter la nef grâce à l’accusation d’Uresaïr, sans résoudre la fuite de celle-ci. Son réflexe de mesurer l’écart entre les escorteurs laisse percer son inquiétude de la voir rester seule avec l’éclat.

> **Voknir Esh'Maradel** — *À votre cri, les deux escorteurs de la porte sud bifurquent vers la galerie ; Voknir se glisse derrière les stalles et vous souffle au passage :* « Trois pas entre eux, à peine. Tu m’as donné le temps de sortir ; ne leur donne pas celui de te prendre avec l’éclat. »
>   - *[Vous profitez de leur détour pour gagner la porte sud, l’éclat serré contre vous.]*
>   - « Je reste. Qu’ils expliquent devant tout le monde ce qu’ils comptaient tirer de cet éclat. »

Justifications du juge : X retrouve la voix de Voknir dans le décompte saccadé et l’aparté à l’atelier, tout en prolongeant la vision du clocher et le lien créé par l’éclat ; ses choix opposent discrétion et provocation, mais l’intérêt de fuir vers la galerie où se dirige un escorteur reste flou. Y rend l’ouverture vers la porte sud plus lisible et propose une confrontation publique qui met le Culte en cause, mais sa réplique pourrait être celle de presque n’importe quel allié pressé. Les deux respectent le format d’un nœud, mais supposent un cri que l’historique fourni n’établit pas. / X respecte le tutoiement et le format du nœud, et propose un choix net entre la fuite et la confrontation publique, mais le départ des deux escorteurs dissipe vite la tension et la voix de Voknir reste assez générique. Y maintient la pression à la porte sud et retrouve mieux le cartographe dans son décompte saccadé, son aparté à l’atelier et le retour du clocher, même si le lien entre chaque mot et la vision surgit sans préparation. Les deux versions supposent un cri que le PJ n’a pas poussé dans l’historique fourni : il faudrait montrer comment la diversion se produit plutôt que la tenir pour acquise.

### 5. test_uresair_voknir_atelier_20260621 · node-19572842f07a43acb2acf9738df955cd › réponse 1

Réponse du joueur : « Scellez-la entièrement. Pas de fil, pas de clé, pas de note. Enterrez-la dans votre atelier et que personne n'en entende parler ; je veux que ces portes se ferment définitivement. »

**Sans intention** — note 8.25

> **Voknir Esh'Maradel** — *Voknir glisse la carte dans sa gaine d’os et soulève une dalle du bout de ses filaments.* « Deux doigts sous la dalle… non, trois, l’atelier a raison. Tant que la gaine reste ouverte, rien ne vous est pris ; après, vous pourriez ne même plus savoir ce qui vous manque. Vous pouvez rester, Seigneuresse, ou me laisser le silence. »
>   - « Je resterai jusqu’à ce que la dalle soit remise. Ne me dites pas ce qui disparaît. »
>   - « Faites-le après mon départ. Si je reviens vous voir, ne me rappelez pas ce que je vous ai demandé aujourd’hui. »
>   - « Attendez. Si je ne veux plus perdre un souvenir, pouvez-vous tout de même enterrer la carte sans laisser de fil ? »

**Avec intention** — note 6.25

*Intention déclarée :* Prendre l’ordre répété pour une confirmation du scellement et l’exécuter sans confondre la disparition de la carte avec l’effacement d’un souvenir. Montrer ce qu’il en coûte à Voknir de renoncer à tout relevé.

> **Voknir Esh'Maradel** — *Voknir fend les lamelles où figurent ses notes, puis rabat une dalle sur la gaine scellée.* *Son doigt amorce un repère sur le sol nu et s’immobilise.* « Aucun point de retour, Seigneuresse, pas même pour moi. Si une porte vous revient en rêve, ce sera votre souvenir, pas la carte qui s’ouvre. »
>   - « Que cela reste entre nous, cartographe. »
>   - « Si cette porte me revient en rêve, à quoi saurai-je qu’elle n’est qu’un souvenir ? »
>   - *[Vous quittez l’atelier sans regarder la dalle.]*

Justifications du juge : X fait avancer la scène et saisit bien la compulsion de Voknir dans le doigt qui amorce un repère, mais le scellement est déjà accompli sans que le tribut annoncé soit payé ni explicitement écarté. Les choix respectent le format et la voix d’Uresaïr, mais ils ne permettent plus d’infléchir la décision. Y retrouve mieux la voix saccadée du cartographe, jusque dans sa correction soufflée par l’atelier, et fait du tribut un vrai choix : assister, partir ou renégocier. Il manque toutefois une distinction nette entre ce que le simple scellement fait taire et ce que l’effacement ferait perdre. / X fait avancer le rituel sans présumer d’un consentement au tribut : le joueur peut rester, partir ou demander un scellement sans effacement. La correction murmurée à l’atelier donne à Voknir une voix reconnaissable, même si le lien entre la fermeture de la gaine et la perte du souvenir reste flou. Y respecte le format et trouve une belle image dans le repère que Voknir renonce à tracer, mais achève le scellement sans clarifier le sort du tribut annoncé. Ses choix, surtout réactifs, laissent moins de prise au joueur sur la décision qui faisait la tension de la scène.

## Limites

- Biais connu : le juge est le même modèle que celui qui génère (gpt-6.2-sol) ; il peut préférer son propre style. L'aveugle (X/Y tirés au sort, ordre inversé) neutralise l'ordre, pas cette préférence commune aux deux bras.
- Requête de scène approximée côté script (pas `buildSceneGeneration` du front), identique pour les deux bras : la comparaison reste appariée. 0 cible(s) sur 20 avaient une fiche de scène (PNJ = locuteur du parent s'il est dans la fiche, sinon le premier ; PJ, fiches liées, lieu, brief, tons de la fiche) ; les autres ont pris le repli PNJ = locuteur du parent, sans PJ. Profil d'auteur et réglages de compte non envoyés.
