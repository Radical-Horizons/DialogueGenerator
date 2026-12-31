"""Tests pour le service de tracking d'utilisation LLM."""
import pytest
from datetime import datetime, UTC
from unittest.mock import Mock
from services.llm_call_provenance import BilledCall, capture_llm_cost
from services.llm_cost_estimation import USD_TO_EUR_RATE
from services.llm_usage_service import LLMUsageService
from services.llm_pricing_service import LLMPricingService
from models.llm_usage import LLMUsageRecord


@pytest.fixture
def mock_repository():
    """Crée un repository mock (``update_many_written`` rend ce qu'on lui confie)."""
    repository = Mock()
    repository.update_many_written.side_effect = lambda records, fields: list(records)
    return repository


@pytest.fixture
def mock_pricing_service():
    """Crée un service de pricing mock."""
    service = Mock(spec=LLMPricingService)
    service.calculate_cost.return_value = 0.005
    return service


@pytest.fixture
def usage_service(mock_repository, mock_pricing_service):
    """Crée un service de tracking avec mocks."""
    return LLMUsageService(
        repository=mock_repository,
        pricing_service=mock_pricing_service
    )


def test_track_usage(usage_service, mock_repository, mock_pricing_service):
    """Teste l'enregistrement d'un appel LLM."""
    usage_service.track_usage(
        request_id="req_123",
        model_name="gpt-5.6-terra",
        prompt_tokens=1000,
        completion_tokens=500,
        total_tokens=1500,
        duration_ms=2500,
        success=True,
        endpoint="generate/variants",
        k_variants=3
    )
    
    # Vérifier que le pricing service a été appelé
    mock_pricing_service.calculate_cost.assert_called_once_with(
        model_name="gpt-5.6-terra",
        prompt_tokens=1000,
        completion_tokens=500,
        cached_tokens=0,
        cache_write_tokens=0,
        service_tier=None,
    )
    
    # Vérifier que le repository a été appelé
    assert mock_repository.save.called
    saved_record = mock_repository.save.call_args[0][0]
    assert isinstance(saved_record, LLMUsageRecord)
    assert saved_record.request_id == "req_123"
    assert saved_record.model_name == "gpt-5.6-terra"
    assert saved_record.total_tokens == 1500


def test_track_usage_with_prompt_and_response(usage_service, mock_repository):
    """Story 1.15: track_usage accepte prompt et response optionnels et les enregistre."""
    usage_service.track_usage(
        request_id="req_prompt",
        model_name="gpt-5.6-terra",
        prompt_tokens=100,
        completion_tokens=50,
        total_tokens=150,
        duration_ms=100,
        success=True,
        endpoint="generate/variants",
        k_variants=1,
        prompt="Full prompt text",
        response="LLM raw response",
    )
    saved_record = mock_repository.save.call_args[0][0]
    assert saved_record.prompt == "Full prompt text"
    assert saved_record.response == "LLM raw response"


def test_track_usage_with_fallback_from_reason(usage_service, mock_repository):
    """Story 1.16: track_usage accepte fallback_from et fallback_reason et les enregistre."""
    usage_service.track_usage(
        request_id="req_fallback",
        model_name="labs-mistral-small-creative",
        prompt_tokens=100,
        completion_tokens=50,
        total_tokens=150,
        duration_ms=100,
        success=True,
        endpoint="generate/unity-dialogue",
        k_variants=1,
        fallback_from="gpt-5.6-terra",
        fallback_reason="Timeout",
    )
    saved_record = mock_repository.save.call_args[0][0]
    assert saved_record.fallback_from == "gpt-5.6-terra"
    assert saved_record.fallback_reason == "Timeout"


def test_track_usage_without_prompt_response_backward_compat(usage_service, mock_repository):
    """Story 1.15: track_usage sans prompt/response laisse None (rétrocompat)."""
    usage_service.track_usage(
        request_id="req_no_prompt",
        model_name="gpt-5.6-terra",
        prompt_tokens=100,
        completion_tokens=50,
        total_tokens=150,
        duration_ms=100,
        success=True,
        endpoint="generate/variants",
        k_variants=1,
    )
    saved_record = mock_repository.save.call_args[0][0]
    assert getattr(saved_record, "prompt", None) is None
    assert getattr(saved_record, "response", None) is None


