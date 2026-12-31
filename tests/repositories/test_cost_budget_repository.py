"""Tests pour le repository de budgets LLM."""
import pytest
import json
import os
import threading
from datetime import datetime
from services.repositories.cost_budget_repository import (
    CostBudgetUnreadableError,
    FileCostBudgetRepository,
    own_quota,
)


@pytest.fixture
def temp_storage_file(tmp_path):
    """Crée un fichier de stockage temporaire."""
    return tmp_path / "cost_budgets.json"


@pytest.fixture
def budget_repository(temp_storage_file):
    """Crée un repository avec fichier temporaire."""
    return FileCostBudgetRepository(storage_file=str(temp_storage_file))


def test_get_stored_budget_existing(budget_repository, temp_storage_file):
    """Teste get_stored_budget avec budget existant."""
    # Setup: créer un budget existant
    data = {
        "budgets": {
            "user_1": {
                "month": "2026-01",
                "amount": 75.0,
                "quota": 100.0,
                "updated_at": datetime.now().isoformat()
            }
        }
    }
    temp_storage_file.write_text(json.dumps(data, indent=2), encoding='utf-8')
    
    budget = budget_repository.get_stored_budget("user_1")
    
    assert budget is not None
    assert budget["month"] == "2026-01"
    assert budget["amount"] == 75.0
    assert budget["quota"] == 100.0


def test_get_stored_budget_not_existing(budget_repository):
    """Teste get_stored_budget avec budget inexistant."""
    budget = budget_repository.get_stored_budget("user_unknown")
    assert budget is None


def _seed(repository, user_id, month, amount, quota):
    """Range un quota et une dépense par les deux seules écritures du repository."""
    repository.set_quota(user_id, month, quota)
    repository.add_cost(user_id, month, amount)


def test_first_spending_creates_the_budget(budget_repository, temp_storage_file):
    """La première dépense d'un compte crée le fichier, sans lui écrire de quota."""
    assert budget_repository.add_cost("user_1", "2026-01", 50.0) == 50.0

    stored = json.loads(temp_storage_file.read_text(encoding='utf-8'))["budgets"]["user_1"]
    assert (stored["month"], stored["amount"]) == ("2026-01", 50.0)
    assert "quota" not in stored


def test_spending_adds_up_and_keeps_the_quota(budget_repository):
    """Une dépense s'ajoute à celle du mois et laisse le quota du compte."""
    _seed(budget_repository, "user_1", "2026-01", 50.0, 100.0)

    assert budget_repository.add_cost("user_1", "2026-01", 25.0) == 75.0

    stored = budget_repository.get_stored_budget("user_1")
    assert (stored["amount"], stored["quota_eur"]) == (75.0, 100.0)


def test_get_stored_budget_ignores_the_month(budget_repository):
    """Le budget rangé reste lisible une fois son mois passé : c'est lui qui porte le quota."""
    _seed(budget_repository, "user_1", "2025-12", 90.0, 100.0)

    stored = budget_repository.get_stored_budget("user_1")

    assert stored is not None
    assert (stored["month"], stored["amount"], stored["quota_eur"]) == ("2025-12", 90.0, 100.0)
    assert budget_repository.get_stored_budget("user_unknown") is None


@pytest.mark.parametrize("quota", [100.0, 0.0])
def test_add_cost_in_a_new_month_keeps_the_quota(budget_repository, quota):
    """Un nouveau mois repart de zéro avec le quota choisi, 0 (sans plafond) compris."""
    _seed(budget_repository, "user_1", "2025-12", 90.0, quota)

    total = budget_repository.add_cost("user_1", "2026-01", 1.5)

    assert total == pytest.approx(1.5)
    stored = budget_repository.get_stored_budget("user_1")
    assert (stored["month"], stored["amount"], stored["quota_eur"]) == ("2026-01", 1.5, quota)


def _write(storage_file, budget):
    storage_file.write_text(json.dumps({"budgets": {"user_1": budget}}), encoding="utf-8")


