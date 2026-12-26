"""Tests du verrou asymétrique de rechargement GDD (core/context/context_builder.py).

Vérifie le comportement du verrou tel que conçu par le plan v3 (§1) :
- ``load_gdd_files()`` (écriture) reste strictement bloquant, sans timeout — deux
  écritures concurrentes se sérialisent, la seconde attend la première.
- ``build_context_json()`` (lecture) se replie sans verrou après un timeout court
  (``_GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS``) en cas de contention avec une
  écriture en cours, plutôt que d'attendre indéfiniment.
- ``build_scene_context()`` fait passer les générations une par une : entre elles, aucune n'use ce
  repli, réservé à un vrai rechargement.

Contrôle déterministe des threads simulés via ``threading.Event`` (jamais un
``time.sleep`` fixe côté test) : évite la flakiness liée au timing. Le "writer"
est simulé en patchant ``GDDLoader.load_all`` plutôt qu'en rechargeant le vrai
GDD disque — isole le test du contenu GDD réel et de sa durée variable.

Voir _bmad-output/backlog/story-fix-event-loop-blocking-context-endpoints-plan.md
"""
from __future__ import annotations

import logging
import threading
import time
from typing import Any, Iterator, List
from unittest.mock import MagicMock

import pytest

from models.context_selection import ContextSelection
from core.context.context_builder import (
    _GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS,
    ContextBuilder,
)
from services.gdd_loader import GDDData
from services.scene_search_context import build_scene_context


@pytest.fixture
def builder() -> ContextBuilder:
    """ContextBuilder non chargé : suffisant pour tester le verrou lui-même."""
    return ContextBuilder()


@pytest.fixture(autouse=True)
def _reset_warning_throttle_state() -> Iterator[None]:
    """Isole chaque test de l'état de throttling des logs (dict de classe partagé)."""
    ContextBuilder._last_warning_log_time.clear()
    yield
    ContextBuilder._last_warning_log_time.clear()


def test_load_gdd_files_blocks_second_writer_until_first_releases(
    builder: ContextBuilder,
) -> None:
    """Écriture bloquante classique : le second ``load_gdd_files()`` attend le premier.

    Preuve que ``load_gdd_files()`` n'a aucun timeout d'acquisition : le second
    appel reste bloqué bien au-delà de ``_GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS``
    (qui ne s'applique qu'à ``build_context_json()``), jusqu'à ce que le premier
    relâche explicitement le verrou.
    """
    first_started = threading.Event()
    first_may_finish = threading.Event()
    second_started = threading.Event()
    call_count = {"n": 0}

    def _controlled_load_all() -> GDDData:
        call_count["n"] += 1
        if call_count["n"] == 1:
            first_started.set()
            assert first_may_finish.wait(timeout=5.0), "premier writer jamais relâché"
        else:
            second_started.set()
        return GDDData()

    builder._gdd_loader.load_all = _controlled_load_all  # type: ignore[method-assign]

    first_thread = threading.Thread(target=builder.load_gdd_files)
    first_thread.start()
    assert first_started.wait(timeout=5.0), "premier writer n'a jamais démarré"

    second_finished = threading.Event()
    second_thread = threading.Thread(
        target=lambda: (builder.load_gdd_files(), second_finished.set())
    )
    second_thread.start()

    try:
        # Le second writer doit rester bloqué sur l'acquisition du verrou bien
        # au-delà du timeout de lecture (0.2s) — celui-ci ne s'applique pas à
        # load_gdd_files(), qui n'a structurellement aucun timeout.
        still_blocked = not second_started.wait(
            timeout=_GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS * 2
        )
        assert still_blocked, (
            "le second load_gdd_files() n'a pas attendu le verrou : "
            "l'écriture ne devrait jamais se replier."
        )
    finally:
        first_may_finish.set()
        first_thread.join(timeout=5.0)

    assert second_started.wait(timeout=5.0), "le second writer n'a jamais pu démarrer"
    second_thread.join(timeout=5.0)
    assert second_finished.is_set()
    assert call_count["n"] == 2


