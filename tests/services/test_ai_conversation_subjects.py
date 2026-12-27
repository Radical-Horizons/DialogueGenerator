"""Sujets « Demander » (story 20.22) : ``gdd_query``, ``ui_help``, sources citées, guides."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import pytest

from services.ai_conversation_contract import InvalidSubjectError
from services.ai_conversation_subjects import (
    GDD_QUERY_INSTRUCTIONS,
    SCREEN_LABELS,
    GddQuerySubjectResolver,
    UiHelpSubjectResolver,
    gdd_fiches_reader,
    share_budget,
    split_cited_sources,
)
from services.gdd_fiches_service import GddFichesService
from services.help_guides import (
    SCREEN_SECTIONS,
    default_guides_dir,
    parse_guide,
    read_guide,
    plain_guide_text,
    read_all_guides,
    screen_section,
    whitelisted_guide_ids,
)

URESAIR_ID = "1996e4d2-1b45-80c4-9c73-ddac6322e9bd"
CULT_ID = "1886e4d2-1b45-81b8-ad16-dcfa990112f1"
FORGE_ID = "b475d40b-597c-40a8-8b11-3561d774f459"
USER = {"id": "writer-a", "role": "writer"}


def _write(folder: Path, name: str, page_id: str, values: dict[str, Any], sections: dict[str, str]) -> None:
    """Écrit une fiche au format des shards."""
    folder.mkdir(parents=True, exist_ok=True)
    record = {
        "Nom": name,
        "values": values,
        "sections": sections,
        "section_titles": {key: key.capitalize() for key in sections},
        "notion_page_id": page_id,
    }
    (folder / f"{name.replace(' ', '_')}_{page_id}.json").write_text(
        json.dumps(record, ensure_ascii=False), encoding="utf-8"
    )


@pytest.fixture
def gdd_root(tmp_path: Path) -> Path:
    """Trois fiches : Uresaïr (nommée), le Culte (qui la cite), une forge (sans rapport)."""
    root = tmp_path / "GDD_categories"
    _write(
        root / "personnages",
        "Uresaïr",
        URESAIR_ID,
        {"Épithète": "L'Effigie de Jade", "Occupation": "Seigneuresse oubliée"},
        {"resume": "Uresaïr craint l'oubli plus que la mort. " + "Elle attend. " * 400},
    )
    _write(
        root / "communautes",
        "Culte de l'Anentropie",
        CULT_ID,
        {"Type": "Faction"},
        {"resume": "Le culte vénère Uresaïr et redoute l'oubli."},
    )
    _write(root / "lieux", "Chaudières", FORGE_ID, {"Type": "Lieu"}, {"resume": "Une forge brûlante."})
    for folder in ("objets", "especes"):
        (root / folder).mkdir()
    return root


def _gdd_resolver(root: Path, **kwargs: Any) -> GddQuerySubjectResolver:
    """Résolveur ``gdd_query`` sur un GDD de test."""
    return GddQuerySubjectResolver(gdd_fiches_reader(lambda: root), **kwargs)


# --- find_for_question ------------------------------------------------------


def test_find_for_question_puts_named_fiche_first(gdd_root: Path) -> None:
    """Le nom contenu dans la question passe avant les fiches qui le citent."""
    service = GddFichesService(gdd_root=gdd_root, dialogues_dir=None, can_list=lambda _i, _p: False)
    found = service.find_for_question("Qu'est-ce que craint URESAIR ?", 5)
    assert [f["name"] for f in found] == ["Uresaïr", "Culte de l'Anentropie"]
    assert found[0] == {
        "id": URESAIR_ID,
        "category": "personnages",
        "category_label": "Personnages",
        "name": "Uresaïr",
        "context_key": "characters",
    }


def test_find_for_question_ignores_stopwords_and_short_words(gdd_root: Path) -> None:
    """Une question sans mot porteur ne trouve rien (pas de fiche au hasard)."""
    service = GddFichesService(gdd_root=gdd_root, dialogues_dir=None, can_list=lambda _i, _p: False)
    assert service.find_for_question("Comment tu vas, dis-moi ?", 5) == []
    assert service.find_for_question("forge", 0) == []


# --- gdd_query ----------------------------------------------------------------


def test_gdd_query_seed_numbers_extracts_and_sources(gdd_root: Path) -> None:
    """Extraits numérotés, sources dans l'ordre, consigne de citation, clé sans le texte."""
    seed = _gdd_resolver(gdd_root).resolve({"kind": "gdd_query", "question": "  Que craint Uresaïr ?  "}, USER)
    assert seed.subject == {"kind": "gdd_query", "question": "Que craint Uresaïr ?"}
    assert seed.title == "Que craint Uresaïr ?"
    assert seed.subject_key.startswith("gdd_query:") and "Uresa" not in seed.subject_key
    assert seed.instructions == GDD_QUERY_INSTRUCTIONS
    assert "SOURCES : 1, 3" in seed.instructions
    note = seed.context_messages[0]["content"]
    assert "[1] Uresaïr — Personnages" in note
    assert "[2] Culte de l'Anentropie — Communautés" in note
    assert "Chaudières" not in note
    assert seed.generation["sources"] == [
        {
            "key": "1",
            "kind": "fiche",
            "name": "Uresaïr",
            "category": "personnages",
            "category_label": "Personnages",
            "entry_id": URESAIR_ID,
        },
        {
            "key": "2",
            "kind": "fiche",
            "name": "Culte de l'Anentropie",
            "category": "communautes",
            "category_label": "Communautés",
            "entry_id": CULT_ID,
        },
    ]
    assert seed.origin_model_name is None


