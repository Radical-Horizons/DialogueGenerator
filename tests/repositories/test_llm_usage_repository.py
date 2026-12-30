"""Tests pour le repository d'utilisation LLM."""
import json
from collections.abc import Callable

import pytest
from pathlib import Path
from datetime import date, datetime, timedelta, UTC
from models.llm_usage import LLMUsageRecord
from services.repositories.llm_usage_repository import FileLLMUsageRepository


@pytest.fixture
def repository(tmp_path):
    """Crée un repository temporaire."""
    return FileLLMUsageRepository(storage_dir=str(tmp_path))


@pytest.fixture
def sample_record():
    """Crée un enregistrement d'exemple."""
    return LLMUsageRecord(
        request_id="req_123",
        timestamp=datetime.now(UTC),
        model_name="gpt-5.6-terra",
        prompt_tokens=1000,
        completion_tokens=500,
        total_tokens=1500,
        estimated_cost=0.005,
        duration_ms=2500,
        success=True,
        endpoint="generate/variants",
        k_variants=3
    )


def test_save_and_load(repository, sample_record):
    """Teste la sauvegarde et le chargement d'un enregistrement."""
    repository.save(sample_record)
    
    records = repository.get_all()
    assert len(records) == 1
    assert records[0].request_id == sample_record.request_id
    assert records[0].model_name == sample_record.model_name


def test_get_by_date_range(repository, sample_record):
    """Teste la récupération par plage de dates."""
    # Créer des enregistrements pour différentes dates
    today = date.today()
    yesterday = today - timedelta(days=1)
    
    record_today = sample_record.model_copy()
    record_today.timestamp = datetime.combine(today, datetime.min.time())
    
    record_yesterday = sample_record.model_copy()
    record_yesterday.request_id = "req_456"
    record_yesterday.timestamp = datetime.combine(yesterday, datetime.min.time())
    
    repository.save(record_today)
    repository.save(record_yesterday)
    
    # Récupérer seulement aujourd'hui
    records = repository.get_by_date_range(today, today)
    assert len(records) == 1
    assert records[0].request_id == "req_123"
    
    # Récupérer les deux jours
    records = repository.get_by_date_range(yesterday, today)
    assert len(records) == 2


def test_filter_by_model(repository, sample_record):
    """Teste le filtrage par modèle."""
    record_gpt4 = sample_record.model_copy()
    record_gpt4.model_name = "gpt-4o"
    record_gpt35 = sample_record.model_copy()
    record_gpt35.request_id = "req_456"
    record_gpt35.model_name = "gpt-3.5-turbo"
    
    repository.save(record_gpt4)
    repository.save(record_gpt35)
    
    records = repository.get_all(model_name="gpt-4o")
    assert len(records) == 1
    assert records[0].model_name == "gpt-4o"


def test_get_by_dialogue_and_node(repository, sample_record):
    """Teste get_by_dialogue_and_node (Story 1.14) : retourne le record pour dialogue_id + node_id."""
    r1 = sample_record.model_copy()
    r1.request_id = "req_1"
    r1.dialogue_id = "Dialogue_A"
    r1.node_id = "NODE_1"
    r2 = sample_record.model_copy()
    r2.request_id = "req_2"
    r2.dialogue_id = "Dialogue_A"
    r2.node_id = "NODE_2"
    r2.timestamp = sample_record.timestamp + timedelta(seconds=10)
    repository.save(r1)
    repository.save(r2)
    found = repository.get_by_dialogue_and_node("Dialogue_A", "NODE_2")
    assert found is not None
    assert found.node_id == "NODE_2"
    assert found.request_id == "req_2"
    assert repository.get_by_dialogue_and_node("Dialogue_A", "NODE_3") is None
    assert repository.get_by_dialogue_and_node("Other", "NODE_1") is None


def test_get_by_dialogue_and_node_prefers_the_kept_option(repository, sample_record):
    """Les options d'une ouverture partagent START : la gardée l'emporte sur celles qu'elle a écartées."""
    for rank, kept in enumerate([None, 1, None]):
        record = sample_record.model_copy()
        record.call_id = f"call-{rank}"
        record.dialogue_id = "Dialogue_A"
        record.node_id = "START"
        record.timestamp = sample_record.timestamp + timedelta(seconds=rank)
        record.option_rank = kept
        repository.save(record)
    assert repository.get_by_dialogue_and_node("Dialogue_A", "START").call_id == "call-1"