def test_track_usage_with_error(usage_service, mock_repository):
    """Teste l'enregistrement d'un appel en erreur."""
    usage_service.track_usage(
        request_id="req_456",
        model_name="gpt-5.6-terra",
        prompt_tokens=0,
        completion_tokens=0,
        total_tokens=0,
        duration_ms=1000,
        success=False,
        endpoint="generate/variants",
        k_variants=1,
        error_message="API Error"
    )
    
    saved_record = mock_repository.save.call_args[0][0]
    assert saved_record.success is False
    assert saved_record.error_message == "API Error"
    # Story 1.15 AC#5 : une erreur API ne rend aucun token, donc 0 €
    assert saved_record.estimated_cost == 0.0


# ── Tests Story 1.12 ─────────────────────────────────────────────────────────

def test_track_usage_with_dialogue_context(usage_service, mock_repository):
    """Teste que track_usage accepte dialogue_id et node_id optionnels."""
    usage_service.track_usage(
        request_id="req_diag_1",
        model_name="gpt-5.6-terra",
        prompt_tokens=800,
        completion_tokens=200,
        total_tokens=1000,
        duration_ms=1200,
        success=True,
        endpoint="generate-node",
        dialogue_id="dialogue_abc",
        node_id="node_xyz",
    )
    
    saved_record = mock_repository.save.call_args[0][0]
    assert saved_record.dialogue_id == "dialogue_abc"
    assert saved_record.node_id == "node_xyz"


def test_track_usage_backwards_compatible_no_dialogue_context(usage_service, mock_repository):
    """Teste que track_usage reste compatible sans dialogue_id/node_id."""
    usage_service.track_usage(
        request_id="req_legacy",
        model_name="gpt-5.6-terra",
        prompt_tokens=500,
        completion_tokens=100,
        total_tokens=600,
        duration_ms=800,
        success=True,
        endpoint="generate/variants",
    )
    
    saved_record = mock_repository.save.call_args[0][0]
    assert saved_record.dialogue_id is None
    assert saved_record.node_id is None


def test_annotate_call_updates_record(usage_service, mock_repository):
    """annotate_call met à jour le record désigné par son call_id."""
    existing_record = LLMUsageRecord(
        request_id="req_to_annotate",
        call_id="call_to_annotate",
        timestamp=datetime.now(UTC),
        model_name="gpt-5.6-terra",
        prompt_tokens=500,
        completion_tokens=100,
        total_tokens=600,
        estimated_cost=0.003,
        duration_ms=900,
        success=True,
        endpoint="generate-node",
    )
    mock_repository.get_by_call_ids.return_value = {"call_to_annotate": existing_record}
    
    usage_service.annotate_call("call_to_annotate", "dialogue_123", "node_456")
    
    mock_repository.get_by_call_ids.assert_called_once_with(["call_to_annotate"])
    updated = mock_repository.update_many_written.call_args[0][0][0]
    assert updated.dialogue_id == "dialogue_123"
    assert updated.node_id == "node_456"


def test_annotate_call_sets_template_fields(usage_service, mock_repository):
    """Annote le template appliqué (UUID ou slug pré-built) sur le record."""
    existing_record = LLMUsageRecord(
        request_id="req_to_annotate",
        call_id="call_to_annotate",
        timestamp=datetime.now(UTC),
        model_name="gpt-5.6-terra",
        prompt_tokens=500,
        completion_tokens=100,
        total_tokens=600,
        estimated_cost=0.003,
        duration_ms=900,
        success=True,
        endpoint="generate-node",
    )
    mock_repository.get_by_call_ids.return_value = {"call_to_annotate": existing_record}

    usage_service.annotate_call(
        "call_to_annotate",
        "dialogue_123",
        "node_456",
        template_id="confrontation",
        template_name="Confrontation",
    )

    updated = mock_repository.update_many_written.call_args[0][0][0]
    assert updated.template_id == "confrontation"
    assert updated.template_name == "Confrontation"


def test_annotate_call_not_found_logs_warning(usage_service, mock_repository):
    """annotate_call gère silencieusement l'absence du record."""
    mock_repository.get_by_call_ids.return_value = {}
    
    # Ne doit pas lever d'exception
    usage_service.annotate_call("call_unknown", "dialogue_123", "node_456")
    
    assert [list(call.args[0]) for call in mock_repository.update_many_written.call_args_list] == [[]]


