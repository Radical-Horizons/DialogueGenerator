"""Lot par emplacement d'une scène (story 20.12 lot A) : aperçu, budget, job reprenable.

Aucun appel LLM : l'orchestrateur est simulé (un nœud par appel) et le client LLM est un
mock dont on lit le coût réel. Un redémarrage est simulé par un second gestionnaire qui
relit le même fichier, comme le container au démarrage du process.
"""
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Any, AsyncIterator, Callable, Dict, List, Optional
from unittest.mock import MagicMock

import httpx
import pytest

from api.dependencies import (
    get_config_service,
    get_context_builder,
    get_cost_governance_service,
    get_document_persistence_service,
    get_graph_node_orchestrator,
    get_graph_prompt_context_factory,
    get_llm_pricing_service,
    get_llm_usage_service,
    get_scene_lot_job_manager,
    get_token_estimation_service,
)
from api.main import app
from api.routers.auth import get_current_user
from api.services.scene_lot_job_manager import SceneLotJobManager
from constants import ModelNames
from services.generation_intention import intent_notes_enabled
from services.graph_node_orchestrator import GenerationResult
from services.llm_call_provenance import BilledCall, report_llm_cost
from services.llm_usage_action import action_for_new_call
from services.scene_slots import enumerate_scene_slots
from services.token_estimation_service import INTENT_NOTE_COMPLETION_TOKENS, expected_completion_tokens

BASE = "/api/v1/unity-dialogues/graph/scene-lots"
PROMPT_TOKENS = 12_500
WRITTEN_TOKENS = 800
# Le modèle par défaut raisonne : son raisonnement est facturé avec la réponse.
COMPLETION_TOKENS = expected_completion_tokens(WRITTEN_TOKENS, ModelNames.STANDARD)
DIALOGUE_ID = "scene-forge"
CALL = BilledCall(cost_usd=0.0125, prompt_tokens=12_000, completion_tokens=430)
"""Ce que chaque appel du modèle simulé facture."""

# START : réponse libre, réponse testée (RÉUSSITE écrite), réponse reliée à A ; A : une réponse.
NODES: List[Dict[str, Any]] = [
    {
        "id": "START",
        "speaker": "PNJ",
        "line": "Alors ?",
        "choices": [
            {"text": "Bonjour"},
            {"text": "Convaincre", "test": "Raison:10", "testSuccessNode": "A"},
            {"text": "Suivre", "targetNode": "A"},
        ],
    },
    {"id": "A", "speaker": "PNJ", "line": "Bien.", "choices": [{"text": "Et ensuite ?"}]},
]
ALL_KEYS = ["START|0|-", "START|1|0", "START|1|1", "START|1|3", "A|0|-"]


def _user(user_id: str = "writer-1", role: str = "writer") -> Dict[str, object]:
    return {"id": user_id, "username": user_id, "role": role, "is_active": True}


def _provide(value: Any) -> Callable[[], Any]:
    """Override sans paramètre : FastAPI lirait un défaut comme un paramètre de requête."""
    return lambda: value


def _body(**extra: Any) -> Dict[str, Any]:
    body: Dict[str, Any] = {
        "dialogue_nodes": NODES,
        "parent_defaults": {"context_selections": {}, "user_instructions": ""},
    }
    body.update(extra)
    return body


def _launch_body(keys: Optional[List[str]] = None, **extra: Any) -> Dict[str, Any]:
    return _body(**{"dialogue_id": DIALOGUE_ID, "slot_keys": ALL_KEYS if keys is None else keys, **extra})


class FakeOrchestrator:
    """Un nœud par appel ; peut échouer sur une clé ou attendre un signal."""

    def __init__(self) -> None:
        self.calls: List[Dict[str, Any]] = []
        self.intent_notes: List[bool] = []
        self.usage_actions: List[Optional[str]] = []
        self.fail_on: set[str] = set()
        self.gate: Optional[asyncio.Event] = None
        self.started = asyncio.Event()

    async def generate(self, **kwargs: Any) -> GenerationResult:
        """Rend un nœud fils du parent, relié par la réponse visée."""
        self.calls.append(kwargs)
        self.intent_notes.append(intent_notes_enabled())
        self.usage_actions.append(action_for_new_call("unknown"))
        self.started.set()
        if self.gate is not None:
            await self.gate.wait()
        report_llm_cost(CALL)
        parent = kwargs["parent_node_id"]
        index = kwargs["target_choice_index"]
        outcome = kwargs["target_outcome"] or "-"
        if f"{parent}|{index}|{outcome}" in self.fail_on:
            raise ValueError("Le modèle a renvoyé un JSON invalide")
        node_id = f"gen-{parent}-{index}-{outcome}-{len(self.calls)}"
        return GenerationResult(
            nodes=[{"id": node_id, "speaker": "PNJ", "line": "Suite."}],
            suggested_connections=[
                {"from": parent, "to": node_id, "via_choice_index": index, "connection_type": "choice"}
            ],
            parent_node_id=parent,
        )


