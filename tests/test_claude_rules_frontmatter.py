"""Garde-fous sur le frontmatter des règles `.claude/rules/`.

Claude Code charge **toute** règle dépourvue de `paths:` à chaque session, au même
niveau que `CLAUDE.md`. Les champs `globs:` et `alwaysApply:` viennent de Cursor et
sont ignorés : les réintroduire ne restreint rien, ça rend la règle permanente sans
que personne ne le voie. Le dépôt a vécu ça — 41 règles, 119 Ko chargés en continu.

Ces tests figent donc trois invariants :

1. aucun champ Cursor résiduel ;
2. tout motif `paths` désigne au moins un fichier réel (un motif mort désactive la
   règle en silence, ce qui est pire qu'une règle absente) ;
3. les règles déclenchées par une **action** — pousser, ouvrir une PR, choisir un
   ton — restent toujours actives, car aucun chemin ne les ferait apparaître au bon
   moment.
"""
from __future__ import annotations

import os
import re
from pathlib import Path

import pytest
import yaml

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RULES_DIR = PROJECT_ROOT / ".claude" / "rules"

FRONTMATTER_RE = re.compile(r"^---\n(.*?)\n---\n", re.DOTALL)

#: Répertoires jamais explorés pour vérifier un motif. `.venv` et les worktrees
#: contiennent chacun une copie complète du dépôt : les traverser transformerait ce
#: test en minutes de parcours (cf. `.claude/rules/tests.md`).
EXCLUDED_DIRS = frozenset(
    {
        ".git",
        ".venv",
        "venv",
        "node_modules",
        "__pycache__",
        ".pytest_cache",
        ".mypy_cache",
        "worktrees",
        "dist",
        "build",
        ".archive",
        ".staging",
        "tmp",
    }
)

#: Règles qui doivent rester chargées à chaque session. Leur déclencheur n'est pas
#: un fichier lu mais une action entreprise : `git push`, `gh pr create`, déléguer,
#: répondre. Leur donner un `paths` les rendrait muettes précisément quand elles
#: comptent.
ALWAYS_ACTIVE = frozenset(
    {
        "agentivity.md",
        "application_role.md",
        "branching.md",
        "ci_before_push.md",
        "env.md",
        "git_commit.md",
        "interaction_style.md",
        "meta_agent.md",
        "shell_discipline.md",
        "workflow.md",
    }
)


def _rule_files() -> list[Path]:
    return sorted(RULES_DIR.glob("*.md"))


