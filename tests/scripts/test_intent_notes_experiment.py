"""Expérience des notes d'intention (story 20.23) : script testé sur faux client, aucun appel LLM."""
from __future__ import annotations

import asyncio
import copy
import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import pytest

from scripts.llm_probes import intent_notes_experiment as exp
from scripts.llm_probes.intent_notes_experiment import ApiError, ApiUnavailable, JudgeVerdict

INTENTION = "Faire céder le PNJ sans qu'il perde la face."


def _scene_document(index: int, replies: int = 6, with_sheet: bool = True) -> Dict[str, Any]:
    """Scène factice : START relié à ``replies`` répliques écrites, plus des réponses inéligibles."""
    choices: List[Dict[str, Any]] = [
        {"choiceId": f"c{i}", "text": f"Réponse {i}", "targetNode": f"node-{index}-{i}"} for i in range(replies)
    ]
    choices += [
        {"choiceId": "fin", "text": "Partir.", "targetNode": "END"},
        {"choiceId": "vide", "text": "Rien.", },
        {"choiceId": "test", "text": "Forcer.", "test": "Force+Athlétisme:10", "testSuccessNode": f"node-{index}-test"},
        {"choiceId": "absente", "text": "Ailleurs.", "targetNode": "node-absent"},
    ]
    nodes: List[Dict[str, Any]] = [{"id": "START", "speaker": "Grish", "line": "Bonjour.", "choices": choices}]
    nodes += [
        {"id": f"node-{index}-{i}", "speaker": "Grish", "line": f"Suite {i}.", "choices": []} for i in range(replies)
    ]
    nodes.append({"id": f"node-{index}-test", "speaker": "Grish", "line": "Issue.", "choices": []})
    document: Dict[str, Any] = {"schemaVersion": "1.1.0", "nodes": nodes}
    if with_sheet:
        document["scene"] = {
            "npcs": [{"entryId": "p1", "name": "Mira"}, {"entryId": "p2", "name": "Grish"}],
            "pc": {"entryId": "pj", "name": "L'Éthérée"},
            "place": {"entryId": "l1", "name": "La forge"},
            "brief": "Grish refuse @Mira.",
            "linkedEntries": [
                {"category": "items", "name": "Marteau", "mode": "excerpt", "entryId": "i1"},
                {"category": "chapters", "name": "Chapitre 1", "entryId": None},
            ],
            "tones": ["tendu"],
            "contextBudget": 20000,
        }
    return document