def test_get_dialogue_costs_aggregation(usage_service, mock_repository):
    """Teste l'agrégation des coûts par dialogue."""
    base_time = datetime.now(UTC)
    records = [
        LLMUsageRecord(
            request_id=f"req_{i}",
            timestamp=base_time,
            model_name="gpt-5.6-terra",
            prompt_tokens=400,
            completion_tokens=100,
            total_tokens=500,
            estimated_cost=0.01,  # USD
            duration_ms=500,
            success=True,
            endpoint="generate-node",
            dialogue_id="dialogue_test",
            node_id=f"node_{i}",
        )
        for i in range(3)
    ]
    mock_repository.get_cost_lines.return_value = records
    
    result = usage_service.get_dialogue_costs("dialogue_test")
    
    assert result["dialogue_id"] == "dialogue_test"
    assert result["node_count"] == 3
    assert abs(result["total_cost_eur"] - 0.03 * USD_TO_EUR_RATE) < 1e-6
    assert abs(result["avg_cost_per_node_eur"] - 0.01 * USD_TO_EUR_RATE) < 1e-6
    assert len(result["breakdown"]) == 3


def test_get_dialogue_costs_marks_calls_that_did_not_write_the_node(usage_service, mock_repository):
    """Une réécriture de sélection rattachée au nœud n'est pas sa génération (« Pourquoi ? », 20.21)."""
    from models.llm_usage import REWRITE_SPAN_ENDPOINT

    base_time = datetime.now(UTC)

    def record(request_id: str, endpoint: str) -> LLMUsageRecord:
        return LLMUsageRecord(
            request_id=request_id,
            timestamp=base_time,
            model_name="gpt-6.2-sol",
            prompt_tokens=400,
            completion_tokens=100,
            total_tokens=500,
            estimated_cost=0.01,
            duration_ms=500,
            success=True,
            endpoint=endpoint,
            dialogue_id="dialogue_test",
            node_id="node_1",
        )

    mock_repository.get_cost_lines.return_value = [
        record("req_gen", "generate-node"),
        record("req_rewrite", REWRITE_SPAN_ENDPOINT),
    ]

    breakdown = usage_service.get_dialogue_costs("dialogue_test")["breakdown"]

    assert [entry["node_generation"] for entry in breakdown] == [True, False]


def test_get_dialogue_costs_empty(usage_service, mock_repository):
    """Teste l'agrégation quand aucun record n'existe."""
    mock_repository.get_cost_lines.return_value = []
    
    result = usage_service.get_dialogue_costs("dialogue_empty")
    
    assert result["dialogue_id"] == "dialogue_empty"
    assert result["total_cost_eur"] == 0.0
    assert result["node_count"] == 0
    assert result["avg_cost_per_node_eur"] == 0.0
    assert result["breakdown"] == []


def test_get_dialogue_costs_reflects_deleted_field(usage_service, mock_repository):
    """Teste que get_dialogue_costs retourne le champ deleted depuis le record."""
    base_time = datetime.now(UTC)
    records = [
        LLMUsageRecord(
            request_id="req_del_0",
            timestamp=base_time,
            model_name="gpt-5.6-terra",
            prompt_tokens=400,
            completion_tokens=100,
            total_tokens=500,
            estimated_cost=0.01,
            duration_ms=500,
            success=True,
            endpoint="generate-node",
            dialogue_id="diag_del",
            node_id="node_alive",
            deleted=False,
        ),
        LLMUsageRecord(
            request_id="req_del_1",
            timestamp=base_time,
            model_name="gpt-5.6-terra",
            prompt_tokens=400,
            completion_tokens=100,
            total_tokens=500,
            estimated_cost=0.01,
            duration_ms=500,
            success=True,
            endpoint="generate-node",
            dialogue_id="diag_del",
            node_id="node_dead",
            deleted=True,
        ),
    ]
    mock_repository.get_cost_lines.return_value = records

    result = usage_service.get_dialogue_costs("diag_del")

    assert result["breakdown"][0]["deleted"] is False
    assert result["breakdown"][1]["deleted"] is True


def test_mark_node_deleted_found(usage_service, mock_repository):
    """Teste que mark_node_deleted met à jour le record quand le nœud existe."""
    marked = [object()]
    mock_repository.mark_node_deleted.return_value = marked

    found = usage_service.mark_node_deleted("node_xyz", "D")

    mock_repository.mark_node_deleted.assert_called_once_with("node_xyz", "D")
    assert found == marked


def test_mark_node_deleted_not_found(usage_service, mock_repository):
    """Teste que mark_node_deleted ne rend rien et ne lève pas d'exception."""
    mock_repository.mark_node_deleted.return_value = []

    found = usage_service.mark_node_deleted("node_unknown", "D")

    assert found == []
    mock_repository.update.assert_not_called()