def test_gdd_query_without_fiche_says_so(gdd_root: Path) -> None:
    """Aucune fiche : note explicite, aucune source."""
    seed = _gdd_resolver(gdd_root).resolve({"question": "Quelle est la météo à Paris ?"}, USER)
    assert seed.generation["sources"] == []
    assert "Aucune fiche du GDD" in seed.context_messages[0]["content"]


def test_gdd_query_extracts_share_a_fixed_budget(gdd_root: Path) -> None:
    """La fiche longue est coupée ; la courte reste entière ; le total tient le budget."""
    seed = _gdd_resolver(gdd_root, budget_tokens=200).resolve({"question": "Que craint Uresaïr ?"}, USER)
    note = seed.context_messages[0]["content"]
    assert "Le culte vénère Uresaïr et redoute l'oubli." in note
    assert "…" in note
    assert len(note) < 200 * 4 + 400


def test_gdd_query_refuses_blank_question(gdd_root: Path) -> None:
    """Question vide refusée, à la résolution comme au contrôle d'accès."""
    resolver = _gdd_resolver(gdd_root)
    with pytest.raises(InvalidSubjectError):
        resolver.resolve({"question": "   "}, USER)
    with pytest.raises(InvalidSubjectError):
        resolver.check_access({"question": ""}, USER)


def test_share_budget_is_max_min() -> None:
    """Les courts entiers, le reste également partagé entre les longs."""
    assert share_budget([10, 1000, 1000], 310) == [10, 150, 150]
    assert share_budget([], 100) == []
    assert sum(share_budget([500, 700], 300)) <= 300


# --- split_cited_sources ----------------------------------------------------

SOURCES = [
    {"key": "1", "kind": "fiche", "name": "A"},
    {"key": "2", "kind": "fiche", "name": "B"},
    {"key": "3", "kind": "fiche", "name": "C"},
]


@pytest.mark.parametrize(
    ("answer", "text", "keys"),
    [
        ("Réponse.\n\nSOURCES : 3, 1", "Réponse.", ["3", "1"]),
        ("Réponse.\n**Sources :** 2, 2, 9\n\n", "Réponse.", ["2"]),
        ("Réponse.\nSOURCES : aucune", "Réponse.", []),
        ("Réponse sans ligne.", "Réponse sans ligne.", []),
        ("Les sources : 1 ne comptent pas ici.\nFin.", "Les sources : 1 ne comptent pas ici.\nFin.", []),
    ],
)
def test_split_cited_sources(answer: str, text: str, keys: list[str]) -> None:
    """Seule la dernière ligne compte ; numéro inconnu ignoré ; doublon dédoublonné."""
    stripped, cited = split_cited_sources(answer, SOURCES)
    assert stripped == text
    assert [s["key"] for s in cited] == keys