@pytest.fixture
async def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[Dict[str, Any]]:
    """API des lots : estimation à tokens fixes, budget pilotable, orchestrateur simulé."""
    config = MagicMock()
    config.get_available_llm_models.return_value = []
    context_builder = MagicMock()
    context_builder.get_characters_names.return_value = []
    context_builder.build_context_json.return_value = ""
    factory = MagicMock()
    factory.default_system_prompt.return_value = "système"
    factory.build.return_value.render.return_value = "prompt"
    tokens = MagicMock()
    tokens.estimate_tokens.return_value = (PROMPT_TOKENS, WRITTEN_TOKENS)
    pricing = MagicMock()
    pricing.calculate_cost.side_effect = lambda model, prompt, completion: (prompt + completion) / 1_000_000
    cost = MagicMock()
    cost.check_budget.return_value = {"allowed": True, "percentage": 0.0, "warning": None}
    orchestrator = FakeOrchestrator()
    jobs = SceneLotJobManager(storage_path=tmp_path / "scene_lot_jobs.json")
    llm_client = MagicMock()
    monkeypatch.setattr(
        "api.routers.graph_generation.create_llm_client_for_router",
        lambda *args, **kwargs: llm_client,
    )
    annotated: List[Dict[str, Any]] = []
    monkeypatch.setattr(
        "api.routers.graph_generation.annotate_generated_nodes",
        lambda usage, persistence, user, provenance, nodes, dialogue_id, **kw: annotated.append(
            {"dialogue_id": dialogue_id, "nodes": [n["id"] for n in nodes]}
        ),
    )
    user: Dict[str, Any] = {"value": _user()}
    overrides = {
        get_config_service: config,
        get_llm_usage_service: MagicMock(),
        get_context_builder: context_builder,
        get_graph_prompt_context_factory: factory,
        get_token_estimation_service: tokens,
        get_llm_pricing_service: pricing,
        get_cost_governance_service: cost,
        get_graph_node_orchestrator: orchestrator,
        get_scene_lot_job_manager: jobs,
        get_document_persistence_service: MagicMock(),
    }
    for dependency, value in overrides.items():
        app.dependency_overrides[dependency] = _provide(value)
    app.dependency_overrides[get_current_user] = lambda: user["value"]
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as http:
        try:
            yield {
                "http": http,
                "jobs": jobs,
                "orchestrator": orchestrator,
                "cost": cost,
                "tokens": tokens,
                "user": user,
                "annotated": annotated,
                "storage": tmp_path / "scene_lot_jobs.json",
            }
        finally:
            app.dependency_overrides.clear()


async def _finish(jobs: SceneLotJobManager, job_id: str) -> None:
    """Attend la fin de la tâche du lot."""
    task = jobs._tasks.get(job_id)
    assert task is not None
    await asyncio.wait_for(task, timeout=10)


async def _launch(api: Dict[str, Any], **extra: Any) -> Dict[str, Any]:
    response = await api["http"].post(BASE, json=_launch_body(**extra))
    assert response.status_code == 202, response.text
    return response.json()


# --- aperçu -----------------------------------------------------------------------------


async def test_apercu_scene_comptes_et_cout_sans_appel_llm(api: Dict[str, Any]) -> None:
    """Scène par défaut : 5 emplacements, coût = Σ estimations, une estimation par parent."""
    response = await api["http"].post(f"{BASE}/preview", json=_body())
    assert response.status_code == 200, response.text
    data = response.json()

    assert data["counts"] == {
        "scope": "scene",
        "slot_count": 5,
        "raw_count": 5,
        "removed_empty": 0,
        "removed_unreached": 0,
        "removed_both": 0,
        "removed_depth": 0,
        "removed_busy": 0,
    }
    assert [s["key"] for s in data["slots"]] == ALL_KEYS
    assert [s["outcome"] for s in data["slots"]][1:4] == ["critical-failure", "failure", "critical-success"]
    assert data["prompt_tokens"] == 5 * PROMPT_TOKENS
    assert data["completion_tokens"] == 5 * COMPLETION_TOKENS
    assert data["estimated_cost_usd"] == pytest.approx(5 * (PROMPT_TOKENS + COMPLETION_TOKENS) / 1_000_000)
    assert data["estimated_cost_eur"] > 0
    assert [(p["parent_node_id"], p["slot_count"]) for p in data["parents"]] == [("START", 4), ("A", 1)]
    assert api["tokens"].estimate_tokens.call_count == 2
    assert api["orchestrator"].calls == []
    assert {s["scope"] for s in data["scopes"]} == {"level", "scene"}