def test_get_all_dialogues_costs_sorted(usage_service, mock_repository):
    """Teste que get_all_dialogues_costs retourne les dialogues triés par coût décroissant."""
    base_time = datetime.now(UTC)
    lines = [
        LLMUsageRecord(
            request_id=f"req_{dialogue_id}",
            timestamp=base_time,
            model_name="gpt-5.6-terra",
            prompt_tokens=100,
            completion_tokens=20,
            total_tokens=120,
            estimated_cost=cost_usd,
            duration_ms=300,
            success=True,
            endpoint="generate-node",
            dialogue_id=dialogue_id,
            node_id="node_1",
        )
        for dialogue_id, cost_usd in (("diag_cheap", 0.001), ("diag_expensive", 0.1), (None, 5.0))
    ]
    mock_repository.get_cost_lines.return_value = lines

    results = usage_service.get_all_dialogues_costs()

    # Doit être trié par coût décroissant
    assert len(results) == 2
    assert results[0]["dialogue_id"] == "diag_expensive"
    assert results[1]["dialogue_id"] == "diag_cheap"
    assert results[0]["total_cost_eur"] > results[1]["total_cost_eur"]
    # Vérifier la conversion USD→EUR
    assert abs(results[0]["total_cost_eur"] - 0.1 * USD_TO_EUR_RATE) < 1e-6



def _track(
    service: LLMUsageService,
    *,
    prompt: str = "a",
    success: bool = True,
    prompt_tokens: int = 10,
    completion_tokens: int = 5,
) -> str:
    """Trace un appel minimal et retourne son call_id."""
    call_id = service.track_usage(
        request_id="req_multi",
        model_name="gpt-6.2-sol",
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=prompt_tokens + completion_tokens,
        duration_ms=1,
        success=success,
        endpoint="graph/generate-node",
        prompt=prompt,
        response='{"line": "réponse"}',
    )
    assert call_id is not None
    return call_id


def test_track_usage_assigns_unique_call_id_and_reports_success(usage_service, mock_repository):
    """Chaque appel reçoit un call_id unique ; seul un succès est signalé à la capture."""
    from services.llm_call_provenance import capture_llm_calls

    with capture_llm_calls() as calls:
        ok_id = _track(usage_service, prompt="a")
        failed_id = _track(usage_service, prompt="b", success=False)

    saved = [c.args[0] for c in mock_repository.save.call_args_list]
    assert [r.call_id for r in saved] == [ok_id, failed_id]
    assert ok_id != failed_id
    assert calls == [ok_id]


def test_track_usage_reports_cost_and_tokens_of_every_call(usage_service):
    """Coût et tokens réels de chaque appel, échec compris : c'est ce que le tiroir Lot additionne."""
    with capture_llm_cost() as billed:
        _track(usage_service, prompt_tokens=12_000, completion_tokens=430)
        _track(usage_service, prompt_tokens=11_000, completion_tokens=64, success=False)

    assert billed == [BilledCall(0.005, 12_000, 430), BilledCall(0.005, 11_000, 64)]


def test_annotate_call_on_file_repository_keeps_other_call(tmp_path):
    """Avec le vrai dépôt fichier : annoter un appel ne touche pas l'autre appel de la requête."""
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    service = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path)),
        pricing_service=LLMPricingService(),
    )
    first = _track(service, prompt="prompt 1")
    second = _track(service, prompt="prompt 2")

    service.annotate_call(first, "Dialogue_A", "NODE_1")
    service.annotate_call(second, "Dialogue_A", "NODE_2")

    logs = service.get_generation_logs("Dialogue_A")
    assert logs["total_count"] == 2
    by_node = {e["node_id"]: e for e in logs["entries"]}
    assert by_node["NODE_1"]["prompt"] == "prompt 1"
    assert by_node["NODE_2"]["prompt"] == "prompt 2"


def test_compute_and_persist_context_relevance_targets_call(tmp_path):
    """La pertinence est calculée et persistée sur l'appel désigné, pas sur son voisin."""
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    service = LLMUsageService(
        repository=FileLLMUsageRepository(storage_dir=str(tmp_path)),
        pricing_service=LLMPricingService(),
    )
    first = _track(service, prompt="### Personnages\nTokenA.\n\n--- Input ---\n[]")
    second = _track(service, prompt="### Personnages\nTokenB.\n\n--- Input ---\n[]")

    service.compute_and_persist_context_relevance(second)

    assert service.get_record_by_call_id(second).context_relevance is not None
    assert service.get_record_by_call_id(first).context_relevance is None