@pytest.mark.parametrize(
    ("budget", "expected"),
    [
        (None, None),
        ({}, None),
        ({"quota": 10.0}, None),
        ({"quota": 10.0, "quota_chosen": True}, 9.34),
        ({"quota": 50.0}, 46.7),
        ({"quota": 0.0}, 0.0),
        ({"quota_eur": 10.0}, 10.0),
    ],
    ids=["inconnu", "sans-quota", "ancien-defaut", "10-choisi", "ancien-choisi", "sans-plafond", "en-euros"],
)
def test_only_a_chosen_quota_belongs_to_the_account(budget, expected):
    """10 USD écrits par l'ancienne première dépense ne sont pas un choix ; tout autre montant l'est, converti."""
    assert own_quota(budget) == expected


@pytest.mark.parametrize(("quota", "kept"), [(10.0, None), (50.0, 46.7)], ids=["defaut", "choisi"])
def test_spending_settles_an_old_budget(budget_repository, temp_storage_file, quota, kept):
    """La dépense suivante retire le défaut écrit d'office et range en euros un quota choisi en dollars."""
    _write(temp_storage_file, {"month": "2026-01", "amount": 3.0, "quota": quota})

    assert budget_repository.add_cost("user_1", "2026-01", 1.0) == 4.0

    stored = budget_repository.get_stored_budget("user_1")
    assert (stored.get("quota"), stored.get("quota_eur")) == (None, kept)


def test_a_quota_can_be_given_back_to_the_team(budget_repository):
    """Retirer le quota propre garde la dépense du mois."""
    _seed(budget_repository, "user_1", "2026-01", 5.0, 100.0)

    budget_repository.set_quota("user_1", "2026-01", None)

    stored = budget_repository.get_stored_budget("user_1")
    assert own_quota(stored) is None
    assert stored["amount"] == 5.0


@pytest.mark.parametrize(
    "content",
    [
        b"",
        b'{"budgets": {"user_1": {"month": "2026-01", "amo',
        b'{"budgets": {"user_\xc3',
        b"[]",
        b'{"budgets": []}',
    ],
    ids=["vide", "tronque", "utf8-coupe", "liste", "budgets-liste"],
)
def test_unreadable_file_is_refused_and_left_in_place(
    budget_repository, temp_storage_file, content
):
    """Un fichier illisible n'est jamais pris pour « aucun budget ».

    Rendre ``{}`` rouvrait le quota par défaut, puis l'écriture suivante effaçait les
    budgets de tous les autres comptes.
    """
    temp_storage_file.write_bytes(content)

    for operation in (
        lambda: budget_repository.get_stored_budget("user_1"),
        lambda: budget_repository.set_quota("user_2", "2026-01", 10.0),
        lambda: budget_repository.add_cost("user_2", "2026-01", 1.0),
    ):
        with pytest.raises(CostBudgetUnreadableError):
            operation()

    assert temp_storage_file.read_bytes() == content
    files = [p.name for p in temp_storage_file.parent.iterdir() if p.is_file()]
    assert files == [temp_storage_file.name]


def test_failed_write_keeps_every_budget(budget_repository, temp_storage_file, monkeypatch):
    """Une écriture qui échoue laisse le fichier d'avant, entier."""
    _seed(budget_repository, "user_1", "2026-01", 50.0, 100.0)
    before = temp_storage_file.read_bytes()

    def _disk_full(_source, _target):
        raise OSError("disque plein")

    monkeypatch.setattr(os, "replace", _disk_full)

    with pytest.raises(OSError, match="disque plein"):
        budget_repository.add_cost("user_1", "2026-01", 1.0)

    assert temp_storage_file.read_bytes() == before


def test_concurrent_spending_of_one_account(budget_repository):
    """Dix dépenses simultanées d'un compte comptent toutes les dix."""
    _seed(budget_repository, "user_1", "2026-01", 50.0, 100.0)
    threads = [
        threading.Thread(target=budget_repository.add_cost, args=("user_1", "2026-01", 1.0))
        for _ in range(10)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert budget_repository.get_stored_budget("user_1")["amount"] == pytest.approx(60.0)


def test_concurrent_spending_of_several_accounts(budget_repository):
    """Des dépenses simultanées de comptes différents ne s'effacent pas l'une l'autre."""
    users = ["user_1", "user_2", "user_3"]
    threads = [
        threading.Thread(target=budget_repository.add_cost, args=(user_id, "2026-01", 25.0))
        for user_id in users
        for _ in range(4)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()

    assert [budget_repository.get_stored_budget(user_id)["amount"] for user_id in users] == [100.0] * 3
