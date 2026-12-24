"""Rend un lieu aux scènes qui n'en ont pas (fiche de scène), sans jamais toucher les autres.

Ordre : lieu déjà dans la fiche (rien à faire) → lieu cité par les prompts de génération du
dialogue (``data/llm_usage``, écrit tel quel) → déduction par ``gpt-6-luna`` (écrit avec la
marque « déduit », modifiable dans la fiche). Logique : ``services/scene_place_inference.py``.

Sans ``--apply`` : plan seul, aucun appel LLM, rien d'écrit (liste des scènes et de ce qui
serait fait). Avec ``--apply`` : déduit et écrit. Se relance sans risque : une scène qui a reçu
un lieu est ignorée au passage suivant.

Exemples :
    python scripts/infer_scene_places.py
    python scripts/infer_scene_places.py --apply
    python scripts/infer_scene_places.py --apply --only la_carte_refusee --report tmp/places.json
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
import uuid
from pathlib import Path
from typing import Any, Optional

REPO_ROOT = Path(__file__).resolve().parent.parent
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from constants import ModelNames  # noqa: E402
from services.document_persistence_service import scene_sheet_path  # noqa: E402
from services.scene_place_inference import (  # noqa: E402
    PLACE_SYSTEM_PROMPT,
    PlaceDecision,
    PlaceGuesser,
    ScenePlaceGuess,
    apply_decision,
    decide_scene_place,
    load_place_candidates,
    read_sheet,
)

logger = logging.getLogger("infer_scene_places")


def build_guesser(model: str) -> tuple[PlaceGuesser, Any]:
    """Appel LLM réel par la fabrique de clients (sortie structurée, coût inscrit au budget).

    Refuse ``DummyLLMClient`` (clé absente) : un lieu factice serait écrit comme déduit.

    Returns:
        L'appel, et le client (pour lire ``last_call_cost``).
    """
    from dotenv import find_dotenv, load_dotenv

    load_dotenv(find_dotenv(), override=False)
    from api.llm_usage_factory import create_llm_usage_service
    from core.llm.llm_client import DummyLLMClient
    from factories.llm_factory import LLMClientFactory
    from services.configuration_service import ConfigurationService

    config_service = ConfigurationService()
    client = LLMClientFactory.create_client(
        model,
        config_service.get_llm_config(),
        config_service.get_available_llm_models(),
        usage_service=create_llm_usage_service(),
        request_id=f"scene-place-{uuid.uuid4().hex[:8]}",
        endpoint="scene_place_inference",
    )
    if isinstance(client, DummyLLMClient):
        raise SystemExit(f"Modèle {model} indisponible (clé absente) : rien n'est déduit.")

    async def guess(prompt: str) -> ScenePlaceGuess:
        """Un choix de lieu validé."""
        variants = await client.generate_variants(
            prompt, k=1, response_model=ScenePlaceGuess, user_system_prompt_override=PLACE_SYSTEM_PROMPT
        )
        answer = variants[0]
        if isinstance(answer, ScenePlaceGuess):
            return answer
        return ScenePlaceGuess.model_validate(answer if isinstance(answer, dict) else json.loads(str(answer)))

    return guess, client


def generation_prompts(document_id: str) -> list[Optional[str]]:
    """Prompts des appels LLM annotés de ce dialogue (vide si le registre est absent)."""
    from constants import resolve_llm_usage_dir
    from services.repositories.llm_usage_repository import FileLLMUsageRepository

    storage = resolve_llm_usage_dir()
    if not storage.is_dir():
        return []
    return [record.prompt for record in FileLLMUsageRepository(str(storage)).get_by_dialogue_id(document_id)]


async def run(args: argparse.Namespace) -> int:
    """Parcourt les scènes, décide, écrit si demandé, imprime le bilan."""
    from services.configuration_service import ConfigurationService
    from services.gdd_paths import resolve_gdd_categories_path

    base_dir = ConfigurationService().get_unity_dialogues_path()
    if base_dir is None:
        raise SystemExit("Dossier des dialogues introuvable (config Unity).")
    base_dir = Path(base_dir)
    candidates = load_place_candidates(resolve_gdd_categories_path(REPO_ROOT))
    print(f"{len(candidates)} fiches Lieux · dialogues : {base_dir}")

    guess: Optional[PlaceGuesser] = None
    client: Any = None
    if args.apply:
        guess, client = build_guesser(args.model)

    decisions: list[PlaceDecision] = []
    total_cost = 0.0
    for path in sorted(base_dir.glob("*.json")):
        document_id = path.stem
        if args.only and document_id not in args.only:
            continue
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
            sheet = read_sheet(scene_sheet_path(base_dir, document_id))
        except (OSError, ValueError) as error:
            logger.error("Scène ignorée (%s) : %s", document_id, error)
            continue
        decision = await decide_scene_place(
            document_id, document, sheet, generation_prompts(document_id), candidates, guess
        )
        if args.apply and decision.source == "deduit":
            total_cost += float(getattr(client, "last_call_cost", 0.0) or 0.0)
        written = apply_decision(base_dir, decision) if args.apply else False
        decisions.append(decision)
        place = decision.place.name if decision.place else "—"
        source = decision.source or "—"
        print(f"{'ÉCRIT ' if written else '      '}{document_id} → {place} [{source}] {decision.reason}")

    if args.apply:
        print(f"Coût LLM : {total_cost:.4f} $")
    if args.report:
        report = [
            {
                "document_id": d.document_id,
                "place": d.place.name if d.place else None,
                "entry_id": d.place.entry_id if d.place else None,
                "source": d.source,
                "reason": d.reason,
            }
            for d in decisions
        ]
        Path(args.report).parent.mkdir(parents=True, exist_ok=True)
        Path(args.report).write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Bilan : {args.report}")
    return 0


def main() -> int:
    """Point d'entrée CLI."""
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true", help="déduire (appels LLM) et écrire les fiches")
    parser.add_argument("--model", default=ModelNames.ECONOMY, help="modèle de déduction (défaut : rôle ECONOMY)")
    parser.add_argument("--only", nargs="*", help="identifiants de scènes à traiter (défaut : toutes)")
    parser.add_argument("--report", help="chemin d'un bilan JSON")
    logging.basicConfig(level=logging.WARNING)
    return asyncio.run(run(parser.parse_args()))


if __name__ == "__main__":
    raise SystemExit(main())
