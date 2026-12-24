# ADR-005: RLM Context Selector (Autonomous Context Selection)

**Date:** 2026-01-17  
**Status:** ✅ Proposed  
**Deciders:** Architecture Team  
**Tags:** #context-selection #llm #rlm #gdd #optimization

> **Mise à jour du 2026-12-24 : plus de boucle d'outils (décision de l'auteur).** 30 à 40 s, c'était trop long, et le contexte se réduit par ce qu'on prend dans les fiches plus que par leur nombre. `services/gdd_passage_selector.py` remplace `rlm_context_selector.py` : le serveur découpe les fiches en passages (≈ 480 caractères), classe sans modèle les plus proches de la scène (fiches de la scène, fiches nommées, liées ou proches), et le modèle choisit en un seul appel. Mesuré sur trois scènes : 2,2 à 8,1 s au lieu de 28 à 39 s, contexte de 5 000 à 6 500 tokens au lieu de 5 800 à 16 500. L'encart suivant ne vaut plus pour les outils, les plafonds et la sonde (supprimée).
>
> **Mise à jour du 2026-12-23 (stories 15.1 et 15.3).** Là où le texte de janvier et cet encart diffèrent, l'encart fait foi.
>
> - **Modèle** : `ModelNames.ECONOMY` (`gpt-6-luna`) au lieu de GPT-5-mini, sans `temperature` ni `top_p`, sans chaîne de repli : le raisonnement rejoué d'un tour à l'autre n'appartient qu'au modèle qui l'a produit.
> - **`seed`** : l'API Responses n'en a pas. Il est noté dans la trace ; les outils et leur ordre sont déterministes, la sélection ne l'est pas.
> - **Coûts** : usage enregistré par tour sous l'étiquette `context/select-context`, compté dans le budget de l'utilisateur et jamais comme l'écriture d'un nœud. Plafond propre : 150 000 tokens par sélection (100 000 en 15.1), entrée et sortie cumulées, vérifié avant l'envoi de chaque tour, soit environ 0,042 $ au plus en Fast mode ; en pratique 0,007 $ en moyenne.
> - **Client LLM** : `ILLMClient.run_tool_turn` (un tour d'appels d'outils) s'ajoute à `generate_variants`, inchangé. L'exploration finit par un outil de contrôle, `submit_selection`.
> - **Données** : aucun nombre en dur. `Flags`, `Game_Design`, `Rappel_du_Core_System` et `systemes_de_jeu/` sont lus par `services/gdd_system_pages.py`, hors `GDDData` et de son cache. Clés de sélection : `flags`, `game_design`, `core_system`, `game_systems`.
> - **Identité** : une fiche se désigne par son `notion_page_id`. Dans `selected_elements`, la clé est le nom, ou l'id si deux fiches du même type portent ce nom ; chaque élément porte aussi son `id`.
> - **Sections** : chemins réels de la fiche (`sections.<slug>`, `values.<champ>`), comme dans `context_config.json`, et non « Relations.Akthar ». Un chemin inconnu est écarté et tracé.
> - **Taille visée** : un dépassement de `max_tokens_target` est tracé, jamais coupé par le sélecteur.
> - **Suggestions de l'epic 3** : service distinct (règles à un saut depuis une fiche choisie) ; seule la résolution des relations est partagée.
> - **Latence** : plusieurs tours de modèle, donc l'objectif de 5 s n'est pas acquis ; la durée est dans la trace. Mesuré le 2026-12-23 (24 explorations, `scripts/llm_probes/context_selector_probe.py`, relevés dans le plan de la story 15.3) : 22,9 s de durée médiane en effort `low`, 16,6 s avec Fast mode (`service_tier: "fast"`, prix double), 25,1 s et deux replis sur huit en effort `none`. Réglage retenu : `low` + Fast mode. Au-delà de 120 s d'exploration, repli `time_limit`.
> - **Fiches imposées** : sans mode précisé, extrait complété (champs habituels de l'extrait, plus les sections que le modèle juge utiles), et non `full`. `hints_mode: full` reste honoré.
> - **Route** : `api/routers/context_select.py`, invité refusé, budget contrôlé avant tout appel ; voir « Route livrée ».

---

## Context

Sélection manuelle de contexte GDD est **cognitivement coûteuse et error-prone** :

- Scène "minimale" (2 personnages + 1 lieu) fait déjà **15-20k tokens** en mode full
- Utilisateur doit décider manuellement quelles fiches inclure et en quel mode (full/excerpt)
- Risque d'oublier éléments pertinents (liens cosmologiques, factions, objets rituels)
- Granularité trop grossière : fiche "full" = 6-8k tokens, même si seule une section est pertinente

**Problème fondamental :** Avec des contextes de 20k+ tokens, même avec fenêtres 128k, les effets de dégradation OOLONG apparaissent (attention diluée, dépendances longues brouillées, rappel précis dégradé). Le vrai problème n'est pas "comment choisir quelles fiches charger" mais **"comment raisonner sur un univers dont la scène active pèse déjà 20k tokens"**.

**Référence académique :** Recursive Language Models (RLM) - arXiv:2512.24601 - Paradigme où le LLM ne "voit" jamais tout le contexte, mais navigue, lit par tranches, résume, ré-interroge, vérifie localement, agrège récursivement.

---

## Decision

Implémenter une **couche optionnelle (on/off) de LLM "sélecteur autonome de contexte"** inspirée du paradigme **Recursive Language Models (RLM)** :

- Le système devient l'agent de sélection (exploration programmatique + déductions)
- L'utilisateur devient superviseur (valide/ajuste, avec mode override)
- Réduction contextuelle intelligente : 20k+ tokens → 12-15k tokens sans perte de pertinence

---

## Technical Design

### Phase 1. Context Selection (RLM Agent)

**Service Backend:**
```python
# services/rlm_context_selector.py
class RLMContextSelector:
    async def select_context(
        self,
        user_instructions: str,  # Instructions de Scène
        hints: Optional[Dict[str, List[str]]] = None,  # Optionnel : verrouiller éléments
        hints_mode: Optional[Dict[str, str]] = None,  # {"character_A": "full"}
        exclude: Optional[List[str]] = None,  # IDs à exclure
        expansion_radius: int = 1,  # 0=aucune, 1=graphe direct, 2=indirect
        max_tokens_target: int = 15000,  # Budget global
        seed: Optional[int] = None,  # Reproductibilité
    ) -> ContextSelectionResult:
        # 1. Parse user_instructions pour extraire entités explicites
        # 2. Exploration outillée (search_bm25, get_related, get_snippet, etc.)
        # 3. Déductions (liens cosmologiques, factions, objets rituels, etc.)
        # 4. Décision full/excerpt + section_filters pour chaque fiche
        # 5. Budget check (si dépassement, passer plus en excerpt ou exclure)
        # 6. Retourner selected_elements + justifications + trace
```

**Outils GDD (exposés au LLM via function calling via `GDDToolsProvider`):**
```python
# Outils de navigation JSON
- get_node(id) -> json
- get_fields(id, fields[]) -> json
- list_ids(type=None, where_field_exists=None, limit=...)
- schema_overview() -> stats + exemples

# Outils de recherche
- search_bm25(query, top_k=20, filter_type=None) -> [{id, score, snippet}]
- search_regex(pattern, field=None, top_k=20) -> matches
- search_by_key_value(key, value, exact=True)

# Outils d'extraction contrôlée
- get_snippet(id, field, max_chars=2000, around=None)
- get_related(id, relation_keys=[...], depth=1)
- get_relation_chunks(source_id, target_id, relation_field="Relations") -> Dict[str, Any]  # <-- NOUVEAU: Chunks ciblés

# Outils d'agrégation
- count(filter...)
- group_by(field, filter...)
- build_table(ids, columns) -> rows
- diff(id_a, id_b, fields)
```

**Limites RLM Agent:**
```python
MAX_TOOL_CALLS = 50  # Limite absolue appels outils
MAX_EXPLORATION_TOKENS = 100000  # Budget max exploration (modèle mini, coût faible)
```

**Output Phase 1:**
```python
{
  "selected_elements": {
    "characters": {
      "Uresaïr": {
        "mode": "full",
        "section_filters": {
          "include": ["Psychologie", "Arc.Actuel", "Relations.Akthar"],
          "exclude": ["Rôle cosmologique complet", "Histoire complète"],
          "reason": "Focus sur dynamique relationnelle et état émotionnel"
        },
        "field_filters": {  # <-- NOUVEAU: Granularité chunks ciblés (Phase 2)
          "Relations": {
            "mode": "intersection",
            "related_elements": ["Akthar"],
            "reason": "Extrait uniquement relations communes entre Uresaïr et Akthar"
          }
        },
        "justification": {
          "reason": "hint_explicit",
          "proof": None
        }
      },
      "Akthar": {
        "mode": "full",
        "section_filters": {
          "include": ["Psychologie", "Relations.Uresaïr", "Croyances"],
          "exclude": ["Rôle cosmologique complet"]
        },
        "justification": {
          "reason": "hint_explicit",
          "proof": None
        }
      }
    },
    "locations": {
      "Nef Centrale": {
        "mode": "full",
        "section_filters": {...},
        "justification": {
          "reason": "mentioned_explicitly",
          "proof": "Scène se déroule dans la Nef Centrale"
        }
      },
      "Léviathan Pétrifié": {
        "mode": "excerpt",
        "justification": {
          "reason": "deduction_context_cosmologique",
          "proof": "Léviathan mentionné comme cadre cosmologique dans Uresaïr.sections.Rôle",
          "search_trace": ["get_related('Uresaïr')", "search_by_key_value('type', 'lieu_cosmologique')"]
        }
      }
    }
  },
  "trace": {
    "tools_called": ["search_bm25", "get_related", "get_snippet", ...],
    "decisions": [...],
    "total_tokens_estimated": 12000  # Optimisé vs 20k+ en manuel
  }
}
```

### Phase 2. Context Build (inchangé mais enrichi)

**Integration avec ContextFieldManager:**
```python
# services/context_field_manager.py
def filter_fields_by_section_filters(
    self,
    element_type: str,
    fields_to_include: List[str],
    section_filters: Optional[Dict[str, Any]] = None  # <-- ENRICHI: include/exclude + field_filters
) -> List[str]:
    """
    section_filters peut contenir:
    {
      "include": ["Relations.Akthar"],      # Sous-sections à inclure
      "exclude": ["Rôle cosmologique"],     # Sous-sections à exclure
      "field_filters": {                     # NOUVEAU (Phase 2): Chunks ciblés
        "Relations": {
          "mode": "intersection",            # Relations communes
          "related_elements": ["Akthar"]
        }
      }
    }
    """
    # 1. Appliquer include/exclude (niveau sous-section) ✅
    # 2. Appliquer field_filters (niveau chunk) si présent 🆕
    # 3. Extraire chunks ciblés via get_relation_chunks() si field_filters 🆕
    # Combine règles statiques (context_config.json) + règles dynamiques (section_filters)
    # Sans bypasser le DSL de champs existant
```

**Sémantique livrée (story 15.2, 2026-12-23)** — l'emporte sur l'esquisse ci-dessus ; `field_filters` reste en phase 2 :

- `section_filters` est un `SectionFilters` (`include`, `exclude`, `reason`) par fiche, passé à `build_context_json` sous la forme d'`element_modes` (type → nom → filtres). Chemins réels de la fiche : `sections.<slug>`, `values.<champ>` ; un groupe (`sections`) vaut pour tout son contenu.
- Rien dans `include` ni `exclude` = pas de filtre : champs habituels du mode, rendu inchangé.
- `include` remplace les champs du mode, même hors de `context_config.json`. `exclude` seul retire des champs du mode : toute la fiche en `full`, l'extrait standard en `excerpt`. `exclude` l'emporte sur `include`.
- Restent actifs sur chaque champ : `Nom` toujours présent, `condition_flag`, libellés, propriétés de production écartées. Une section incluse n'est jamais coupée.
- Filtre périmé (aucun champ d'`include` n'a de texte) : champs du mode moins `exclude`, avec un avertissement au journal. Un `include` entièrement annulé par `exclude` n'est pas périmé : `Nom` seul. Une fiche ne disparaît jamais à cause d'un filtre.
- Types sans règles statiques (chapitres, scènes, dialogues, structures) en `excerpt` : `Nom` et résumé, sinon la fiche entière.
- Une fiche filtrée ne lit ni n'écrit le cache précompilé.
- `context_build_selection` (`services/rlm_context_selector.py`) convertit des `selected_elements` en arguments de `build_context_json`, chaque fiche par son id de page, pages système exclues.

**Route livrée (story 15.3, 2026-12-23)** — l'emporte sur l'esquisse ci-dessous :

- `POST /api/v1/context/select-context` → `selected_elements`, `context` (`PromptStructure`), `trace`. Un échec du modèle est un 200 avec le contexte des seules fiches imposées et `trace.fallback_reason`.
- `services/selected_context_service.py` sépare la sélection (payante) du rendu (`render_selected_elements`, sans modèle). `selected_elements` porte l'id, le mode et les sections de chaque fiche : relu d'un JSON, il refait le même contexte. Une recherche suffit donc par scène.
- Tout extrait a ses sections écrites. Sans elles, il passerait par le cache précompilé, dont la relecture n'a pas toujours les champs du premier rendu.
- `build_context_json` ne rend toujours pas les pages système : le service les ajoute après, en catégories `flags`, `game_design`, `core_system`, `game_systems`. Un flag sort entier ; une page avec ses sections choisies, sinon `Nom` et résumé (à défaut, première section) ; entière seulement si l'auteur l'impose en `full`.
- Le « dialogue précédent » gardé par le `ContextBuilder` partagé est retiré : il vient d'une autre génération.
- `trace.context_tokens` est compté sur le contexte rendu ; un dépassement de la cible est tracé, jamais coupé.

**Backend API:**
```python
# api/routers/context.py
@router.post("/select-context", response_model=SelectContextResponse)
async def select_context_auto(
    request_data: SelectContextRequest,
    rlm_selector: Annotated[RLMContextSelector, Depends(get_rlm_context_selector)],
) -> SelectContextResponse:
    # Phase 1 : RLM sélection automatique
    selection_result = await rlm_selector.select_context(
        user_instructions=request_data.user_instructions,
        hints=request_data.hints,
        ...
    )
    # Phase 2 : build_context_json (inchangé)
    structured_context = context_builder.build_context_json(
        selected_elements=selection_result.selected_elements,
        scene_instruction=request_data.user_instructions,
        ...
    )
    return SelectContextResponse(
        selected_elements=selection_result.selected_elements,
        context=structured_context,
        trace=selection_result.trace
    )
```

**Frontend UI:**
- Toggle "Auto Selection" (on/off) dans panneau contexte
- Affichage "Contexte auto-sélectionné" avec justifications cliquables
- Mode "Override" : utilisateur peut forcer/ajouter des éléments même en auto
- Mode "Lock" : utilisateur peut verrouiller certains éléments (toujours inclus)

---

## Constraints

- **DOIT** être optionnel (on/off), avec fallback vers sélection manuelle
- **DOIT** rester compatible avec `ContextFieldManager`, `ContextTruncator`, `ContextSerializer`
- **NE DOIT PAS** bypasser `build_context_json()` (Option A, pas Option B)
- **DOIT** produire `selected_elements` avec `section_filters` enrichis
- **DOIT** inclure `justification` et `trace` pour traçabilité
- **DOIT** respecter hints explicites (toujours inclus, mode full par défaut)
- **DOIT** être reproductible (seed optionnel) ou au minimum traçable
- **DOIT** gérer fallback gracieux (si RLM échoue, retourner hints uniquement, pas d'erreur)

---

## Rationale

### Réduction friction
- Plus besoin de sélection manuelle laborieuse (10+ clics → 1 clic "Auto")
- Amélioration recall : RLM trouve éléments pertinents que l'utilisateur aurait oubliés

### Granularité adaptative
- **Phase 1 (MVP)** : Sélection fine de sous-sections (ex: Uresaïr 6k → 2-3k tokens) sans perte pertinence
- **Phase 2 (Amélioration)** : Chunks ciblés dans sous-sections (ex: relations communes entre 2 personnages, 200 tokens vs 2000 tokens pour "Relations" complet)
- Réduction contextuelle intelligente : 20k+ → 12-15k tokens (Phase 1) → 6-10k tokens (Phase 2 avec chunks)

### Paradigme RLM
- Navigation programmatique du GDD, lecture récursive, mémoire de travail compacte, agrégation progressive
- Résout problème fondamental : contexte massif → environnement informationnel navigable

### Compatible existant
- S'intègre proprement avec `ContextBuilder` sans casser invariants
- Phase 2 utilise toujours `build_context_json()` (pas de bypass)

---

## Risks

### Non-déterminisme
- Agent peut choisir trajectoire différente (mitigation : seed + cache + traçabilité)

### Sélection inattendue
- RLM peut inclure éléments non souhaités (mitigation : override + lock + exclusions)

### Coût LLM
- Exploration outillée = plusieurs appels LLM (mitigation : budget séparé 100k tokens + cache + modèle GPT-5-mini pour sélection)

### Latence
- Sélection automatique ajoute délai avant génération (mitigation : cache + streaming progress)

### Tests
- Agent loop difficile à tester sans fixtures synthétiques (mitigation : tests avec mini-GDD + mocks LLM)

---

## Tests Required

### Unit
- `RLMContextSelector.select_context()` avec mocks LLM
- `ContextFieldManager.filter_fields_by_section_filters()` combine règles

### Integration
- `/api/v1/context/select-context` avec vrai LLM (tests coûteux, limiter)
- Fallback gracieux si RLM échoue

### E2E
- Workflow complet auto-selection → build_context → génération

---

## Acceptance Criteria

- [ ] Toggle "Auto Selection" dans UI contexte
- [ ] RLM produit `selected_elements` avec `section_filters`
- [ ] Phase 2 `build_context_json()` utilise `section_filters` correctement
- [ ] Réduction tokens : 20k+ → 12-15k sans perte pertinence
- [ ] Justifications affichées (utilisateur peut comprendre pourquoi élément inclus)
- [ ] Mode override fonctionne (ajout/force éléments même en auto)
- [ ] Fallback gracieux si RLM échoue (pas d'erreur, retourne hints uniquement)
- [ ] Traçabilité complète (trace contient trajectoire agent)

---

## Open Questions (Résolues)

1. **Modèle LLM pour sélection ?** ✅ **GPT-5-mini** recommandé (coût réduit, qualité suffisante pour sélection vs génération)
2. **Budget exploration ?** ✅ **100k tokens max** (modèle mini, coût très faible, séparé de budget génération)
3. **Cache sélections ?** ✅ **TTL 24h** recommandé (hash `user_instructions + sorted(hints) + expansion_radius + max_tokens_target`)
4. **Section filters granularité ?** ✅ **Sous-section pour MVP** (Phase 1), **Chunks ciblés pour Phase 2** (field_filters avec get_relation_chunks)
5. **Intégration embeddings ?** ✅ **BM25 suffit pour MVP** (vector search = V2.0 si recall insuffisant)

---

## Alternatives Considered

### Alternative 1 : Sélection manuelle uniquement
- **Rejeté** : Trop cognitivement coûteux, error-prone, ne résout pas problème dilution

### Alternative 2 : RAG classique (embedding + retrieval)
- **Rejeté** : Ne résout pas granularité (fiche complète vs sous-sections), pas de déductions

### Alternative 3 : Agent libre (full RLM avec contexte prêt prompt)
- **Rejeté** : Bypasserait `build_context_json()`, casserait invariants, trop complexe

### Alternative 4 : Pipeline déterministe (rules-based selection)
- **Considéré** : Plus simple, plus testable, mais moins flexible, ne résout pas granularité fine

### Alternative 5 : Granularité paragraphe (chunks à la volée)
- **Considéré** : Trop complexe MVP, granularité sous-section + chunks ciblés (Phase 2) suffit pour réduction tokens

---

## Consequences

### Positives
- Réduction significative friction utilisateur
- Amélioration recall (éléments pertinents non oubliés)
- Réduction tokens contexte (20k+ → 12-15k)
- Compatibilité avec architecture existante

### Négatives
- Complexité ajoutée (nouveau service RLM)
- Coût LLM supplémentaire (exploration outillée)
- Latence ajoutée (sélection automatique)
- Non-déterminisme (mitigation : seed + cache)

---

## Implementation Recommendations

### Architecture

**Abstraction GDDToolsProvider:**
```python
# services/gdd_tools_provider.py (NOUVEAU)
class GDDToolsProvider:
    """Wrapper pour exposer outils GDD au LLM via function calling."""
    def __init__(self, element_repository: ElementRepository):
        self._repo = element_repository
    
    def get_relation_chunks(
        self,
        source_id: str,
        target_id: str,
        relation_field: str = "Relations"
    ) -> Dict[str, Any]:
        """Extrait uniquement les relations communes entre deux personnages.
        
        Exemple: Uresaïr.Relations.Akthar (chunk commun) vs Uresaïr.Relations complet.
        Réduction tokens: 200 tokens vs 2000 tokens pour "Relations" complet.
        """
        # 1. Récupérer source_data et target_data via element_repository
        # 2. Extraire relations communes (intersection)
        # 3. Retourner chunks ciblés uniquement
```

**Limites RLM Agent:**
```python
class RLMContextSelector:
    MAX_TOOL_CALLS = 50  # Limite absolue appels outils (éviter boucles infinies)
    MAX_EXPLORATION_TOKENS = 100000  # Budget max exploration (modèle mini, coût faible)
    
    async def select_context(...) -> ContextSelectionResult:
        tool_call_count = 0
        exploration_tokens = 0
        
        while tool_call_count < MAX_TOOL_CALLS:
            # ... LLM loop ...
            tool_call_count += 1
            exploration_tokens += estimated_tokens
            
            if exploration_tokens > MAX_EXPLORATION_TOKENS:
                logger.warning("Budget exploration dépassé, utilisation hints uniquement")
                return self._fallback_to_hints(hints)
```

### Phase Implementation

**Phase 1 (MVP):**
- RLM service avec granularité **sous-section** (`section_filters.include/exclude`)
- GDDToolsProvider abstraction (outils GDD pour LLM)
- Extension `ContextFieldManager.filter_fields_by_section_filters()`
- Router `/api/v1/context/select-context`
- Frontend toggle "Auto Selection"

**Phase 2 (Amélioration):**
- Granularité **chunks ciblés** (`field_filters` avec `get_relation_chunks()`)
- Validation sections existantes (warnings, pas erreurs)
- Cache sélections (TTL 24h)
- Tests E2E complets

### File Structure

**Backend:**
```
services/
  ├── rlm_context_selector.py        # NEW: RLM orchestration
  ├── gdd_tools_provider.py          # NEW: Outils GDD pour LLM
  └── context_field_manager.py       # MODIFY: filter_fields_by_section_filters()

api/
  ├── routers/
  │   └── context.py                 # MODIFY: /select-context endpoint
  └── schemas/
      └── context.py                 # NEW: SelectContextRequest/Response
```

**Frontend:**
```
frontend/src/
  ├── components/generation/
  │   └── ContextSelector.tsx        # MODIFY: Toggle "Auto Selection"
  ├── store/
  │   └── generationStore.ts         # MODIFY: autoSelection state
  └── api/
      └── context.ts                 # MODIFY: selectContext() API call
```

**Tests:**
```
tests/
  ├── services/
  │   ├── test_rlm_context_selector.py    # NEW
  │   └── test_gdd_tools_provider.py      # NEW
  └── api/
      └── test_context.py                 # MODIFY: /select-context tests
```

## References

- **Recursive Language Models (RLM)** - arXiv:2512.24601 - Alex L. Zhang, Tim Kraska, Omar Khattab
- **Context Rot** - Hong et al., 2025
- **Baleen** - Khattab et al., 2021 (retrieval-augmented generation)