async def test_apercu_compte_les_notes_d_intention(api: Dict[str, Any]) -> None:
    """Chaque suite du lot écrit sa note : l'aperçu la compte."""
    response = await api["http"].post(f"{BASE}/preview", json=_body(intent_notes=True))

    assert response.status_code == 200, response.text
    assert response.json()["completion_tokens"] == 5 * (COMPLETION_TOKENS + INTENT_NOTE_COMPLETION_TOKENS)


async def test_apercu_portee_reponse_testee(api: Dict[str, Any]) -> None:
    """Réponse à 4 issues dont 1 écrite : 3 emplacements ; réponse reliée : 0."""
    tested = await api["http"].post(
        f"{BASE}/preview", json=_body(scope="choice", parent_node_id="START", choice_index=1)
    )
    assert tested.status_code == 200, tested.text
    assert [s["key"] for s in tested.json()["slots"]] == ["START|1|0", "START|1|1", "START|1|3"]
    assert {s["scope"] for s in tested.json()["scopes"]} == {"choice", "node", "level", "scene"}

    closed = await api["http"].post(
        f"{BASE}/preview", json=_body(scope="choice", parent_node_id="START", choice_index=2)
    )
    assert closed.json()["slots"] == [] and closed.json()["counts"]["raw_count"] == 0
    assert closed.json()["estimated_cost_usd"] == 0


async def test_apercu_profondeur_zero(api: Dict[str, Any]) -> None:
    """``max_depth=0`` : seuls les emplacements de START."""
    response = await api["http"].post(f"{BASE}/preview", json=_body(filters={"max_depth": 0}))
    data = response.json()
    assert {s["parent_node_id"] for s in data["slots"]} == {"START"}
    assert data["counts"]["removed_depth"] == 1


async def test_apercu_exclusions_et_retraits(api: Dict[str, Any]) -> None:
    """Réponse vide et réplique jamais atteinte : retraits seuls, ensemble, et filtres décochés."""
    nodes = [
        *NODES,
        {"id": "orphan", "choices": [{"text": ""}, {"text": "Rien"}]},
        {"id": "B", "choices": [{"text": " "}]},
    ]
    nodes[1] = {**NODES[1], "choices": [{"text": "Et ensuite ?"}, {"text": "Vers B", "targetNode": "B"}]}
    checked = (await api["http"].post(f"{BASE}/preview", json=_body(dialogue_nodes=nodes))).json()
    assert checked["counts"]["raw_count"] == 8
    assert checked["counts"]["removed_empty"] == 2
    assert checked["counts"]["removed_unreached"] == 2
    assert checked["counts"]["removed_both"] == 3
    assert checked["counts"]["slot_count"] == 5

    unchecked = (
        await api["http"].post(
            f"{BASE}/preview",
            json=_body(dialogue_nodes=nodes, filters={"skip_empty_responses": False, "skip_unreached": False}),
        )
    ).json()
    assert unchecked["counts"]["slot_count"] == 8


async def test_apercu_et_lancement_refuses_a_l_invite(api: Dict[str, Any]) -> None:
    """Invité : 403, rien n'est estimé ni lancé."""
    created = await _launch(api, keys=["A|0|-"])
    await _finish(api["jobs"], created["job_id"])
    estimates = api["tokens"].estimate_tokens.call_count

    api["user"]["value"] = _user("guest", "guest")
    http = api["http"]
    job_url = f"{BASE}/{created['job_id']}"
    assert (await http.post(f"{BASE}/preview", json=_body())).status_code == 403
    assert (await http.post(BASE, json=_launch_body())).status_code == 403
    assert (await http.get(BASE, params={"dialogue_id": DIALOGUE_ID})).status_code == 403
    assert (await http.get(job_url)).status_code == 403
    assert (await http.post(f"{job_url}/cancel")).status_code == 403
    assert (await http.post(f"{job_url}/abandon")).status_code == 403
    assert api["tokens"].estimate_tokens.call_count == estimates
    assert api["jobs"].get_job(created["job_id"])["status"] == "completed"


# --- lancement ----------------------------------------------------------------------------


async def test_lancement_hors_budget_refuse_avant_tout_appel(api: Dict[str, Any]) -> None:
    """Estimation > budget : 429 QUOTA_EXCEEDED avec slot_count, aucun appel, aucun job."""
    api["cost"].check_budget.side_effect = lambda **kwargs: {
        "allowed": False,
        "percentage": 100.0,
        "warning": "Monthly quota reached",
    }
    response = await api["http"].post(BASE, json=_launch_body())

    assert response.status_code == 429, response.text
    error = response.json()["error"]
    assert error["code"] == "QUOTA_EXCEEDED"
    assert error["details"]["slot_count"] == 5
    checked = api["cost"].check_budget.call_args.kwargs["estimated_cost"]
    assert checked == pytest.approx(5 * (PROMPT_TOKENS + COMPLETION_TOKENS) / 1_000_000)
    assert api["orchestrator"].calls == []
    assert api["jobs"].find_for_dialogue(DIALOGUE_ID) is None