def test_build_context_json_falls_back_without_lock_on_contention(
    builder: ContextBuilder,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Pendant un vrai ``load_gdd_files()``, la lecture sert les anciennes fiches sans l'attendre.

    Le rechargement s'arrête là où il passe l'essentiel de son temps : dans ``load_all``, verrou
    pris, avant de remplacer ce que lit la génération. Il ne repart qu'une fois la lecture mesurée.
    """
    reload_started = threading.Event()
    release_reload = threading.Event()

    def _gdd(text: str) -> GDDData:
        return GDDData(characters=[{"Nom": "Grish", "sections": {"biographie": text}}])

    def _slow_load_all() -> GDDData:
        reload_started.set()
        assert release_reload.wait(timeout=10.0), "rechargement jamais relâché"
        return _gdd("Texte réécrit.")

    def _read() -> str:
        structure = builder.build_context_json(
            selected_elements={"characters": ["Grish"]},
            scene_instruction="",
            field_configs={"character": ["Nom", "sections.biographie"]},
        )
        return builder.serialize_context_to_text(structure)

    builder._gdd_loader.load_all = lambda: _gdd("Ancien texte.")  # type: ignore[method-assign]
    builder.load_gdd_files()
    assert "Ancien texte." in _read()

    builder._gdd_loader.load_all = _slow_load_all  # type: ignore[method-assign]
    reload_thread = threading.Thread(target=builder.load_gdd_files)
    reload_thread.start()
    assert reload_started.wait(timeout=5.0), "le rechargement n'a jamais démarré"

    caplog.set_level(logging.WARNING, logger="core.context.context_builder")
    try:
        t0 = time.perf_counter()
        during = _read()
        elapsed = time.perf_counter() - t0
    finally:
        release_reload.set()
        reload_thread.join(timeout=5.0)

    assert "Ancien texte." in during
    assert "Texte réécrit." in _read()
    # Marge pour l'ordonnanceur ; un verrou attendu aurait tenu les 10 s du rechargement.
    assert elapsed < _GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS * 10, (
        f"build_context_json() a mis {elapsed:.3f}s : semble avoir attendu le rechargement "
        "au lieu de se replier sans verrou."
    )
    assert any(
        "repli en lecture sans verrou" in record.getMessage()
        for record in caplog.records
    ), "le repli sans verrou n'a pas été journalisé (WARNING throttlé attendu)"


def test_build_context_json_uses_lock_when_uncontended(
    builder: ContextBuilder,
) -> None:
    """Sans contention, la lecture acquiert normalement le verrou (chemin nominal)."""
    fake_service = MagicMock()
    fake_service.build_context_json = MagicMock(return_value="fake-structured-context")
    builder._context_construction_service = fake_service

    result = builder.build_context_json(selected_elements={}, scene_instruction="")

    assert result == "fake-structured-context"
    # Le verrou doit être libre après l'appel (acquis puis relâché normalement).
    assert builder._reload_lock.acquire(blocking=False)
    builder._reload_lock.release()


def test_simultaneous_generations_queue_instead_of_contending_the_reload_lock(
    builder: ContextBuilder,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Deux générations de plus de 0,2 s : la seconde attend, sans lire hors verrou ni accuser un rechargement."""
    first_started = threading.Event()
    second_started = threading.Event()
    overlaps: List[bool] = []

    def _slow_build(**_kwargs: Any) -> str:
        if first_started.is_set():
            second_started.set()
        else:
            first_started.set()
            overlaps.append(second_started.wait(timeout=_GDD_RELOAD_LOCK_READ_TIMEOUT_SECONDS * 4))
        return "fake-structured-context"

    builder._context_construction_service = MagicMock(build_context_json=_slow_build)
    caplog.set_level(logging.WARNING, logger="core.context.context_builder")

    def _generate() -> None:
        build_scene_context(
            builder, ContextSelection(), scene_instruction="", organization_mode="narrative", max_tokens=1000
        )

    first, second = threading.Thread(target=_generate), threading.Thread(target=_generate)
    first.start()
    assert first_started.wait(timeout=5.0), "la première génération n'a jamais démarré"
    second.start()
    first.join(timeout=5.0)
    second.join(timeout=5.0)

    assert overlaps == [False], "la seconde construction a commencé pendant la première"
    assert second_started.is_set(), "la seconde génération n'a jamais eu son tour"
    assert not [record for record in caplog.records if "rechargement GDD" in record.getMessage()]