# --- ui_help -------------------------------------------------------------------


@pytest.fixture
def guides_dir(tmp_path: Path) -> Path:
    """Deux guides de la liste blanche, un fichier hors format et un sous-dossier."""
    folder = tmp_path / "auteur"
    folder.mkdir()
    (folder / "ecrans.md").write_text(
        "# Les écrans\n\nIntro.\n\n## Scène — vue Script\n\nLe Script montre les blocs.\n\n"
        "## Accueil\n\nLa liste des scènes.\n",
        encoding="utf-8",
    )
    (folder / "lot.md").write_text(
        "# Lot\n\n## Lancer un lot\n\nCTRL+MAJ+↵ ouvre le tiroir Lot.\n\n## Revue\n\nG garde.\n",
        encoding="utf-8",
    )
    (folder / "SECRET.md").write_text("# Secret\n\nmot de passe", encoding="utf-8")
    (folder / "sub").mkdir()
    (folder / "sub" / "deploy.md").write_text("# Déploiement\n\nssh", encoding="utf-8")
    (tmp_path / "SECURITY.md").write_text("# Sécurité\n\nclé", encoding="utf-8")
    return folder


def test_whitelist_reads_only_author_guides(guides_dir: Path) -> None:
    """Liste blanche : fichiers ``*.md`` du dossier au nom conforme ; rien d'autre n'est lu."""
    assert whitelisted_guide_ids(guides_dir) == ["ecrans", "lot"]
    assert read_guide(guides_dir, "SECRET") is None
    assert read_guide(guides_dir, "../SECURITY") is None
    assert read_guide(guides_dir, "sub/deploy") is None
    assert read_guide(guides_dir, "absent") is None


def test_parse_guide_sections_and_anchors() -> None:
    """Titre, intro « En bref », ancres sans accents et uniques."""
    guide = parse_guide("g", "# Titre\n\nIntro.\n\n## Écrire et générer\n\nA\n\n## Écrire et générer\n\nB\n")
    assert guide.title == "Titre"
    assert [(s.id, s.title, s.text) for s in guide.sections] == [
        ("en-bref", "En bref", "Intro."),
        ("ecrire-et-generer", "Écrire et générer", "A"),
        ("ecrire-et-generer-2", "Écrire et générer", "B"),
    ]


def test_explicit_anchor_is_kept_and_removed_from_the_title() -> None:
    """« ## Titre {#ancre} » : le titre change, l'ancre reste ; une ancre mal formée reste du texte."""
    guide = parse_guide("g", "# T\n\n## Écrire une réponse {#les-reponses}\n\nA\n\n## Fin {#Mal formée}\n\nB\n")
    assert [(s.id, s.title) for s in guide.sections] == [
        ("les-reponses", "Écrire une réponse"),
        ("fin-mal-formee", "Fin {#Mal formée}"),
    ]


def test_guides_follow_the_reading_order(tmp_path: Path) -> None:
    """L'ordre de lecture d'abord, les guides hors liste ensuite, par identifiant."""
    for guide_id in ("ecrans", "zeta", "accueil", "alpha", "premiers-pas"):
        (tmp_path / f"{guide_id}.md").write_text(f"# {guide_id}\n\nTexte.\n", encoding="utf-8")
    assert whitelisted_guide_ids(tmp_path) == ["premiers-pas", "accueil", "ecrans", "alpha", "zeta"]


def test_images_and_links_reach_the_model_as_text(tmp_path: Path) -> None:
    """Ni chemin d'image ni adresse de lien dans ce que lit le modèle."""
    source = 'Voir [Jouer](jouer.md#choisir).\n\n![Une réplique et ses réponses](reponses "Vue Script.")'
    assert plain_guide_text(source) == "Voir Jouer.\n\nUne réplique et ses réponses"
    (tmp_path / "ecrans.md").write_text(f"# Écrans\n\n## Accueil\n\n{source}\n", encoding="utf-8")
    seed = UiHelpSubjectResolver(lambda: tmp_path).resolve({"question": "Où ?", "screen": "accueil"}, USER)
    note = seed.context_messages[0]["content"]
    assert "Voir Jouer." in note and "jouer.md" not in note and "](" not in note