async def test_lancement_emplacement_ferme_refuse(api: Dict[str, Any]) -> None:
    """Une issue déjà écrite (RÉUSSITE) dans la liste : 422, rien lancé."""
    response = await api["http"].post(BASE, json=_launch_body(["START|0|-", "START|1|2"]))
    assert response.status_code == 422, response.text
    assert response.json()["error"]["details"]["closed_keys"] == ["START|1|2"]
    assert api["jobs"].find_for_dialogue(DIALOGUE_ID) is None
    assert api["orchestrator"].calls == []


async def test_lancement_parent_sans_requete_refuse(api: Dict[str, Any]) -> None:
    """Sans requête pour un parent ni défauts : 422."""
    body = _launch_body()
    body.pop("parent_defaults")
    response = await api["http"].post(BASE, json=body)
    assert response.status_code == 422, response.text


async def test_lot_un_appel_par_emplacement_et_resultats(api: Dict[str, Any]) -> None:
    """5 emplacements : 5 appels ciblés, un résultat par clé ; un échec n'arrête pas le lot."""
    api["orchestrator"].fail_on = {"START|1|failure"}
    created = await _launch(api)
    await _finish(api["jobs"], created["job_id"])

    calls = [(c["parent_node_id"], c["target_choice_index"], c["target_outcome"]) for c in api["orchestrator"].calls]
    assert calls == [
        ("START", 0, None),
        ("START", 1, "critical-failure"),
        ("START", 1, "failure"),
        ("START", 1, "critical-success"),
        ("A", 0, None),
    ]
    assert all(c["generate_all_choices"] is False for c in api["orchestrator"].calls)
    assert set(api["orchestrator"].usage_actions) == {"lot"}

    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    assert job["status"] == "completed"
    assert job["stopped_at"]
    assert (job["current"], job["total"]) == (5, 5)
    results = job["results"]
    assert set(results) == set(ALL_KEYS)
    assert results["START|1|1"]["status"] == "error"
    assert "JSON invalide" in results["START|1|1"]["error"]
    ok = results["START|0|-"]
    assert ok["status"] == "ok"
    assert ok["cost_usd"] == pytest.approx(0.0125)
    assert ok["response"]["suggested_connections"][0]["via_choice_index"] == 0
    assert ok["response"]["node"]["id"].startswith("gen-START-0")
    assert {a["dialogue_id"] for a in api["annotated"]} == {DIALOGUE_ID}
    assert len(api["annotated"]) == 4


async def test_lot_porte_estimation_et_depense_en_euros(api: Dict[str, Any]) -> None:
    """Création : totaux estimés gardés ; dépense = Σ ``cost_usd`` × taux ; la reprise les garde."""
    from services.llm_cost_estimation import USD_TO_EUR_RATE

    api["orchestrator"].fail_on = {"A|0|-"}
    created = await _launch(api)
    assert created["prompt_tokens"] == 5 * PROMPT_TOKENS
    assert created["completion_tokens"] == 5 * COMPLETION_TOKENS
    estimated_eur = 5 * (PROMPT_TOKENS + COMPLETION_TOKENS) / 1_000_000 * USD_TO_EUR_RATE
    assert created["estimated_cost_eur"] == pytest.approx(estimated_eur)
    await _finish(api["jobs"], created["job_id"])

    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    # Un échec facturé compte aussi : 5 appels à 0,0125 $.
    assert job["spent_cost_eur"] == pytest.approx(5 * 0.0125 * USD_TO_EUR_RATE)
    # Tokens réels de ces appels, pas une part de l'estimation du lancement.
    assert job["spent_tokens"] == 5 * (12_000 + 430)
    assert {result["spent_tokens"] for result in job["results"].values()} == {12_430}
    assert job["estimated_cost_eur"] == pytest.approx(estimated_eur)

    api["orchestrator"].fail_on = set()
    resumed = await _launch(api, resume_job_id=created["job_id"])
    await _finish(api["jobs"], created["job_id"])
    after = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    assert resumed["estimated_cost_eur"] == pytest.approx(estimated_eur)
    assert after["prompt_tokens"] == 5 * PROMPT_TOKENS
    # L'échec relancé a été facturé, son résultat effacé n'y change rien : 6 appels.
    assert set(after["results"]) == set(ALL_KEYS)
    assert after["spent_cost_eur"] == pytest.approx(6 * 0.0125 * USD_TO_EUR_RATE)
    assert after["spent_tokens"] == 6 * (12_000 + 430)