class FakeApi:
    """Faux client de l'API : enregistre chaque appel, renvoie des sorties déterministes."""

    def __init__(
        self,
        documents: Dict[str, Dict[str, Any]],
        estimate_eur: float = 0.0368,
        reachable: bool = True,
        fail_generation_at: Optional[int] = None,
        fail_estimate: bool = False,
    ) -> None:
        """``estimate_eur`` par nœud ; ``reachable`` faux ⇒ health lève ; ``fail_*`` ⇒ HTTP 500."""
        self.documents = documents
        self.estimate_eur = estimate_eur
        self.reachable = reachable
        self.fail_generation_at = fail_generation_at
        self.fail_estimate = fail_estimate
        self.generated: List[Dict[str, Any]] = []
        self.estimates: List[Dict[str, Any]] = []
        self.previews: List[Dict[str, Any]] = []

    def health(self) -> None:
        """Lève si l'API est « éteinte »."""
        if not self.reachable:
            raise ApiUnavailable("API injoignable (http://127.0.0.1:1) : connexion refusée")

    def list_document_ids(self) -> List[str]:
        """Ordre volontairement inversé : le tirage ne doit pas en dépendre."""
        return list(reversed(list(self.documents)))

    def get_document(self, document_id: str) -> Dict[str, Any]:
        """Copie du document (la requête ne doit pas le muter)."""
        return copy.deepcopy(self.documents[document_id])

    def estimate_cost(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """Estimation fixe, sans appel."""
        if self.fail_estimate:
            raise ApiError("POST /estimate-cost : HTTP 500 — boom")
        self.estimates.append(request)
        return {"estimated_cost_eur": self.estimate_eur, "prompt_tokens": 12000, "completion_tokens": 900}

    def prompt_preview(self, request: Dict[str, Any]) -> Dict[str, Any]:
        """Prompt complet fictif."""
        self.previews.append(request)
        return {"raw_prompt": f"PROMPT COMPLET {request['parent_node_id']}"}

    def generate_node(self, request: Dict[str, Any]) -> Tuple[Dict[str, Any], Optional[str]]:
        """Sortie du bras : la réplique dit si l'intention était demandée."""
        if self.fail_generation_at is not None and len(self.generated) + 1 == self.fail_generation_at:
            raise ApiError("POST /generate-node : HTTP 502 — modèle indisponible")
        self.generated.append(request)
        arm = "AVEC" if request["intent_notes"] else "SANS"
        node = {"id": f"gen-{len(self.generated)}", "speaker": "Grish", "line": f"Réplique {arm}.", "choices": [{"text": "Ok."}]}
        response: Dict[str, Any] = {"node": node, "suggested_connections": [], "parent_node_id": request["parent_node_id"]}
        if request["intent_notes"]:
            response["intentions"] = {node["id"]: INTENTION}
        return response, f"req-{len(self.generated)}"

    def usage_cost_usd(self, request_id: str) -> Optional[float]:
        """Coût réel fixe par génération."""
        return 0.03


class FakeJudge:
    """Juge factice : 7 à la réplique « AVEC », 6 à « SANS », où qu'elle soit (X ou Y)."""

    def __init__(self, with_score: float = 7.0, without_score: float = 6.0, cost: float = 0.02) -> None:
        """Notes par bras et coût par jugement."""
        self.with_score = with_score
        self.without_score = without_score
        self.cost = cost
        self.prompts: List[str] = []

    async def __call__(self, prompt: str) -> Tuple[JudgeVerdict, float]:
        """Lit les sorties X et Y du prompt et note chaque bras."""
        self.prompts.append(prompt)
        x_part = prompt.split("=== SORTIE X ===")[1].split("=== SORTIE Y ===")[0]
        x_is_with = "Réplique AVEC" in x_part
        with_score, without_score = self.with_score, self.without_score
        return (
            JudgeVerdict(
                score_x=with_score if x_is_with else without_score,
                score_y=without_score if x_is_with else with_score,
                reason="Juge factice.",
            ),
            self.cost,
        )


def _library(scenes: int = 6) -> Dict[str, Dict[str, Any]]:
    """Bibliothèque de ``scenes`` scènes à fiche."""
    return {f"scene-{i}": _scene_document(i) for i in range(scenes)}


def _price(prompt_tokens: int, completion_tokens: int) -> float:
    """Tarif factice : 1 $ par million de tokens d'entrée, 8 $ de sortie."""
    return prompt_tokens / 1_000_000 + completion_tokens * 8 / 1_000_000


def test_eligible_targets_keep_only_linked_untested_written_replies() -> None:
    """Fin, réponse vide, réponse testée et cible absente sont écartées."""
    targets = exp.eligible_targets(_scene_document(0, replies=2))
    assert targets == [("START", 0, "node-0-0"), ("START", 1, "node-0-1")]


def test_select_targets_is_seeded_capped_per_scene_and_independent_of_listing_order() -> None:
    """20 cibles, 4 par scène au plus, mêmes cibles pour la même graine quel que soit l'ordre."""
    library = _library()
    targets = exp.select_targets(library, seed=7)
    assert len(targets) == 20
    per_scene: Dict[str, int] = {}
    for target in targets:
        per_scene[target.document_id] = per_scene.get(target.document_id, 0) + 1
    assert max(per_scene.values()) <= 4
    reordered = dict(reversed(list(library.items())))
    assert [t.label for t in exp.select_targets(reordered, seed=7)] == [t.label for t in targets]
    assert [t.label for t in exp.select_targets(library, seed=8)] != [t.label for t in targets]


def test_select_targets_prefers_scenes_with_a_sheet() -> None:
    """Une scène sans fiche ne sert qu'à compléter."""
    library = {"sans-fiche": _scene_document(9, with_sheet=False), **_library(5)}
    targets = exp.select_targets(library, seed=1)
    assert all(target.document_id != "sans-fiche" for target in targets)


def test_scene_request_reopens_the_reply_without_dialogue_id() -> None:
    """Réponse rouverte, réplique d'origine retirée, fiche traduite, aucun dialogue_id."""
    document = _scene_document(0, replies=2)
    request = exp.build_scene_request(document, "START", 1, "node-0-1")
    assert "dialogue_id" not in request
    assert "targetNode" not in request["parent_node_content"]["choices"][1]
    assert request["parent_node_content"]["choices"][0]["targetNode"] == "node-0-0"
    assert all(node["id"] != "node-0-1" for node in request["dialogue_nodes"])
    sent_parent = next(node for node in request["dialogue_nodes"] if node["id"] == "START")
    assert "targetNode" not in sent_parent["choices"][1]
    assert document["nodes"][0]["choices"][1]["targetNode"] == "node-0-1"
    assert request["npc_speaker_id"] == "Grish"
    assert request["player_character_id"] == "L'Éthérée"
    assert request["target_choice_index"] == 1
    selections = request["context_selections"]
    assert selections["characters_full"] == ["Mira", "Grish"]
    assert selections["characters_excerpt"] == ["L'Éthérée"]
    assert selections["items_excerpt"] == ["Marteau"]
    assert selections["chapters"] == ["Chapitre 1"]
    assert selections["scene_location"] == {"lieu": "La forge"}
    assert selections["locations_full"] == ["La forge"]
    assert selections["scene_protagonists"] == {"personnage_a": "L'Éthérée", "personnage_b": "Grish"}
    assert request["user_instructions"].startswith("Brief de la scène : Grish refuse Mira.")
    assert request["narrative_tags"] == ["tendu"]
    assert request["max_context_tokens"] == 20000


def test_npc_is_the_first_of_the_sheet_when_the_parent_speaker_is_not_in_it() -> None:
    """Locuteur du parent hors fiche : premier PNJ de la fiche."""
    document = _scene_document(0, replies=1)
    document["nodes"][0]["speaker"] = "Inconnu"
    assert exp.build_scene_request(document, "START", 0, "node-0-0")["npc_speaker_id"] == "Mira"


def test_arms_differ_only_by_intent_notes() -> None:
    """Les deux bras envoient la même requête, au seul ``intent_notes`` près."""
    target = exp.select_targets(_library(1), seed=3, count=1)[0]
    without, with_intent = exp.arm_request(target, False, None), exp.arm_request(target, True, None)
    assert without.pop("intent_notes") is False
    assert with_intent.pop("intent_notes") is True
    assert without == with_intent


def test_dry_run_lists_targets_and_estimates_without_any_generation(capsys: pytest.CaptureFixture[str]) -> None:
    """À blanc : 20 cibles, estimation en $, aucun generate-node ni jugement."""
    api, judge = FakeApi(_library()), FakeJudge()
    code = exp.main(["--dry-run"], api=api, judge=judge, price=_price)
    out = capsys.readouterr().out
    assert code == 0
    assert out.startswith("20 cibles :")
    assert len(api.estimates) == 20
    assert api.generated == [] and judge.prompts == []
    assert all("dialogue_id" not in request for request in api.estimates)
    assert re.search(r"total ≈ \d+\.\d\d \$", out)
    assert "aucun appel LLM" in out


def test_dry_run_is_the_default_mode() -> None:
    """Sans --run, rien n'est généré."""
    api = FakeApi(_library())
    assert exp.main([], api=api, judge=FakeJudge(), price=_price) == 0
    assert api.generated == []


def test_unreachable_api_exits_1(capsys: pytest.CaptureFixture[str]) -> None:
    """API injoignable : message et sortie 1."""
    code = exp.main(["--dry-run"], api=FakeApi({}, reachable=False), judge=FakeJudge(), price=_price)
    assert code == 1
    assert "API injoignable" in capsys.readouterr().err


def test_run_requires_max_usd() -> None:
    """``--run`` sans plafond est refusé par argparse."""
    with pytest.raises(SystemExit):
        exp.parse_args(["--run"])


def test_run_refuses_when_the_dry_estimate_exceeds_the_cap(capsys: pytest.CaptureFixture[str]) -> None:
    """Estimation à blanc au-dessus du plafond : rien n'est lancé, sortie 2."""
    api, judge = FakeApi(_library(), estimate_eur=0.5), FakeJudge()
    code = exp.main(["--run", "--max-usd", "5"], api=api, judge=judge, price=_price)
    assert code == 2
    assert api.generated == [] and judge.prompts == []
    assert "rien n'est lancé" in capsys.readouterr().err


def test_run_judges_blind_in_both_orders_and_writes_the_report(tmp_path: Path) -> None:
    """20 paires, deux passes par cible (une fois chaque bras en X), intention jamais montrée au juge."""
    api, judge = FakeApi(_library()), FakeJudge()
    report_path = tmp_path / "rapport.md"
    code = exp.main(["--run", "--max-usd", "5", "--report", str(report_path)], api=api, judge=judge, price=_price)
    assert code == 0
    assert len(api.generated) == 40
    assert len(judge.prompts) == 40
    for first, second in zip(judge.prompts[::2], judge.prompts[1::2]):
        first_x = first.split("=== SORTIE X ===")[1].split("=== SORTIE Y ===")[0]
        second_x = second.split("=== SORTIE X ===")[1].split("=== SORTIE Y ===")[0]
        assert ("AVEC" in first_x) != ("AVEC" in second_x)
    x_with = sum("AVEC" in p.split("=== SORTIE X ===")[1].split("=== SORTIE Y ===")[0] for p in judge.prompts[::2])
    assert 0 < x_with < 20
    assert all(INTENTION not in prompt and "intention" not in prompt.split("=== SORTIE X ===")[1] for prompt in judge.prompts)
    assert all(prompt.count("PROMPT COMPLET START") == 1 for prompt in judge.prompts)
    report = report_path.read_text(encoding="utf-8")
    assert "Moyenne sans intention | 6.00 / 10" in report
    assert "Moyenne avec intention | 7.00 / 10" in report
    assert "Écart (avec − sans) | +1.00" in report
    assert "Écart-type de la différence | 0.00" in report
    assert "activer `intent_notes_default`" in report and "ne pas activer" not in report
    assert report.count("### ") == 5
    assert INTENTION in report
    assert "même modèle" in report and "approximée" in report
    assert "Coût réel : 2.0000 $" in report


def test_cap_is_checked_before_each_call_and_yields_a_partial_report(tmp_path: Path) -> None:
    """Le plafond tombe en cours : l'appel suivant n'est pas fait, le rapport est partiel."""
    library = _library()
    api, judge = FakeApi(library, estimate_eur=0.0092), FakeJudge(cost=0.3)
    targets = exp.select_targets(library)
    exp.estimate_targets(api, targets, None)
    outcome = asyncio.run(
        exp.run_experiment(api, judge, targets, max_usd=1.0, estimate_judge_usd=lambda _p: 0.3)
    )
    assert outcome.stopped_reason and "Plafond atteint" in outcome.stopped_reason
    assert outcome.spent_usd <= 1.0
    assert len(outcome.results) == 1
    assert len(api.generated) == 4 and len(judge.prompts) == 2
    report = exp.render_report(outcome, exp.DEFAULT_SEED, 1.0, exp.JUDGE_MODEL)
    assert "Rapport partiel" in report and "Cibles jugées : 1 sur 20" in report


def test_scores_are_averaged_over_both_passes() -> None:
    """Un juge sensible à l'ordre (X favorisé) : la moyenne des deux passes l'annule."""

    async def x_biased(prompt: str) -> Tuple[JudgeVerdict, float]:
        x_is_with = "AVEC" in prompt.split("=== SORTIE X ===")[1].split("=== SORTIE Y ===")[0]
        base_with, base_without = 7.0, 6.0
        return JudgeVerdict(
            score_x=(base_with if x_is_with else base_without) + 2,
            score_y=base_without if x_is_with else base_with,
            reason="Biais d'ordre.",
        ), 0.0

    import random

    without, with_intent = {"line": "Réplique SANS."}, {"line": "Réplique AVEC."}
    score_without, score_with, reasons = asyncio.run(
        exp.judge_pair(x_biased, exp.Budget(5), lambda _p: 0.0, "PROMPT", without, with_intent, random.Random(0))
    )
    assert (score_without, score_with) == (7.0, 8.0)
    assert len(reasons) == 2


@pytest.mark.parametrize(
    ("mean_with", "mean_without", "expected"),
    [(6.7, 7.0, True), (6.69, 7.0, False), (7.4, 7.0, True), (7.0, 7.0, True)],
)
def test_decision_rule(mean_with: float, mean_without: float, expected: bool) -> None:
    """Activer ssi moyenne avec ≥ moyenne sans − 0,3 (borne incluse)."""
    assert exp.decide(mean_with, mean_without) is expected


def test_candidate_view_never_shows_intention_or_ids() -> None:
    """Le juge ne voit ni l'intention ni les identifiants."""
    view = exp.candidate_view(
        {"id": "gen-1", "speaker": "A", "line": "L", "intention": INTENTION, "choices": [{"choiceId": "c", "text": "T", "targetNode": "x"}]}
    )
    assert json.dumps(view, ensure_ascii=False).count(INTENTION) == 0
    assert view == {"speaker": "A", "title": None, "line": "L", "choices": [{"text": "T"}]}


def _graph(*nodes: Dict[str, Any]) -> Dict[str, Any]:
    """Document minimal à partir de nœuds ``{id, choices}`` (réplique non vide)."""
    return {"nodes": [{"speaker": "Grish", "line": f"Réplique {n['id']}.", **n} for n in nodes]}


def test_back_links_self_loops_start_and_hubs_are_not_targets() -> None:
    """Seule une réponse qui est l'unique lien vers sa réplique est une cible."""
    document = _graph(
        {"id": "START", "choices": [{"text": "a", "targetNode": "A"}, {"text": "b", "targetNode": "B"}]},
        {"id": "A", "choices": [
            {"text": "boucle", "targetNode": "A"},
            {"text": "retour", "targetNode": "START"},
            {"text": "carrefour", "targetNode": "H"},
        ]},
        {"id": "B", "choices": [{"text": "carrefour", "targetNode": "H"}, {"text": "renvoi", "targetNode": "A"}]},
        {"id": "H", "choices": []},
    )
    assert exp.eligible_targets(document) == [("START", 1, "B")]
    targets = exp.select_targets({"d": document}, count=5)
    assert [(t.parent_id, t.choice_index) for t in targets] == [("START", 1)]


def test_sent_nodes_are_those_still_reachable_once_the_reply_is_empty() -> None:
    """La réplique régénérée et sa branche exclusive sortent ; un nœud encore atteint reste."""
    document = _graph(
        {"id": "START", "choices": [{"text": "a", "targetNode": "A"}, {"text": "s", "targetNode": "S"}]},
        {"id": "A", "choices": [{"text": "x", "targetNode": "X"}, {"text": "s", "targetNode": "S"}]},
        {"id": "X", "choices": [{"text": "y", "targetNode": "Y"}]},
        {"id": "Y", "choices": []},
        {"id": "S", "choices": []},
        {"id": "ORPHELIN", "choices": []},
    )
    request = exp.build_scene_request(document, "START", 0, "A")
    assert sorted(node["id"] for node in request["dialogue_nodes"]) == ["S", "START"]


def test_mid_run_error_stops_and_still_writes_the_partial_report(tmp_path: Path) -> None:
    """Une erreur HTTP en cours de route garde les paires payées et écrit le rapport partiel."""
    api, judge = FakeApi(_library(), fail_generation_at=5), FakeJudge()
    report_path = tmp_path / "rapport.md"
    code = exp.main(["--run", "--max-usd", "5", "--report", str(report_path)], api=api, judge=judge, price=_price)
    assert code == 0
    report = report_path.read_text(encoding="utf-8")
    assert "Rapport partiel" in report and "Arrêt sur erreur" in report and "HTTP 502" in report
    assert "Cibles jugées : 2 sur 20" in report


def test_judge_failure_also_yields_a_partial_report() -> None:
    """Le juge qui lève : arrêt, résultats précédents gardés."""
    calls = {"n": 0}

    async def flaky(prompt: str) -> Tuple[JudgeVerdict, float]:
        calls["n"] += 1
        if calls["n"] == 3:
            raise RuntimeError("juge tombé")
        return JudgeVerdict(score_x=5, score_y=5, reason="ok"), 0.0

    library = _library()
    api = FakeApi(library)
    targets = exp.select_targets(library)
    outcome = asyncio.run(exp.run_experiment(api, flaky, targets, 5.0, lambda _p: 0.0))
    assert len(outcome.results) == 1
    assert outcome.stopped_reason and "juge tombé" in outcome.stopped_reason


def test_dry_run_http_error_exits_1_without_traceback(capsys: pytest.CaptureFixture[str]) -> None:
    """Erreur HTTP de ``estimate-cost`` à blanc : message et sortie 1."""
    code = exp.main(["--dry-run"], api=FakeApi(_library(), fail_estimate=True), judge=FakeJudge(), price=_price)
    assert code == 1
    assert "HTTP 500" in capsys.readouterr().err


def test_out_of_model_documents_and_e2e_fixtures_are_excluded_by_default() -> None:
    """Les identifiants hors modèle et les fixtures e2e ne sont jamais tirés."""
    library = {doc_id: _scene_document(i) for i, doc_id in enumerate([*exp.DEFAULT_EXCLUDED_IDS, "e2e-x", "vraie"])}
    assert list(exp.load_documents(FakeApi(library))) == ["vraie"]
    assert list(exp.load_documents(FakeApi(library), exclude=["vraie"])) == []


def test_instruction_mirrors_the_slot_default() -> None:
    """Brief + consigne de suite du front ; sans brief, la consigne seule."""
    document = _scene_document(0, replies=1)
    assert exp.build_scene_request(document, "START", 0, "node-0-0")["user_instructions"] == (
        "Brief de la scène : Grish refuse Mira.\n\nEcris la réponse du PNJ à ce que dit le PJ"
    )
    document["scene"]["brief"] = "  "
    assert exp.build_scene_request(document, "START", 0, "node-0-0")["user_instructions"] == (
        "Ecris la réponse du PNJ à ce que dit le PJ"
    )


def test_report_states_how_many_targets_had_a_scene_sheet() -> None:
    """La limite d'approximation donne le compte réel de fiches."""
    library = {"sans": _scene_document(0, with_sheet=False), "avec": _scene_document(1)}
    targets = exp.select_targets(library, count=8)
    outcome = asyncio.run(exp.run_experiment(FakeApi(library), FakeJudge(), targets, 5.0, lambda _p: 0.0))
    report = exp.render_report(outcome, exp.DEFAULT_SEED, 5.0, exp.JUDGE_MODEL)
    assert "4 cible(s) sur 8 avaient une fiche de scène" in report
    assert "repli PNJ = locuteur du parent, sans PJ" in report