@pytest.mark.parametrize(
    ("write", "field"),
    [
        (lambda service: service.get_context_relevance_for_node("D", "N"), "context_relevance"),
        (lambda service: service.get_context_section_usage_for_node("D", "N"), "context_section_usage"),
        (lambda service: service.compute_and_persist_context_relevance("c1"), "context_relevance"),
        (lambda service: service.annotate_call("c1", "D", "N", template_id="t"), "template_id"),
        (lambda service: service.record_option_kept("c1", "D", "N", 1, 2), "option_rank"),
    ],
    ids=["pertinence", "sections", "mesures du lot", "annotation", "option gardée"],
)
def test_node_deleted_while_another_write_is_prepared_stays_deleted(tmp_path, monkeypatch, write, field):
    """Réplique rejetée entre la lecture du relevé et son écriture : le marquage reste."""
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    repository = FileLLMUsageRepository(storage_dir=str(tmp_path))
    service = LLMUsageService(repository=repository, pricing_service=LLMPricingService())
    record = _node_record(call_id="c1", request_id="r", dialogue_id="D", node_id="N", seconds=1)
    record.prompt = "### Personnages\nTokenA.\n\n--- Input ---\n[]"
    record.response = "TokenA"
    repository.save(record)

    def rejected_after(read):
        def reading(*args):
            found = read(*args)
            assert service.mark_node_deleted("N", "D")
            return found

        return reading

    for name in ("get_by_dialogue_and_node", "get_by_call_ids"):
        monkeypatch.setattr(repository, name, rejected_after(getattr(repository, name)))
    write(service)

    (stored,) = repository.get_all()
    assert stored.deleted is True
    assert getattr(stored, field) is not None


def _node_record(
    *,
    call_id: str | None,
    request_id: str,
    dialogue_id: str | None,
    node_id: str | None,
    seconds: int,
    deleted: bool = False,
) -> LLMUsageRecord:
    """Record annoté sur (dialogue, nœud) à un instant donné."""
    return LLMUsageRecord(
        request_id=request_id,
        call_id=call_id,
        timestamp=datetime(2026, 11, 19, 10, 0, seconds, tzinfo=UTC),
        model_name="gpt-6.2-sol",
        prompt_tokens=1,
        completion_tokens=1,
        total_tokens=2,
        estimated_cost=0.0,
        duration_ms=1,
        success=True,
        endpoint="graph/generate-node",
        dialogue_id=dialogue_id,
        node_id=node_id,
        deleted=deleted,
    )


def test_find_node_generation_record_single_scan_both_id_forms(usage_service, mock_repository):
    """Un seul parcours ; D et D.json cherchés ; le plus récent non supprimé gagne."""
    mock_repository.get_all.return_value = [
        _node_record(call_id="c1", request_id="r1", dialogue_id="D", node_id="N", seconds=1),
        _node_record(call_id="c2", request_id="r2", dialogue_id="D.json", node_id="N", seconds=2),
        _node_record(call_id="c3", request_id="r3", dialogue_id="D", node_id="N", seconds=3, deleted=True),
        _node_record(call_id="c4", request_id="r4", dialogue_id="E", node_id="N", seconds=4),
    ]

    lookup = usage_service.find_node_generation_record(("D", "D.json"), "N")

    assert lookup.record is not None and lookup.record.call_id == "c2"
    assert lookup.legacy_ambiguous is False
    mock_repository.get_all.assert_called_once_with()
    assert usage_service.find_node_generation_record(("D",), "ABSENT").record is None


def test_find_node_generation_record_ignores_unkept_variants(usage_service, mock_repository):
    """Une conversation repart du texte de la réplique, pas d'une option plus récente non gardée."""
    records = [
        _node_record(call_id=call_id, request_id=call_id, dialogue_id="D", node_id="N", seconds=seconds)
        for seconds, call_id in enumerate(("origine", "variante"))
    ]
    records[1].action = "variant"
    mock_repository.get_all.return_value = records
    assert usage_service.find_node_generation_record(("D",), "N").record.call_id == "origine"
    records[1].option_rank = 2
    assert usage_service.find_node_generation_record(("D",), "N").record.call_id == "variante"