async def test_resultat_lisible_des_son_arrivee(api: Dict[str, Any]) -> None:
    """Pendant le lot, ``GET`` rend les résultats déjà écrits et la progression."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    orchestrator.gate.set()
    original = orchestrator.generate

    async def generate_then_hold(**kwargs: Any) -> GenerationResult:
        if len(orchestrator.calls) == 1:
            orchestrator.gate.clear()
        return await original(**kwargs)

    orchestrator.generate = generate_then_hold  # type: ignore[method-assign]
    created = await _launch(api)
    for _ in range(200):
        job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
        if job["results"]:
            break
        await asyncio.sleep(0.01)
    assert job["status"] == "running"
    assert list(job["results"]) == ["START|0|-"]
    assert (job["current"], job["total"]) == (1, 5)

    listed = (await api["http"].get(BASE, params={"dialogue_id": DIALOGUE_ID})).json()
    assert listed["job"]["job_id"] == created["job_id"]

    orchestrator.gate.set()
    await _finish(api["jobs"], created["job_id"])


async def test_un_seul_lot_ouvert_par_dialogue(api: Dict[str, Any]) -> None:
    """Second lancement : 409 avec l'id du lot en cours."""
    api["orchestrator"].gate = asyncio.Event()
    created = await _launch(api)
    second = await api["http"].post(BASE, json=_launch_body(["A|0|-"]))
    assert second.status_code == 409, second.text
    assert second.json()["error"]["details"]["job_id"] == created["job_id"]

    api["orchestrator"].gate.set()
    await _finish(api["jobs"], created["job_id"])
    third = await api["http"].post(BASE, json=_launch_body(["A|0|-"]))
    assert third.status_code == 202, third.text
    await _finish(api["jobs"], third.json()["job_id"])


async def test_redemarrage_puis_reprise_sans_refaire_ni_refacturer(api: Dict[str, Any]) -> None:
    """Job ``running`` au redémarrage : ``interrupted`` ; reprise = 3 appels, 2 ``ok`` gardés."""
    before = api["jobs"]
    slots = [s.as_dict() for s in enumerate_scene_slots(NODES)]
    job_id = before.create_job(
        dialogue_id=DIALOGUE_ID, owner_username="writer-1", slots=slots, model_id="m"
    )
    before.set_progress(job_id, 2, "START|1|1")
    kept = {}
    arrivals = ["2026-12-16T11:24:00+00:00", "2026-12-16T11:20:00+00:00"]
    for key, finished_at in zip(ALL_KEYS[:2], arrivals):
        kept[key] = {
            "key": key,
            "status": "ok",
            "response": {"node": {"id": f"old-{key}"}},
            "cost_usd": 0.02,
            "finished_at": finished_at,
        }
        before.record_item(job_id, key, kept[key])

    after = SceneLotJobManager(storage_path=api["storage"])
    app.dependency_overrides[get_scene_lot_job_manager] = _provide(after)
    restarted = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert restarted["status"] == "interrupted"
    assert restarted["stopped_at"] == "2026-12-16T11:24:00+00:00"
    assert set(restarted["results"]) == set(ALL_KEYS[:2])

    created = await _launch(api, resume_job_id=job_id)
    assert created["job_id"] == job_id
    assert created["stopped_at"] is None
    await _finish(after, job_id)

    calls = [(c["parent_node_id"], c["target_choice_index"], c["target_outcome"]) for c in api["orchestrator"].calls]
    assert calls == [("START", 1, "failure"), ("START", 1, "critical-success"), ("A", 0, None)]
    checked = api["cost"].check_budget.call_args.kwargs["estimated_cost"]
    assert checked == pytest.approx(3 * (PROMPT_TOKENS + COMPLETION_TOKENS) / 1_000_000)
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert job["status"] == "completed"
    assert (job["current"], job["total"]) == (5, 5)
    for key in ALL_KEYS[:2]:
        assert job["results"][key]["response"] == kept[key]["response"]
    assert all(job["results"][key]["status"] == "ok" for key in ALL_KEYS)


async def test_reprise_marque_un_emplacement_ecrit_depuis(api: Dict[str, Any]) -> None:
    """À la reprise, un emplacement fermé depuis le lancement passe ``skipped`` sans appel."""
    api["orchestrator"].fail_on = {"A|0|-"}
    created = await _launch(api, keys=["START|0|-", "A|0|-"])
    await _finish(api["jobs"], created["job_id"])
    api["orchestrator"].calls.clear()
    api["orchestrator"].fail_on = set()

    nodes = [NODES[0], {**NODES[1], "choices": [{"text": "Et ensuite ?", "targetNode": "START"}]}]
    response = await api["http"].post(
        BASE, json=_launch_body(dialogue_nodes=nodes, resume_job_id=created["job_id"])
    )
    assert response.status_code == 202, response.text
    await _finish(api["jobs"], created["job_id"])
    assert api["orchestrator"].calls == []
    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    assert job["results"]["A|0|-"]["status"] == "skipped"
    assert job["results"]["START|0|-"]["status"] == "ok"


