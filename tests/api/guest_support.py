"""Le site public tel que le voient un invité et des auteurs, chacun avec un vrai jeton.

Une surcharge de ``get_current_user`` ne passerait pas par la garde d'application : elle ne dirait
rien de ce qu'un visiteur obtient.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient
from httpx import Response

from api.main import app

DOCUMENTS = "/api/v1/documents"
DIALOGUES = "/api/v1/dialogues"
SCENES = "/api/v1/unity-dialogues"


class Site:
    """Scènes sur le disque, et les requêtes de chacun."""

    def __init__(self, client: TestClient, scenes: Path) -> None:
        """Ouvre une session invitée et une session par auteur ; ``admin`` existe déjà."""
        self.client = client
        self.scenes = scenes
        auth = app.state.container.get_auth_service()
        self._tokens = {"invite": auth.create_guest_access_token()}
        for username in ("autrice", "voisin"):
            auth.create_user(username, f"{username}@example.com", f"{username}-pass-1")
            self._tokens[username] = self._login(username, f"{username}-pass-1")
        self._tokens["admin"] = self._login("admin", "admin123")

    def _login(self, username: str, password: str) -> str:
        response = self.client.post(
            "/api/v1/auth/login", json={"username": username, "password": password}
        )
        return str(response.json()["access_token"])

    def ask(self, who: str, method: str, path: str, **kwargs: Any) -> Response:
        """Requête de ``who`` : ``invite``, ``autrice``, ``voisin`` ou ``admin``."""
        headers = {"Authorization": f"Bearer {self._tokens[who]}"}
        return self.client.request(method, path, headers=headers, **kwargs)

    def write(
        self,
        scene_id: str,
        line: str = "Approchez.",
        *,
        nodes: list[dict[str, Any]] | None = None,
        scene: dict[str, Any] | None = None,
    ) -> None:
        """Crée une scène de l'autrice (d'une réplique si rien n'est dit), avec ses positions."""
        document = {
            "schemaVersion": "1.2.0",
            "title": f"Titre de {scene_id}",
            "nodes": nodes or [{"id": "START", "speaker": "Grish", "line": line}],
            "scene": scene,
        }
        for path, body in (
            (f"{DOCUMENTS}/{scene_id}", {"document": document, "revision": 1}),
            (f"{DOCUMENTS}/{scene_id}/layout", {"layout": {"nodes": {}}, "revision": 1}),
        ):
            assert self.ask("autrice", "PUT", path, json=body).status_code == 200

    def open_to_guests(self, scene_id: str, visible: bool = True, *, who: str = "autrice") -> Response:
        """Ouvre une scène aux invités, ou la referme."""
        return self.ask(
            who, "PUT", f"{DIALOGUES}/{scene_id}/guest-visibility", json={"visible": visible}
        )

    def listed(self, who: str = "invite") -> list[dict[str, Any]]:
        """Scènes de l'Accueil de ``who``."""
        body = self.ask(who, "GET", SCENES).json()
        assert body["total"] == len(body["dialogues"])
        return list(body["dialogues"])
