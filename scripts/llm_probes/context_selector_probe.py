"""Les 3 essais réels du sélecteur de contexte (story 15.1, R1), sur le GDD local.

Trois consignes réalistes : avec fiches imposées, sans, et avec des termes système. Pour chacune :
sélection, justifications, outils appelés, tokens, coût, durée et repli éventuel.

- ``--dry-run`` (défaut) : vérifie le GDD et les fiches imposées, affiche les consignes et le coût
  maximal ; **aucun** client LLM n'est créé.
- ``--run`` : trois explorations **réelles et facturées**, ``gpt-6-luna`` imposé, 100 000 tokens au
  plus chacune. Le coût cumulé est comparé à ``--max-usd`` avant chaque essai, et un repli arrête la
  série : un défaut se corrige avant de payer l'essai suivant.
- ``--trial N`` : cet essai seul ; son résultat remplace le sien dans le rapport.

Les appels passent par le suivi d'usage habituel (étiquette ``context/select-context``) ; rien n'est
écrit dans un dialogue. Usage, depuis la racine du dépôt :

    node scripts/getPythonPath.js scripts/llm_probes/context_selector_probe.py
    node scripts/getPythonPath.js scripts/llm_probes/context_selector_probe.py --run
"""
from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass, field
import json
import logging
from pathlib import Path
import sys
from typing import Any, Dict, List, Optional, Sequence, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from constants import ModelNames  # noqa: E402
from services.configuration_service import ConfigurationService  # noqa: E402
from services.element_repository import ElementRepository  # noqa: E402
from services.gdd_loader import GDDLoader  # noqa: E402
from services.gdd_system_pages import GddSystemPagesReader  # noqa: E402
from services.gdd_tools_provider import GDDToolsProvider, resolve_type  # noqa: E402
from services.llm_call_provenance import capture_llm_calls  # noqa: E402
from services.llm_pricing_service import LLMPricingService  # noqa: E402
from services.rlm_context_selector import RLMContextSelector, create_selection_client  # noqa: E402

DEFAULT_MAX_USD = 0.15
DEFAULT_REPORT = REPO_ROOT / "tmp" / "context_selector_probe.json"


@dataclass(frozen=True)
class Trial:
    """Un essai : nom, consigne et fiches imposées."""

    name: str
    instructions: str
    hints: Dict[str, List[str]] = field(default_factory=dict)


TRIALS: Tuple[Trial, ...] = (
    Trial(
        "avec fiches imposées",
        "Uresaïr reçoit L'Éthérée dans la Nef Centrale. Il veut savoir ce qu'elle est venue chercher dans le "
        "Léviathan, sans lui avouer ce qu'il attend d'elle.",
        {"characters": ["Uresaïr", "L'Éthérée"]},
    ),
    Trial(
        "sans fiche imposée",
        "Un marchand du Marché des Obeloi essaie de vendre au joueur un objet d'origine douteuse. La discussion "
        "glisse vers les Éteignoirs et ce qu'ils font aux morts.",
    ),
    Trial(
        "termes système",
        "Voknir teste la loyauté du joueur. Prévois un test de compétence sociale, un effet sur la réputation "
        "auprès de sa communauté et le flag à poser si le joueur accepte sa proposition.",
    ),
)


def load_gdd() -> Tuple[ElementRepository, GddSystemPagesReader]:
    """GDD local : fiches narratives et pages système."""
    return ElementRepository(GDDLoader().load_all()), GddSystemPagesReader()


def dry_run() -> int:
    """Vérifie les essais sans créer de client LLM ; 1 si une fiche imposée manque."""
    repository, pages = load_gdd()
    provider = GDDToolsProvider(repository, pages)
    missing: List[str] = []
    for rank, trial in enumerate(TRIALS, start=1):
        print(f"\nEssai {rank} · {trial.name}\n  {trial.instructions}")
        for raw_type, names in trial.hints.items():
            for name in names:
                found = provider.find(resolve_type(raw_type) or "", name)
                print(f"  imposée : {name} -> {[entry.id for entry in found] or 'INTROUVABLE'}")
                missing += [] if found else [name]
    ceiling = LLMPricingService().calculate_cost(
        model_name=ModelNames.ECONOMY,
        prompt_tokens=0,
        completion_tokens=RLMContextSelector.MAX_EXPLORATION_TOKENS * len(TRIALS),
    )
    print(
        f"\nÀ blanc : aucun appel LLM. Modèle {ModelNames.ECONOMY}, {RLMContextSelector.MAX_EXPLORATION_TOKENS} "
        f"tokens au plus par essai, coût maximal théorique {ceiling:.2f} $ (tout en sortie)."
    )
    return 1 if missing else 0