async def test_interrompre_puis_abandonner(api: Dict[str, Any]) -> None:
    """Interrompre = reprenable ; Abandonner = terminal (409), et le dialogue est libéré."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    created = await _launch(api)
    await asyncio.wait_for(orchestrator.started.wait(), timeout=5)
    assert created["stopped_at"] is None
    cancelled = (await api["http"].post(f"{BASE}/{created['job_id']}/cancel")).json()
    assert cancelled["status"] == "cancelled"
    assert cancelled["stopped_at"]
    orchestrator.gate.set()
    await _finish(api["jobs"], created["job_id"])
    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    assert job["status"] == "cancelled"
    # L'heure reste celle de la demande, pas celle de la fin de l'appel en cours.
    assert job["stopped_at"] == cancelled["stopped_at"]
    assert list(job["results"]) == ["START|0|-"]
    assert len(orchestrator.calls) == 1

    abandoned = (await api["http"].post(f"{BASE}/{created['job_id']}/abandon")).json()
    assert abandoned["status"] == "abandoned"
    resumed = await api["http"].post(BASE, json=_launch_body(resume_job_id=created["job_id"]))
    assert resumed.status_code == 409, resumed.text
    assert resumed.json()["error"]["code"] == "SCENE_LOT_ABANDONED"
    listed = (await api["http"].get(BASE, params={"dialogue_id": DIALOGUE_ID})).json()
    assert listed["job"] is None

    fresh = await api["http"].post(BASE, json=_launch_body(["A|0|-"]))
    assert fresh.status_code == 202, fresh.text
    await _finish(api["jobs"], fresh.json()["job_id"])


async def test_reprise_inconnue_404(api: Dict[str, Any]) -> None:
    """Reprise d'un lot inconnu : 404."""
    response = await api["http"].post(BASE, json=_launch_body(resume_job_id="nope"))
    assert response.status_code == 404, response.text


async def test_acces_reserve_au_proprietaire(api: Dict[str, Any]) -> None:
    """Un autre auteur : 404 ; l'admin lit le lot."""
    created = await _launch(api, keys=["A|0|-"])
    await _finish(api["jobs"], created["job_id"])

    api["user"]["value"] = _user("writer-2")
    assert (await api["http"].get(f"{BASE}/{created['job_id']}")).status_code == 404
    assert (await api["http"].post(f"{BASE}/{created['job_id']}/abandon")).status_code == 404
    listed = (await api["http"].get(BASE, params={"dialogue_id": DIALOGUE_ID})).json()
    assert listed["job"] is None

    api["user"]["value"] = _user("boss", "admin")
    assert (await api["http"].get(f"{BASE}/{created['job_id']}")).status_code == 200


async def test_abandon_pendant_un_appel_reste_abandonne(api: Dict[str, Any]) -> None:
    """Abandonner pendant l'appel en cours : la fin de l'appel ne ressuscite pas le lot."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    created = await _launch(api)
    await asyncio.wait_for(orchestrator.started.wait(), timeout=5)

    abandoned = await api["http"].post(f"{BASE}/{created['job_id']}/abandon")
    assert abandoned.json()["status"] == "abandoned"
    orchestrator.gate.set()
    await _finish(api["jobs"], created["job_id"])

    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    assert job["status"] == "abandoned"
    assert list(job["results"]) == ["START|0|-"]
    assert len(orchestrator.calls) == 1
    fresh = await api["http"].post(BASE, json=_launch_body(["A|0|-"]))
    assert fresh.status_code == 202, fresh.text
    await _finish(api["jobs"], fresh.json()["job_id"])


async def test_reprise_refusee_tant_que_l_appel_interrompu_tourne(api: Dict[str, Any]) -> None:
    """Interrompu mais appel en cours : reprendre = 409, aucune seconde tâche ni appel."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    created = await _launch(api)
    job_id = created["job_id"]
    await asyncio.wait_for(orchestrator.started.wait(), timeout=5)
    await api["http"].post(f"{BASE}/{job_id}/cancel")

    resumed = await api["http"].post(BASE, json=_launch_body(resume_job_id=job_id))
    assert resumed.status_code == 409, resumed.text
    assert resumed.json()["error"]["code"] == "JOB_ALREADY_RUNNING"

    orchestrator.gate.set()
    await _finish(api["jobs"], job_id)
    assert len(orchestrator.calls) == 1
    assert api["jobs"].get_job(job_id)["status"] == "cancelled"


async def test_deux_reprises_simultanees_une_seule_part(api: Dict[str, Any]) -> None:
    """Deux reprises en même temps : une seule tâche, l'autre 409 (revérifié après l'estimation)."""
    orchestrator = api["orchestrator"]
    orchestrator.fail_on = {"A|0|-"}
    created = await _launch(api, keys=["START|0|-", "A|0|-"])
    job_id = created["job_id"]
    await _finish(api["jobs"], job_id)
    orchestrator.calls.clear()
    orchestrator.fail_on = set()
    orchestrator.gate = asyncio.Event()

    first, second = await asyncio.gather(
        api["http"].post(BASE, json=_launch_body(resume_job_id=job_id)),
        api["http"].post(BASE, json=_launch_body(resume_job_id=job_id)),
    )
    assert sorted([first.status_code, second.status_code]) == [202, 409]
    orchestrator.gate.set()
    await _finish(api["jobs"], job_id)
    assert [(c["parent_node_id"], c["target_choice_index"]) for c in orchestrator.calls] == [("A", 0)]