def test_find_node_generation_record_flags_legacy_multi_call_request(usage_service, mock_repository):
    """Record sans call_id dont la requête a d'autres appels : lien signalé comme peu fiable."""
    mock_repository.get_all.return_value = [
        _node_record(call_id=None, request_id="legacy", dialogue_id="D", node_id="N", seconds=1),
        _node_record(call_id=None, request_id="legacy", dialogue_id="D", node_id="M", seconds=1),
        _node_record(call_id=None, request_id="alone", dialogue_id="D", node_id="P", seconds=1),
    ]
    assert usage_service.find_node_generation_record(("D",), "N").legacy_ambiguous is True
    assert usage_service.find_node_generation_record(("D",), "P").legacy_ambiguous is False


def test_annotate_calls_batches_reads_and_writes(usage_service, mock_repository):
    """Annotation en lot : une lecture groupée, une écriture groupée, appels introuvables ignorés."""
    first = _node_record(call_id="c1", request_id="r", dialogue_id=None, node_id=None, seconds=1)
    second = _node_record(call_id="c2", request_id="r", dialogue_id=None, node_id=None, seconds=2)
    mock_repository.get_by_call_ids.return_value = {"c1": first, "c2": second}

    annotated = usage_service.annotate_calls([("c1", "N1"), ("c2", "N2"), ("c3", "N3")], "D")

    assert annotated == ["c1", "c2"]
    mock_repository.get_by_call_ids.assert_called_once_with(["c1", "c2", "c3"])
    written = mock_repository.update_many_written.call_args[0][0]
    assert [(r.call_id, r.dialogue_id, r.node_id) for r in written] == [("c1", "D", "N1"), ("c2", "D", "N2")]


def test_annotate_calls_reports_only_records_actually_written(usage_service, mock_repository):
    """Un record que le dépôt n'a pas réécrit (cible ambiguë) n'est pas annoncé comme annoté.

    Les ``call_id`` rendus alimentent le calcul de pertinence et la provenance des nœuds :
    annoncer un appel non écrit attacherait un nœud à une génération qui ne le porte pas.
    """
    first = _node_record(call_id="c1", request_id="r", dialogue_id=None, node_id=None, seconds=1)
    second = _node_record(call_id="c2", request_id="r", dialogue_id=None, node_id=None, seconds=2)
    mock_repository.get_by_call_ids.return_value = {"c1": first, "c2": second}
    mock_repository.update_many_written.side_effect = (
        lambda records, fields: [r for r in records if r.call_id == "c2"]
    )

    assert usage_service.annotate_calls([("c1", "N1"), ("c2", "N2")], "D") == ["c2"]


def _cost_record(request_id: str, **overrides) -> LLMUsageRecord:
    fields = {
        "timestamp": datetime.now(UTC),
        "model_name": "gpt-6-luna",
        "prompt_tokens": 400,
        "completion_tokens": 100,
        "total_tokens": 500,
        "estimated_cost": 0.01,
        "duration_ms": 500,
        "success": True,
        "endpoint": "generate-node",
        "dialogue_id": "dialogue_test",
        "node_id": "node_1",
    }
    return LLMUsageRecord(request_id=request_id, **{**fields, **overrides})


def test_node_count_ignores_variants_rewrites_and_reviews(usage_service, mock_repository):
    """« Nœuds générés » compte des répliques, pas des appels."""
    from models.llm_usage import REWRITE_SPAN_ENDPOINT, SCENE_REVIEW_ENDPOINT

    mock_repository.get_cost_lines.return_value = [
        _cost_record("generation"),
        _cost_record("variante", action="variant"),
        _cost_record("ancienne_variante", action="variant", node_id="node_jamais_cree"),
        _cost_record("autre", node_id="node_2"),
        _cost_record("reecriture", endpoint=REWRITE_SPAN_ENDPOINT),
        _cost_record("relecture", endpoint=SCENE_REVIEW_ENDPOINT, node_id=None),
        _cost_record("echec", node_id=None, success=False),
        _cost_record("ancien", node_id=None),
    ]

    costs = usage_service.get_dialogue_costs("dialogue_test")
    # node_1, node_2 et l'ancien appel réussi, jamais rattaché à sa réplique.
    assert costs["node_count"] == 3
    assert costs["total_cost_eur"] == pytest.approx(8 * 0.01 * USD_TO_EUR_RATE)
    assert costs["avg_cost_per_node_eur"] == pytest.approx(8 * 0.01 * USD_TO_EUR_RATE / 3)
    assert len(costs["breakdown"]) == 8
    assert usage_service.get_all_dialogues_costs()[0]["node_count"] == 3