async def run(max_usd: float, report: Path, only: Optional[int] = None) -> int:
    """Lance les essais facturés (ou le seul ``only``) et écrit leur résultat complet dans ``report``."""
    from dotenv import find_dotenv, load_dotenv

    from api.llm_usage_factory import create_llm_usage_service

    load_dotenv(find_dotenv(), override=False)
    repository, pages = load_gdd()
    usage = create_llm_usage_service()
    results: Dict[str, Dict[str, Any]] = {}
    if only is not None and report.is_file():
        results = json.loads(report.read_text(encoding="utf-8"))
    spent = 0.0
    for rank, trial in enumerate(TRIALS, start=1):
        if only not in (None, rank):
            continue
        if spent >= max_usd:
            print(f"\nPlafond de {max_usd} $ atteint : essai {rank} non lancé.")
            break
        client = create_selection_client(ConfigurationService(), usage, f"context-selector-probe-{rank}")
        try:
            with capture_llm_calls() as calls:
                result = await RLMContextSelector(repository, client, pages).select_context(
                    trial.instructions, hints=trial.hints
                )
        finally:
            await client.close()
        cost = sum(record.estimated_cost for record in usage.repository.get_by_call_ids(calls).values())
        spent += cost
        results[trial.name] = {"cost_usd": cost, **result.model_dump()}
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")
        _print_result(rank, trial, cost, results[trial.name])
        if result.trace.fallback_reason:
            print("\nRepli : série arrêtée.")
            break
    print(f"\nCoût total : {spent:.4f} $. Détail : {report}")
    return 0


def _print_result(rank: int, trial: Trial, cost: float, result: Dict[str, Any]) -> None:
    """Résumé lisible d'un essai."""
    trace = result["trace"]
    print(f"\n=== Essai {rank} · {trial.name}\n{trial.instructions}")
    print(
        f"{trace['turns']} tours, {len(trace['tool_calls'])} appels, {trace['exploration_tokens']} tokens, "
        f"{cost:.4f} $, {trace['duration_ms'] / 1000:.1f} s ; contexte ≈ {trace['estimated_tokens']} tokens "
        f"(+{trace['over_target_tokens']} au-delà de la cible)"
    )
    if trace["fallback_reason"]:
        print(f"REPLI {trace['fallback_reason']} : {trace['fallback_detail']}")
    for call in trace["tool_calls"]:
        outcome = f"{call['result_chars']} car." if call["ok"] else f"ERREUR {call['error']}"
        print(f"  t{call['turn']} {call['tool']} {call['arguments']} -> {outcome}, {call['duration_ms']} ms")
    for kind, group in result["selected_elements"].items():
        for name, element in group.items():
            filters: Dict[str, Any] = element["section_filters"] or {}
            why = element["justification"]
            print(f"  [{kind}] {name} · {element['mode']} · {why['reason']} : {why['proof']}")
            if filters:
                print(f"      garde {filters['include']} retire {filters['exclude']} ({filters['reason']})")
    for decision in trace["decisions"]:
        if decision["action"] != "kept":
            print(f"  {decision['action']} : {decision['element']} — {decision['detail']}")


def main(argv: Optional[Sequence[str]] = None) -> int:
    """Point d'entrée : à blanc par défaut."""
    parser = argparse.ArgumentParser(description="Les 3 essais réels du sélecteur de contexte (story 15.1).")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="Vérification seule, aucun appel LLM (défaut).")
    mode.add_argument("--run", action="store_true", help="Trois explorations réelles et facturées.")
    parser.add_argument("--max-usd", type=float, default=DEFAULT_MAX_USD, help="Plafond du coût cumulé ($).")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="Résultat complet en JSON.")
    parser.add_argument("--trial", type=int, choices=range(1, len(TRIALS) + 1), help="Cet essai seul.")
    args = parser.parse_args(argv)
    return asyncio.run(run(args.max_usd, args.report, args.trial)) if args.run else dry_run()


if __name__ == "__main__":
    # La console Windows (cp1252) ne sait pas écrire « ≈ ».
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    logging.basicConfig(level=logging.WARNING)
    raise SystemExit(main())