async def test_emplacement_porte_la_cle_stable_de_sa_reponse(api: Dict[str, Any]) -> None:
    """``choice_key`` = ``choiceId`` de la réponse, sinon ``__idx_<i>`` (``choiceKeyOf`` du front), gardé dans le job."""
    nodes = [dict(NODES[0], choices=[dict(NODES[0]["choices"][0], choiceId="c-bonjour"), *NODES[0]["choices"][1:]]), NODES[1]]
    created = await _launch(api, keys=["START|0|-", "A|0|-"], dialogue_nodes=nodes)
    await _finish(api["jobs"], created["job_id"])
    job = (await api["http"].get(f"{BASE}/{created['job_id']}")).json()
    keys = {slot["key"]: slot["choice_key"] for slot in job["slots"]}
    assert keys == {"START|0|-": "c-bonjour", "A|0|-": "__idx_0"}


async def test_resultats_notes_traites_ne_reviennent_plus(api: Dict[str, Any]) -> None:
    """``applied`` : noté par le propriétaire, persisté, relu ; refusé à l'invité, 404 à un autre auteur."""
    created = await _launch(api, keys=["START|0|-", "A|0|-"])
    job_id = created["job_id"]
    await _finish(api["jobs"], job_id)

    acked = await api["http"].post(f"{BASE}/{job_id}/applied", json={"keys": ["START|0|-", "inconnue"]})
    assert acked.status_code == 200, acked.text
    results = acked.json()["results"]
    assert results["START|0|-"]["applied"] is True
    assert results["A|0|-"]["applied"] is False
    assert '"applied": true' in api["storage"].read_text(encoding="utf-8")

    api["user"]["value"] = _user("writer-2")
    assert (await api["http"].post(f"{BASE}/{job_id}/applied", json={"keys": ["A|0|-"]})).status_code == 404
    api["user"]["value"] = _user("guest-1", "guest")
    assert (await api["http"].post(f"{BASE}/{job_id}/applied", json={"keys": ["A|0|-"]})).status_code == 403
    api["user"]["value"] = _user()
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert job["results"]["A|0|-"]["applied"] is False


