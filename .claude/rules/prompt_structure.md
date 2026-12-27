---
description: Affichage du prompt envoyé au modèle — structure JSON du serveur, sections repliables, repli sans structure
paths:
  - "frontend/src/utils/promptSections.ts"
  - "frontend/src/components/generation/StructuredPromptView.tsx"
  - "core/prompt/prompt_engine.py"
  - "frontend/src/components/graph/PromptViewerModal.tsx"
---
- **Le prompt de la suite s'affiche sur sa structure, jamais en découpant son texte** : `StructuredPromptView` montre `structured_prompt`, que `PromptEngine.build_prompt` tire du XML envoyé (`_parse_xml_to_prompt_structure`, `core/prompt/prompt_engine.py`). Un titre, un ordre ou un regroupement se change là-bas. Un prompt sans structure s'affiche entier, tel qu'envoyé, dans une section « Prompt » (`wholePromptSection`). L'ancien découpeur (`### SECTION X`, `--- PNJ 1 ---`) est parti le 2026-12-26 : plus aucun prompt n'a ce format. « Voir le prompt » d'une réplique (`PromptViewerModal`) lit, lui, un prompt gardé au suivi d'usage, qui n'a que du texte : il le sépare sur les intitulés de la consigne.
- **`parsePromptFromJson`** (`promptSections.ts`) : le contexte GDD n'a pas de section à lui, chaque catégorie passe au premier niveau, puis une ligne par fiche (nom de `metadata`, jamais « PNJ 1 »), puis ses rubriques. Une fiche à rubrique unique montre son contenu sans niveau de plus ; `raw_content` passe avant `content`.
- **`StructuredPromptView`** : tout est replié au départ, le numéro « SECTION 2A. » ne s'affiche pas, et refermer une section referme ses sous-sections. Seul appelant : « Prompt complet de la suite » (`SceneContextDrawer`), sur la réponse de `prompt-preview`.
- **Tests** : `promptSections.test.ts` (structure JSON), `StructuredPromptView.test.tsx` (accordéon, repli). Les trois formes du prompt : `docs/prompts/PROMPT_STRUCTURE.md`.