def _frontmatter(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    match = FRONTMATTER_RE.match(text)
    if not match:
        return {}
    try:
        return yaml.safe_load(match.group(1)) or {}
    except yaml.YAMLError as exc:  # pragma: no cover - message d'échec explicite
        raise AssertionError(f"{path.name} : frontmatter YAML invalide — {exc}") from exc


def _repo_files() -> list[str]:
    """Chemins POSIX relatifs à la racine, arborescences lourdes élaguées."""
    found: list[str] = []
    for dirpath, dirnames, filenames in os.walk(PROJECT_ROOT):
        dirnames[:] = [d for d in dirnames if d not in EXCLUDED_DIRS]
        rel_dir = Path(dirpath).relative_to(PROJECT_ROOT)
        for name in filenames:
            rel = rel_dir / name if str(rel_dir) != "." else Path(name)
            found.append(rel.as_posix())
    return found


@pytest.fixture(scope="module")
def repo_files() -> list[str]:
    return _repo_files()


def _expand_braces(pattern: str) -> list[str]:
    """Développe une seule alternance `{a,b}` — la forme utilisée par les règles."""
    match = re.search(r"\{([^{}]*)\}", pattern)
    if not match:
        return [pattern]
    variants = []
    for option in match.group(1).split(","):
        variants.extend(
            _expand_braces(pattern[: match.start()] + option + pattern[match.end() :])
        )
    return variants


def _matches(pattern: str, files: list[str]) -> bool:
    """Vrai si au moins un fichier du dépôt correspond, sémantique glob de Claude Code."""
    from fnmatch import fnmatch

    for variant in _expand_braces(pattern):
        # `**/` traverse les séparateurs, `*` non : fnmatch ne fait pas la
        # distinction, on l'approxime en testant la forme avec et sans le segment.
        candidates = {variant}
        if variant.endswith("/**"):
            candidates.add(variant + "/*")
            candidates.add(variant[:-3] + "/*")
        if "/**/" in variant:
            candidates.add(variant.replace("/**/", "/"))
        for candidate in candidates:
            if any(fnmatch(f, candidate) for f in files):
                return True
    return False


@pytest.mark.p0
@pytest.mark.parametrize("rule", _rule_files(), ids=lambda p: p.name)
def test_frontmatter_analysable(rule: Path) -> None:
    """Un `: ` non quoté dans une description casse l'analyse — et le `paths` avec.

    `description: Invariants. Procédure : skill x` était lu comme un mapping imbriqué :
    le frontmatter entier devenait invalide, donc la règle redevenait permanente sans
    que rien ne le signale.
    """
    assert isinstance(_frontmatter(rule), dict)


@pytest.mark.p0
@pytest.mark.parametrize("rule", _rule_files(), ids=lambda p: p.name)
def test_pas_de_champ_cursor(rule: Path) -> None:
    """`globs` et `alwaysApply` sont ignorés par Claude Code : ils trompent le lecteur."""
    front = _frontmatter(rule)
    interdits = sorted({"globs", "alwaysApply"} & set(front))
    assert not interdits, (
        f"{rule.name} porte {interdits}, champ(s) Cursor sans effet ici. "
        "Utiliser `paths:` pour restreindre, ou ne rien mettre pour rester actif."
    )


@pytest.mark.p0
@pytest.mark.parametrize("rule", _rule_files(), ids=lambda p: p.name)
def test_regles_declenchees_par_action_toujours_actives(rule: Path) -> None:
    """Une règle de processus ne peut pas être conditionnée à un chemin."""
    if rule.name not in ALWAYS_ACTIVE:
        return
    front = _frontmatter(rule)
    assert "paths" not in front, (
        f"{rule.name} se déclenche sur une action, pas sur un fichier : "
        "un `paths` la rendrait muette au moment où elle compte."
    )


@pytest.mark.p0
@pytest.mark.parametrize("rule", _rule_files(), ids=lambda p: p.name)
def test_motifs_paths_designent_des_fichiers_reels(
    rule: Path, repo_files: list[str]
) -> None:
    """Un motif mort désactive la règle en silence."""
    paths = _frontmatter(rule).get("paths")
    if not paths:
        return
    assert isinstance(paths, list), f"{rule.name} : `paths` doit être une liste"
    morts = [p for p in paths if not _matches(p, repo_files)]
    assert not morts, (
        f"{rule.name} : motif(s) sans correspondance dans le dépôt {morts}. "
        "Une règle qui ne peut pas se déclencher n'existe pas."
    )


@pytest.mark.p0
def test_crochets_echappes_dans_les_motifs() -> None:
    """`[` ouvre une classe de caractères : non échappé, le motif ne matche rien."""
    fautifs = []
    for rule in _rule_files():
        for pattern in _frontmatter(rule).get("paths") or []:
            if re.search(r"(?<!\\)\[", pattern):
                fautifs.append(f"{rule.name} -> {pattern}")
    assert not fautifs, f"crochet non échappé : {fautifs}"


@pytest.mark.p0
def test_toutes_les_regles_toujours_actives_existent() -> None:
    """La liste ci-dessus doit suivre les renommages et suppressions."""
    presentes = {p.name for p in _rule_files()}
    manquantes = sorted(ALWAYS_ACTIVE - presentes)
    assert not manquantes, (
        f"règles listées comme toujours actives mais absentes : {manquantes}"
    )


#: Au-delà, un fait technique a sans doute été ajouté à `CLAUDE.md` au lieu de la règle
#: de son thème. La section avait atteint 80 Ko, payés à chaque session.
CLAUDE_MD_MAX_BYTES = 28_000


@pytest.mark.p0
def test_claude_md_reste_court() -> None:
    """`CLAUDE.md` est chargé à chaque session : il route, il ne recopie pas."""
    size = len((PROJECT_ROOT / "CLAUDE.md").read_bytes())
    assert size <= CLAUDE_MD_MAX_BYTES, (
        f"CLAUDE.md pèse {size} octets (plafond {CLAUDE_MD_MAX_BYTES}) : déplacer le détail "
        "dans une règle à `paths`, voir `.claude/rules/claude_harness_authoring.md`."
    )


@pytest.mark.p0
def test_regles_citees_par_claude_md_existent() -> None:
    """Un renvoi vers une règle renommée laisserait le lecteur sans rien."""
    text = (PROJECT_ROOT / "CLAUDE.md").read_text(encoding="utf-8")
    cited = set(re.findall(r"\.claude/rules/([\w-]+\.md)", text))
    present = {p.name for p in _rule_files()}
    assert cited <= present, f"règles citées mais absentes : {sorted(cited - present)}"
    conditional = present - ALWAYS_ACTIVE
    assert conditional <= cited, f"règles sans ligne de routage : {sorted(conditional - cited)}"


#: Au-delà, une règle conditionnelle mêle plusieurs sujets : la découper par `paths`.
RULE_MAX_BYTES = 14_000

#: Code que les règles décrivent ; les tests qu'elles citent sont des preuves, pas des lieux.
_CODE_ROOTS = ("api/", "services/", "core/", "models/", "factories/", "frontend/src/")
_CODE_FILE = re.compile(r"\.(?:py|tsx?|css)$")
_TEST_FILE = re.compile(r"\.test\.tsx?$|/(?:__tests__|test|testFixtures)/")

#: Fichiers que beaucoup de règles nomment sans rien en dire de propre.
CARREFOURS = frozenset(
    {
        "api/container.py",
        "api/main.py",
        "frontend/src/App.tsx",
        "frontend/src/components/graph/BudgetReachedNotice.tsx",
        "frontend/src/components/graph/GraphCanvas.tsx",
        "frontend/src/components/graph/GraphEditor.tsx",
        "frontend/src/components/scene/shell/SceneShell.tsx",
        "frontend/src/store/drawerStore.ts",
        "frontend/src/store/graphStore.ts",
        "frontend/src/types/api.ts",
    }
)

#: Simples renvois : la règle nomme ce fichier, mais ce qu'il faut en savoir est ailleurs.
RENVOIS: dict[str, frozenset[str]] = {
    "ai_conversations.md": frozenset(
        {
            "frontend/src/components/shared/LineDiff.tsx",
            "frontend/src/hooks/useDrawerHost.ts",
            "frontend/src/hooks/useModalDrawer.ts",
            "frontend/src/utils/wordDiff.ts",
        }
    ),
    "backend_api.md": frozenset({"services/llm_cost_estimation.py"}),
    "frontend_testing.md": frozenset(
        {
            "frontend/src/api/documents.ts",
            "frontend/src/hooks/useNarrowInlineSize.ts",
            "frontend/src/hooks/useViewportMode.ts",
        }
    ),
    "game_systems_integration.md": frozenset({"frontend/src/types/dialogueFlags.ts"}),
    "graph_editor.md": frozenset(
        {
            "frontend/src/components/scene/shell/OpenScene.tsx",
            "frontend/src/components/scene/shell/SceneDrawerModal.tsx",
            "frontend/src/hooks/useDialogueLoader.ts",
            "frontend/src/store/slices/edgeSlice.ts",
            "frontend/src/store/slices/layoutSlice.ts",
            "frontend/src/store/slices/nodeSlice.ts",
            "frontend/src/store/slices/persistenceSlice.ts",
            "frontend/src/store/slices/undoSlice.ts",
            "frontend/src/utils/scriptPath.ts",
        }
    ),
    "graph_generation.md": frozenset({"frontend/src/store/writeSlot/model.ts", "frontend/src/utils/graphLinks.ts"}),
    "graph_store.md": frozenset(
        {
            "frontend/src/store/writeSlot/replyOptions.ts",
            "frontend/src/utils/dialogueFlagBindings.ts",
            "frontend/src/utils/documentValidationFieldErrors.ts",
        }
    ),
    "guest_first_auth.md": frozenset(
        {
            "frontend/src/components/scene/shell/sceneCoverModel.ts",
            "frontend/src/store/gddImageStore.ts",
        }
    ),
    "mechanics_catalog.md": frozenset({"frontend/src/store/writeSlot/optionHistory.ts"}),
    "prompt_structure.md": frozenset({"frontend/src/components/scene/shell/SceneContextDrawer.tsx"}),
    "scene_home.md": frozenset(
        {
            "frontend/src/components/generation/ABTreeReading.tsx",
            "frontend/src/components/scene/shell/SceneStatusBar.tsx",
        }
    ),
    "scene_keyboard.md": frozenset({"frontend/src/components/graph/nodes/TextCardNode.tsx"}),
    "scene_lots.md": frozenset(
        {
            "frontend/src/components/graph/sceneWriteSlots.ts",
            "frontend/src/components/scene/DialogueChoiceField.tsx",
            "frontend/src/components/scene/DialogueLineField.tsx",
            "frontend/src/components/scene/intendedEnd.tsx",
            "frontend/src/components/scene/shell/useSceneShortcuts.ts",
        }
    ),
    "scene_mechanics.md": frozenset(
        {
            "frontend/src/components/graph/nodes/TextCardNode.tsx",
            "frontend/src/components/scene/InSituTextField.tsx",
            "frontend/src/components/scene/intendedEnd.tsx",
            "frontend/src/components/scene/shell/useSceneShortcuts.ts",
            "frontend/src/components/shared/DialogueLineText.tsx",
            "frontend/src/hooks/useSkillCheckCatalog.ts",
        }
    ),
    "scene_mobile.md": frozenset({"frontend/src/hooks/useSceneReadOnly.ts"}),
    "scene_play.md": frozenset({"frontend/src/store/scriptPathStore.ts"}),
    "scene_rewrite_review.md": frozenset(
        {
            "frontend/src/components/scene/InSituTextField.tsx",
            "frontend/src/components/shared/DialogueLineText.tsx",
        }
    ),
    "scene_versions.md": frozenset({"frontend/src/store/writeSlotStore.ts"}),
    "settings_profiles_templates.md": frozenset(
        {
            "frontend/src/hooks/useDialogueLoader.ts",
            "frontend/src/store/batchJobPolling.ts",
        }
    ),
    "storage.md": frozenset({"api/dependencies.py"}),
    "subagents.md": frozenset({"api/routers/graph_generation_stream.py"}),
    "tests.md": frozenset({"core/context/context_builder.py"}),
    "ui_charter.md": frozenset({"frontend/src/utils/createScene.ts"}),
    "write_slot.md": frozenset(
        {
            "frontend/src/store/sceneLotStore.ts",
            "frontend/src/store/slices/undoSlice.ts",
            "frontend/src/utils/wordDiff.ts",
            "services/unity_dialogue_search_fields.py",
        }
    ),
}


def _glob_regex(pattern: str) -> re.Pattern[str]:
    """Sémantique de `paths:` : `**` traverse les dossiers, `*` non."""
    out = ""
    for part in re.split(r"(\*\*/|\*\*|\*|\?)", pattern):
        out += {"**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]"}.get(part, re.escape(part))
    return re.compile(out)


def _loads(rule: Path) -> list[re.Pattern[str]]:
    return [
        _glob_regex(variant)
        for pattern in _frontmatter(rule).get("paths") or []
        for variant in _expand_braces(pattern)
    ]


def _code_index(repo_files: list[str]) -> dict[str, set[str]]:
    """Fichier par nom, par fin de chemin et, si le nom est composé, sans extension."""
    index: dict[str, set[str]] = {}
    for file in repo_files:
        if not (file.startswith(_CODE_ROOTS) and _CODE_FILE.search(file)) or _TEST_FILE.search(file):
            continue
        parts = file.split("/")
        for start in range(len(parts)):
            suffix = "/".join(parts[start:])
            index.setdefault(suffix, set()).add(file)
            stem = _CODE_FILE.sub("", suffix)
            if "/" in stem or re.search(r"[a-z][A-Z]", stem):
                index.setdefault(stem, set()).add(file)
    return index


def _named_files(rule: Path, index: dict[str, set[str]]) -> set[str]:
    """Fichiers que la règle nomme entre accents graves, quand le nom n'en désigne qu'un."""
    body = FRONTMATTER_RE.sub("", rule.read_text(encoding="utf-8"), count=1)
    named: set[str] = set()
    for code in re.findall(r"`([^`\n]+)`", body):
        for variant in _expand_braces(code):
            for token in re.findall(r"[\w./-]+", variant):
                files = index.get(token, set())
                if len(files) == 1:
                    named |= files
    return named


@pytest.mark.p0
def test_une_regle_se_charge_sur_les_fichiers_qu_elle_nomme(repo_files: list[str]) -> None:
    """Un fait sur un fichier que `paths` ne couvre pas n'est jamais lu par qui l'ouvre."""
    index = _code_index(repo_files)
    oublis: dict[str, list[str]] = {}
    perimes: dict[str, list[str]] = {}
    for rule in _rule_files():
        patterns = _loads(rule)
        if not patterns:
            continue
        uncovered = {f for f in _named_files(rule, index) if not any(p.fullmatch(f) for p in patterns)}
        renvois = RENVOIS.get(rule.name, frozenset())
        if reste := sorted(uncovered - CARREFOURS - renvois):
            oublis[rule.name] = reste
        if inutiles := sorted(renvois - uncovered):
            perimes[rule.name] = inutiles
    assert not oublis, (
        f"fichiers nommés par une règle qui ne se charge pas sur eux : {oublis}. "
        "Élargir son `paths:`, ou l'inscrire dans RENVOIS si ce n'est qu'un renvoi."
    )
    assert not perimes, f"RENVOIS à retirer, la règle les couvre ou ne les nomme plus : {perimes}"
    assert RENVOIS.keys() <= {p.name for p in _rule_files()}


@pytest.mark.p0
def test_une_regle_conditionnelle_reste_courte() -> None:
    """Une règle lourde se paie à chaque fichier ouvert de son thème."""
    lourdes = {
        rule.name: size
        for rule in _rule_files()
        if rule.name not in ALWAYS_ACTIVE and (size := len(rule.read_bytes())) > RULE_MAX_BYTES
    }
    assert not lourdes, f"règles au-dessus de {RULE_MAX_BYTES} octets, à découper : {lourdes}"