def test_get_by_dialogue_and_node_ignores_unkept_variants(repository, sample_record):
    """Texte d'origine gardé face à une variante plus récente : la génération reste la sienne."""
    for second, action in enumerate(["continuation", "variant"]):
        record = sample_record.model_copy()
        record.call_id = f"call-{action}"
        record.dialogue_id = "Dialogue_A"
        record.node_id = "NODE_1"
        record.action = action
        record.timestamp = sample_record.timestamp + timedelta(seconds=second)
        repository.save(record)
    assert repository.get_by_dialogue_and_node("Dialogue_A", "NODE_1").call_id == "call-continuation"


def test_save_and_load_record_with_prompt_and_response(repository, sample_record):
    """Story 1.15: sauvegarde et rechargement d'un record avec prompt et response."""
    sample_record.prompt = "System: You are a writer."
    sample_record.response = '{"nodes": []}'
    repository.save(sample_record)
    records = repository.get_all()
    assert len(records) == 1
    assert records[0].prompt == "System: You are a writer."
    assert records[0].response == '{"nodes": []}'


def test_load_old_json_without_prompt_response(repository, tmp_path):
    """Story 1.15: chargement rétrocompatible d'un JSON sans champs prompt/response."""
    import json
    from services.repositories.llm_usage_repository import FileLLMUsageRepository
    repo = FileLLMUsageRepository(storage_dir=str(tmp_path))
    target_date = date.today()
    file_path = tmp_path / f"usage_{target_date.isoformat()}.json"
    # Ancien format sans prompt ni response
    data = {
        "date": target_date.isoformat(),
        "records": [{
            "request_id": "req_old",
            "timestamp": datetime.now(UTC).isoformat(),
            "model_name": "gpt-4o",
            "prompt_tokens": 100,
            "completion_tokens": 50,
            "total_tokens": 150,
            "estimated_cost": 0.001,
            "duration_ms": 500,
            "success": True,
            "endpoint": "generate/variants",
            "k_variants": 1,
        }]
    }
    with open(file_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, default=str)
    records = repo._load_records_for_date(target_date)
    assert len(records) == 1
    assert records[0].request_id == "req_old"
    assert getattr(records[0], "prompt", None) is None
    assert getattr(records[0], "response", None) is None



def _call_record(
    sample_record: LLMUsageRecord,
    *,
    call_id: str,
    prompt: str,
    tokens: int,
    cost: float,
    offset_seconds: int = 0,
) -> LLMUsageRecord:
    """Record d'un appel d'une requête multi-appels (même request_id que ``sample_record``)."""
    record = sample_record.model_copy()
    record.call_id = call_id
    record.prompt = prompt
    record.response = f"réponse de {call_id}"
    record.prompt_tokens = tokens
    record.total_tokens = tokens + record.completion_tokens
    record.estimated_cost = cost
    record.timestamp = sample_record.timestamp + timedelta(seconds=offset_seconds)
    return record


