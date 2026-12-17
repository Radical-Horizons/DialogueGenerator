"""Garde des ports de dev (`scripts/dev-port-guard.js`).

Régression du 2026-12-17 : un PID mort restait en écoute sur 4243 (socket hérité par
un enfant `multiprocessing`), `killPort` le sautait et `/health` répondait depuis
l'API d'un autre checkout.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

GUARD = Path(__file__).resolve().parents[2] / "scripts" / "dev-port-guard.js"

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="node absent")

NETSTAT = """
Connexions actives

  Proto  Adresse locale         Adresse distante       État           PID
  TCP    0.0.0.0:4243           0.0.0.0:0              LISTENING       59864
  TCP    0.0.0.0:4243           0.0.0.0:0              LISTENING       84512
  TCP    0.0.0.0:14243          0.0.0.0:0              LISTENING       111
  TCP    127.0.0.1:52000        127.0.0.1:4243         ESTABLISHED     222
  TCP    [::]:3000              [::]:0                 LISTENING       26612
  UDP    0.0.0.0:4243           *:*                                    333
"""

# pid ppid nom : 80196 = shell lancé par dev.js, 84512 = reloader uvicorn (le nôtre),
# 59864 = mort (absent), 5452 = son enfant Python qui garde le socket,
# 7000 = enfant d'un autre type du même parent mort (jamais tué).
PROCESSES = """
80196 1000 cmd.exe
80668 80196 python.exe
84512 80668 python.exe
20348 84512 python.exe
5452 59864 python.exe
7000 59864 explorer.exe
26612 1000 node.exe
"""


def run_guard(expression: str) -> Any:
    """Évalue `expression` en Node avec le module de garde, la sortie netstat et la table de test."""
    script = (
        f"const g = require({json.dumps(str(GUARD))});"
        f"const netstat = {json.dumps(NETSTAT)};"
        f"const table = g.parseProcessTable({json.dumps(PROCESSES)});"
        f"const out = {expression};"
        "process.stdout.write(JSON.stringify(out));"
    )
    completed = subprocess.run(
        ["node", "-e", script], capture_output=True, text=True, check=True, timeout=30
    )
    return json.loads(completed.stdout)


def test_listeners_match_exact_port_and_tcp_listen_only() -> None:
    """Seules les écoutes TCP du port exact comptent (ni 14243, ni UDP, ni ESTABLISHED)."""
    assert sorted(run_guard("[...g.parseWindowsListeners(netstat, 4243)]")) == [59864, 84512]
    assert run_guard("[...g.parseWindowsListeners(netstat, 3000)]") == [26612]


def test_dead_listener_children_are_targeted_not_skipped() -> None:
    """Un écouteur mort fait cibler ses enfants Python/Node, jamais un autre type d'enfant."""
    targets = run_guard("g.planPortCleanup(g.parseWindowsListeners(netstat, 4243), table)")
    assert sorted(targets) == [5452, 84512]


def test_foreign_listener_detected_after_start() -> None:
    """Après démarrage, l'écouteur hors de notre arbre est signalé."""
    foreign = run_guard("g.foreignListeners(g.parseWindowsListeners(netstat, 4243), 80196, table)")
    assert foreign == [59864]


def test_own_tree_alone_is_not_foreign() -> None:
    """Le reloader uvicorn lancé par nous n'est pas étranger."""
    assert run_guard("g.foreignListeners([84512], 80196, table)") == []


def test_descendants_cover_reloader_and_workers() -> None:
    """Les descendants couvrent shell, API, reloader et worker."""
    assert sorted(run_guard("[...g.descendantsOf(80196, table)]")) == [20348, 80196, 80668, 84512]