async def test_busy_tant_que_l_appel_interrompu_tourne(api: Dict[str, Any]) -> None:
    """Interrompu pendant un appel : ``busy`` vrai jusqu'à son arrivée, puis faux."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    created = await _launch(api)
    job_id = created["job_id"]
    await asyncio.wait_for(orchestrator.started.wait(), timeout=5)
    cancelled = (await api["http"].post(f"{BASE}/{job_id}/cancel")).json()
    assert (cancelled["status"], cancelled["busy"]) == ("cancelled", True)
    assert (await api["http"].get(f"{BASE}/{job_id}")).json()["busy"] is True

    orchestrator.gate.set()
    await _finish(api["jobs"], job_id)
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert job["busy"] is False
    assert job["results"]["START|0|-"]["status"] == "ok"


# --- story 20.29 : aucun texte payé perdu -------------------------------------------------

THREE_ANSWERS: List[Dict[str, Any]] = [
    {
        "id": "START",
        "speaker": "PNJ",
        "line": "Alors ?",
        "choices": [
            {"choiceId": "c-a", "text": "Réponse A"},
            {"choiceId": "c-b", "text": "Réponse B"},
            {"choiceId": "c-c", "text": "Réponse C"},
        ],
    }
]
THREE_KEYS = ["START|0|-", "START|1|-", "START|2|-"]


def _without(*removed: str) -> List[Dict[str, Any]]:
    """La scène à trois réponses, sans celles dont la clé est donnée."""
    start = THREE_ANSWERS[0]
    kept = [c for c in start["choices"] if c["choiceId"] not in removed]
    return [{**start, "choices": kept}]


async def _interrupted_after_first(api: Dict[str, Any]) -> str:
    """Lot de trois interrompu alors que seule la suite de la réponse A est écrite."""
    orchestrator = api["orchestrator"]
    orchestrator.gate = asyncio.Event()
    created = await _launch(api, dialogue_nodes=THREE_ANSWERS, keys=THREE_KEYS)
    await orchestrator.started.wait()
    await api["http"].post(f"{BASE}/{created['job_id']}/cancel")
    orchestrator.gate.set()
    await _finish(api["jobs"], created["job_id"])
    orchestrator.gate = None
    orchestrator.calls.clear()
    return str(created["job_id"])


async def test_reprise_suit_la_reponse_deplacee(api: Dict[str, Any]) -> None:
    """Première réponse supprimée avant la reprise : B et C sont écrites, chacune la sienne."""
    job_id = await _interrupted_after_first(api)
    nodes = _without("c-a")
    await _launch(api, dialogue_nodes=nodes, keys=[], resume_job_id=job_id)
    await _finish(api["jobs"], job_id)

    texts = [
        nodes[0]["choices"][call["target_choice_index"]]["text"]
        for call in api["orchestrator"].calls
    ]
    assert texts == ["Réponse B", "Réponse C"]
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert {key: item["status"] for key, item in job["results"].items()} == {
        "START|0|-": "ok",
        "START|1|-": "ok",
        "START|2|-": "ok",
    }
    choice_of = {slot["key"]: slot["choice_key"] for slot in job["slots"]}
    written = {
        choice_of[key]: item["response"]["suggested_connections"][0]["via_choice_index"]
        for key, item in job["results"].items()
        if key != "START|0|-"
    }
    assert written == {"c-b": 0, "c-c": 1}


async def test_reprise_ignore_la_reponse_supprimee(api: Dict[str, Any]) -> None:
    """Réponse B supprimée avant la reprise : ignorée, un seul appel, pour C."""
    job_id = await _interrupted_after_first(api)
    nodes = _without("c-b")
    await _launch(api, dialogue_nodes=nodes, keys=[], resume_job_id=job_id)
    await _finish(api["jobs"], job_id)

    calls = [call["target_choice_index"] for call in api["orchestrator"].calls]
    assert calls == [1]
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert job["results"]["START|1|-"]["status"] == "skipped"
    assert job["results"]["START|1|-"]["error"] == "Réponse supprimée depuis le lancement."
    assert job["results"]["START|2|-"]["status"] == "ok"
    assert (job["current"], job["total"]) == (3, 3)


async def test_apercu_exclut_les_suites_deja_en_generation(api: Dict[str, Any]) -> None:
    """Suite occupée : hors des emplacements, du coût et de chaque portée, et comptée à part."""
    busy = [{"parent_node_id": "START", "choice_key": "c-a", "outcome_rank": None}]
    body = _body(dialogue_nodes=THREE_ANSWERS, scope="scene", busy_slots=busy)
    preview = (await api["http"].post(f"{BASE}/preview", json=body)).json()
    assert [slot["choice_key"] for slot in preview["slots"]] == ["c-b", "c-c"]
    assert (preview["counts"]["slot_count"], preview["counts"]["removed_busy"]) == (2, 1)
    assert preview["prompt_tokens"] == 2 * PROMPT_TOKENS


async def test_lancement_refuse_de_payer_une_suite_deja_en_generation(api: Dict[str, Any]) -> None:
    """Clé occupée envoyée quand même : elle ne part pas ; seule, elle refuse le lot."""
    busy = [{"parent_node_id": "START", "choice_key": "c-a", "outcome_rank": None}]
    created = await _launch(api, dialogue_nodes=THREE_ANSWERS, keys=THREE_KEYS, busy_slots=busy)
    await _finish(api["jobs"], created["job_id"])
    assert created["total"] == 2
    assert [c["target_choice_index"] for c in api["orchestrator"].calls] == [1, 2]

    refused = await api["http"].post(
        BASE,
        json=_body(
            dialogue_id="autre", slot_keys=["START|0|-"], dialogue_nodes=THREE_ANSWERS, busy_slots=busy
        ),
    )
    assert refused.status_code == 422


async def test_reprise_ignore_une_suite_en_generation_hors_du_lot(api: Dict[str, Any]) -> None:
    """Suite générée hors du lot pendant la reprise : ignorée, sans appel."""
    job_id = await _interrupted_after_first(api)
    busy = [{"parent_node_id": "START", "choice_key": "c-b", "outcome_rank": None}]
    await _launch(api, dialogue_nodes=THREE_ANSWERS, keys=[], resume_job_id=job_id, busy_slots=busy)
    await _finish(api["jobs"], job_id)
    assert [c["target_choice_index"] for c in api["orchestrator"].calls] == [2]
    job = (await api["http"].get(f"{BASE}/{job_id}")).json()
    assert job["results"]["START|1|-"]["status"] == "skipped"


@pytest.mark.asyncio
@pytest.mark.parametrize("enabled", [True, False])
async def test_lot_suit_la_case_notes_d_intention(api: Dict[str, Any], enabled: bool) -> None:
    """La case des Réglages vaut pour chaque appel du lot, comme pour une génération seule."""
    launched = await _launch(api, intent_notes=enabled, slot_keys=ALL_KEYS[:2])
    await _finish(api["jobs"], launched["job_id"])
    assert api["orchestrator"].intent_notes == [enabled, enabled]