def test_update_targets_call_id_and_keeps_sibling_records(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Deux appels sous le même request_id : annoter l'un laisse l'autre intact (pas de doublon)."""
    first = _call_record(sample_record, call_id="call-1", prompt="prompt 1", tokens=111, cost=0.011)
    second = _call_record(
        sample_record, call_id="call-2", prompt="prompt 2", tokens=222, cost=0.022, offset_seconds=1
    )
    repository.save(first)
    repository.save(second)

    annotated = repository.get_by_call_id("call-1")
    assert annotated is not None
    annotated.dialogue_id = "Dialogue_A"
    annotated.node_id = "NODE_1"
    repository.update(annotated)

    records = {r.call_id: r for r in repository.get_all()}
    assert len(repository.get_all()) == 2
    assert records["call-1"].node_id == "NODE_1"
    untouched = records["call-2"]
    assert untouched.node_id is None
    assert untouched.prompt == "prompt 2"
    assert untouched.response == "réponse de call-2"
    assert untouched.prompt_tokens == 222
    assert untouched.estimated_cost == 0.022


def test_get_by_call_id(repository: FileLLMUsageRepository, sample_record: LLMUsageRecord) -> None:
    """get_by_call_id retrouve l'appel précis ; inconnu ou vide ⇒ None."""
    repository.save(_call_record(sample_record, call_id="call-x", prompt="p", tokens=1, cost=0.0))
    found = repository.get_by_call_id("call-x")
    assert found is not None and found.prompt == "p"
    assert repository.get_by_call_id("call-unknown") is None
    assert repository.get_by_call_id("") is None


def test_update_legacy_record_by_request_id_and_timestamp(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Record sans call_id : retrouvé par (request_id, timestamp) quand une seule entrée correspond."""
    other = sample_record.model_copy()
    other.timestamp = sample_record.timestamp + timedelta(seconds=5)
    other.prompt = "autre appel"
    repository.save(sample_record)
    repository.save(other)

    legacy = next(r for r in repository.get_all() if r.prompt != "autre appel")
    legacy.node_id = "NODE_LEGACY"
    repository.update(legacy)

    records = repository.get_all()
    assert len(records) == 2
    assert {r.node_id for r in records} == {"NODE_LEGACY", None}
    assert next(r for r in records if r.node_id is None).prompt == "autre appel"


def test_update_identical_legacy_copies_are_all_replaced(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Copies identiques laissées par l'ancien update() : toutes remplacées, update() rend True."""
    repository.save(sample_record)
    repository.save(sample_record.model_copy())

    target = repository.get_all()[0]
    target.node_id = "NODE_COPIES"
    assert repository.update(target) is True

    records = repository.get_all()
    assert len(records) == 2
    assert all(r.node_id == "NODE_COPIES" for r in records)


def test_update_non_identical_legacy_ambiguity_is_refused(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Deux records legacy de même (request_id, timestamp) mais différents : rien n'est écrit."""
    other = sample_record.model_copy()
    other.prompt = "autre prompt"
    repository.save(sample_record)
    repository.save(other)

    target = repository.get_all()[0]
    target.node_id = "NODE_AMBIGUOUS"
    assert repository.update(target) is False
    assert all(r.node_id is None for r in repository.get_all())


def test_mark_node_deleted_reports_real_write(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """mark_node_deleted rend les records écrits, aucun quand la cible est ambiguë."""
    copies = sample_record.model_copy()
    copies.node_id = "NODE_COPIES"
    copies.dialogue_id = "D"
    repository.save(copies)
    repository.save(copies.model_copy())
    assert repository.mark_node_deleted("NODE_COPIES", "D")
    assert all(r.deleted for r in repository.get_all())

    ambiguous_a = sample_record.model_copy()
    ambiguous_a.request_id = "req_ambiguous"
    ambiguous_a.node_id = "NODE_AMBIGUOUS"
    ambiguous_a.dialogue_id = "D"
    ambiguous_b = ambiguous_a.model_copy()
    ambiguous_b.prompt = "différent"
    repository.save(ambiguous_a)
    repository.save(ambiguous_b)
    assert repository.mark_node_deleted("NODE_AMBIGUOUS", "D") == []


def test_update_many_loads_and_saves_each_daily_file_once(
    repository: FileLLMUsageRepository,
    sample_record: LLMUsageRecord,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Annotation en lot : un seul chargement/écriture par fichier du jour, les deux records réécrits."""
    first = _call_record(sample_record, call_id="call-1", prompt="p1", tokens=1, cost=0.0)
    second = _call_record(sample_record, call_id="call-2", prompt="p2", tokens=2, cost=0.0)
    repository.save(first)
    repository.save(second)

    found = repository.get_by_call_ids(["call-1", "call-2", "call-unknown"])
    assert set(found) == {"call-1", "call-2"}
    for call_id, record in found.items():
        record.node_id = f"NODE_{call_id}"

    saves: list[object] = []
    original_save = repository._save_records_for_date
    monkeypatch.setattr(
        repository,
        "_save_records_for_date",
        lambda target_date, records: (saves.append(target_date), original_save(target_date, records)),
    )
    assert repository.update_many(found.values()) == 2
    assert len(saves) == 1
    assert {r.node_id for r in repository.get_all()} == {"NODE_call-1", "NODE_call-2"}


def test_concurrent_saves_and_annotations_lose_no_record(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Sauvegardes et annotations concurrentes (boucle + threads) : aucun record perdu.

    Chaque écriture relit puis réécrit tout le fichier du jour ; avant le verrou, une
    annotation lancée par ``asyncio.to_thread`` pendant qu'un appel LLM était tracé
    réécrivait l'ancien contenu et faisait disparaître le nouvel enregistrement.
    """
    import threading

    seeds = [
        _call_record(sample_record, call_id=f"seed-{i}", prompt=f"s{i}", tokens=1, cost=0.0)
        for i in range(20)
    ]
    for seed in seeds:
        repository.save(seed)

    def save_many(prefix: str) -> None:
        for i in range(40):
            repository.save(
                _call_record(sample_record, call_id=f"{prefix}-{i}", prompt="p", tokens=1, cost=0.0)
            )

    def annotate_many() -> None:
        for seed in seeds:
            found = repository.get_by_call_ids([seed.call_id])[seed.call_id]
            found.node_id = f"NODE_{seed.call_id}"
            repository.update_many([found])

    threads = [
        threading.Thread(target=save_many, args=("a",)),
        threading.Thread(target=save_many, args=("b",)),
        threading.Thread(target=annotate_many),
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    records = repository.get_all()
    assert len(records) == 20 + 80
    annotated = {r.call_id for r in records if r.node_id}
    assert annotated == {seed.call_id for seed in seeds}


def test_unreadable_day_file_is_set_aside_not_overwritten(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord, tmp_path: Path
) -> None:
    """Un fichier du jour illisible est mis de côté : la sauvegarde suivante ne l'écrase pas."""
    day_file = tmp_path / f"usage_{sample_record.timestamp.date().isoformat()}.json"
    day_file.write_text('{"date": "x", "records": [ {"request_id": ', encoding="utf-8")

    repository.save(sample_record)

    set_aside = list(tmp_path.glob(f"{day_file.name}.corrupt-*"))
    assert len(set_aside) == 1
    assert set_aside[0].read_text(encoding="utf-8").startswith('{"date": "x"')
    assert len(repository.get_all()) == 1


def test_mark_node_deleted_marks_every_generation_of_the_node_in_its_dialogue(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Un nœud régénéré a deux records : les deux sont marqués, pas l'homonyme d'un autre dialogue."""
    first = _call_record(sample_record, call_id="gen-1", prompt="v1", tokens=1, cost=0.0)
    regenerated = _call_record(
        sample_record, call_id="gen-2", prompt="v2", tokens=1, cost=0.0, offset_seconds=5
    )
    other_dialogue = _call_record(sample_record, call_id="gen-3", prompt="x", tokens=1, cost=0.0)
    for record, dialogue in ((first, "D"), (regenerated, "D.json"), (other_dialogue, "E")):
        record.dialogue_id = dialogue
        record.node_id = "NODE_1"
        repository.save(record)

    assert {r.call_id for r in repository.mark_node_deleted("NODE_1", dialogue_id="D")} == {"gen-1", "gen-2"}

    by_call = {r.call_id: r for r in repository.get_all()}
    assert by_call["gen-1"].deleted and by_call["gen-2"].deleted
    assert not by_call["gen-3"].deleted


def test_restore_node_calls_brings_back_only_the_named_calls_of_the_node(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """START rejeté, regénéré puis rejeté : annuler le second rejet laisse le premier supprimé."""
    for call_id, node_id, dialogue in (
        ("old", "START", "D"), ("new", "START", "D.json"), ("other", "N2", "D"), ("away", "START", "E")
    ):
        record = _call_record(sample_record, call_id=call_id, prompt=call_id, tokens=1, cost=0.0)
        record.node_id, record.dialogue_id, record.deleted = node_id, dialogue, True
        repository.save(record)

    assert repository.restore_node_calls("START", "D", ["new", "other", "away"]) == 1

    assert {r.call_id for r in repository.get_all() if not r.deleted} == {"new"}


def test_update_many_written_omits_ambiguous_targets(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord
) -> None:
    """Seuls les records réellement réécrits sont rendus (cible en double ⇒ absente)."""
    good = _call_record(sample_record, call_id="call-ok", prompt="p", tokens=1, cost=0.0)
    duplicated = _call_record(sample_record, call_id="call-dup", prompt="p", tokens=1, cost=0.0)
    repository.save(good)
    repository.save(duplicated)
    repository.save(duplicated.model_copy())

    good.node_id = "NODE_OK"
    duplicated.node_id = "NODE_DUP"
    written = repository.update_many_written([good, duplicated])

    assert [r.call_id for r in written] == ["call-ok"]


@pytest.fixture
def reads(monkeypatch: pytest.MonkeyPatch) -> list[date]:
    """Jours dont le fichier est réellement relu, dans l'ordre."""
    read_days: list[date] = []
    original = FileLLMUsageRepository._load_records_for_date

    def counting(self: FileLLMUsageRepository, target_date: date) -> list[LLMUsageRecord]:
        read_days.append(target_date)
        return original(self, target_date)

    monkeypatch.setattr(FileLLMUsageRepository, "_load_records_for_date", counting)
    return read_days


def _generation(sample_record: LLMUsageRecord, *, dialogue: str, node: str, days_ago: int) -> LLMUsageRecord:
    """Génération d'un nœud, avec prompt et réponse, il y a ``days_ago`` jours."""
    record = _call_record(sample_record, call_id=f"{dialogue}-{node}", prompt="prompt", tokens=10, cost=0.5)
    record.dialogue_id = dialogue
    record.node_id = node
    record.timestamp = sample_record.timestamp - timedelta(days=days_ago)
    return record


def _three_days(tmp_path: Path, sample_record: LLMUsageRecord) -> FileLLMUsageRepository:
    """Dépôt neuf (aucun cache) sur trois jours déjà écrits : D, E, puis D."""
    writer = FileLLMUsageRepository(storage_dir=str(tmp_path))
    for dialogue, node, days_ago in (("D", "N1", 2), ("E", "N1", 1), ("D", "N2", 0)):
        writer.save(_generation(sample_record, dialogue=dialogue, node=node, days_ago=days_ago))
    return FileLLMUsageRepository(storage_dir=str(tmp_path))


def test_second_cost_read_opens_no_file(
    tmp_path: Path, sample_record: LLMUsageRecord, reads: list[date]
) -> None:
    """Coûts et statistiques : chaque fichier est lu une fois, puis plus du tout."""
    repository = _three_days(tmp_path, sample_record)
    reads.clear()

    first = repository.get_cost_lines()
    assert len(reads) == 3
    assert [(line.dialogue_id, line.node_id) for line in first] == [("D", "N2"), ("E", "N1"), ("D", "N1")]

    assert repository.get_cost_lines() == first
    today = sample_record.timestamp.date()
    assert len(repository.get_cost_lines(today - timedelta(days=1), today)) == 2
    assert sum(line.estimated_cost for line in repository.get_cost_lines()) == 1.5
    assert len(reads) == 3


def test_own_write_refreshes_costs_without_a_read(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord, reads: list[date]
) -> None:
    """Après une inscription, le coût du nouvel appel est connu sans relire le fichier du jour."""
    repository.save(sample_record)
    repository.save(_generation(sample_record, dialogue="D", node="N1", days_ago=0))
    reads.clear()

    assert [line.node_id for line in repository.get_cost_lines()].count("N1") == 1
    assert reads == []


def test_cost_read_sees_an_external_rewrite(tmp_path: Path, sample_record: LLMUsageRecord) -> None:
    """Un fichier du jour réécrit par un autre processus est relu."""
    repository = _three_days(tmp_path, sample_record)
    assert len(repository.get_cost_lines()) == 3

    other_process = FileLLMUsageRepository(storage_dir=str(tmp_path))
    other_process.save(_generation(sample_record, dialogue="D", node="N3", days_ago=2))

    assert {line.node_id for line in repository.get_cost_lines()} == {"N1", "N2", "N3"}


def test_marking_deleted_after_a_cost_read_keeps_prompt_and_response(
    tmp_path: Path, sample_record: LLMUsageRecord, reads: list[date]
) -> None:
    """Le marquage part des relevés complets : ni prompt ni réponse perdus sur le disque."""
    repository = _three_days(tmp_path, sample_record)
    repository.get_cost_lines()
    reads.clear()

    assert repository.mark_node_deleted("N1", dialogue_id="D")

    marked_day = (sample_record.timestamp - timedelta(days=2)).date()
    assert set(reads) == {marked_day}
    stored = json.loads((tmp_path / f"usage_{marked_day.isoformat()}.json").read_text(encoding="utf-8"))
    [record] = stored["records"]
    assert record["deleted"] is True
    assert record["prompt"] == "prompt"
    assert record["response"] == "réponse de D-N1"
    assert [line.node_id for line in repository.get_cost_lines() if line.deleted] == ["N1"]


@pytest.mark.parametrize(
    "read",
    [
        lambda repository: repository.get_by_dialogue_id("E"),
        lambda repository: [repository.get_by_dialogue_and_node("E", "N1")],
    ],
)
def test_dialogue_records_read_only_the_days_of_the_dialogue(
    tmp_path: Path,
    sample_record: LLMUsageRecord,
    reads: list[date],
    read: Callable[[FileLLMUsageRepository], list[LLMUsageRecord]],
) -> None:
    """Les relevés complets d'un dialogue ne font relire que les jours où il a des appels."""
    repository = _three_days(tmp_path, sample_record)
    repository.get_cost_lines()
    reads.clear()

    [record] = read(repository)

    assert record.prompt == "prompt"
    assert reads == [(sample_record.timestamp - timedelta(days=1)).date()]


def test_unreadable_day_file_is_set_aside_by_a_cost_read(
    repository: FileLLMUsageRepository, sample_record: LLMUsageRecord, tmp_path: Path
) -> None:
    """La lecture des coûts met aussi de côté un fichier illisible, et voit celui qui le remplace."""
    day_file = tmp_path / f"usage_{sample_record.timestamp.date().isoformat()}.json"
    day_file.write_text("[", encoding="utf-8")

    assert repository.get_cost_lines() == []
    assert len(list(tmp_path.glob(f"{day_file.name}.corrupt-*"))) == 1

    repository.save(sample_record)
    assert len(repository.get_cost_lines()) == 1