@pytest.mark.parametrize("screen", sorted(SCREEN_SECTIONS))
def test_shipped_guides_all_reach_the_model(screen: str) -> None:
    """Budget de l'IA : aucune section des guides livrés n'est écartée ni coupée, sur aucun écran."""
    guides = read_all_guides(default_guides_dir())
    seed = UiHelpSubjectResolver(default_guides_dir).resolve(
        {"question": "Comment générer les suites d'un test ?", "screen": screen}, USER
    )
    sent = {(s["guide_id"], s["section_id"]) for s in seed.generation["sources"]}
    assert sent == {(guide.id, section.id) for guide in guides for section in guide.sections}
    note = seed.context_messages[0]["content"]
    for guide in guides:
        for section in guide.sections:
            assert plain_guide_text(section.text) in note, f"{guide.id}#{section.id}"


def test_every_screen_has_a_label() -> None:
    """Un écran sans libellé ferait échouer la question posée depuis lui."""
    assert set(SCREEN_LABELS) == set(SCREEN_SECTIONS)


def test_ui_help_seed_screen_first_then_relevant_sections(guides_dir: Path) -> None:
    """L'écran ouvert d'abord, puis les sections par pertinence ; raccourcis bornés."""
    resolver = UiHelpSubjectResolver(lambda: guides_dir)
    seed = resolver.resolve(
        {
            "question": "Comment lancer un lot ?",
            "screen": "scene.script",
            "shortcuts": ["CTRL+K · Ouvrir la palette", "CTRL+K · Ouvrir la palette", " "],
        },
        USER,
    )
    sources = seed.generation["sources"]
    assert (sources[0]["guide_id"], sources[0]["section_id"]) == ("ecrans", "scene-vue-script")
    assert (sources[1]["guide_id"], sources[1]["section_id"]) == ("lot", "lancer-un-lot")
    assert all(s["kind"] == "guide" for s in sources)
    assert seed.generation["screen_label"] == "Scène — vue Script"
    assert seed.subject["shortcuts"] == ["CTRL+K · Ouvrir la palette"]
    note = seed.context_messages[0]["content"]
    assert "Écran ouvert : Scène — vue Script" in note
    assert "- CTRL+K · Ouvrir la palette" in note
    assert "mot de passe" not in note and "ssh" not in note and "clé" not in note


def test_ui_help_budget_drops_sections_that_do_not_fit(guides_dir: Path) -> None:
    """Budget serré : l'écran passe, les sections qui ne tiennent plus sont laissées."""
    seed = UiHelpSubjectResolver(lambda: guides_dir, budget_tokens=10).resolve(
        {"question": "lot", "screen": "accueil"}, USER
    )
    keys = [(s["guide_id"], s["section_id"]) for s in seed.generation["sources"]]
    assert keys[0] == ("ecrans", "accueil")
    assert len(seed.context_messages[0]["content"]) < 1000


@pytest.mark.parametrize(
    "subject",
    [
        {"question": "Où ?", "screen": "admin"},
        {"question": "Où ?", "screen": "accueil", "shortcuts": ["x" * 200]},
        {"question": "Où ?", "screen": "accueil", "shortcuts": ["a"] * 81},
        {"question": "", "screen": "accueil"},
    ],
)
def test_ui_help_refuses_invalid_subject(guides_dir: Path, subject: dict[str, Any]) -> None:
    """Écran inconnu, raccourcis hors bornes, question vide : refusés."""
    resolver = UiHelpSubjectResolver(lambda: guides_dir)
    with pytest.raises(InvalidSubjectError):
        resolver.resolve(subject, USER)
    with pytest.raises(InvalidSubjectError):
        resolver.check_access(subject, USER)


def test_shipped_screens_guide_covers_every_screen() -> None:
    """Chaque écran annonçable a sa section dans le guide « ecrans » livré."""
    guides = default_guides_dir()
    for screen in SCREEN_SECTIONS:
        located = screen_section(guides, screen)
        assert located is not None, screen
        assert located[1].text
