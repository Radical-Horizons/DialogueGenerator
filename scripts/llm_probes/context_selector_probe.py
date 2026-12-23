"""Mesure des réglages du sélecteur de contexte (stories 15.1 et 15.3, R1), sur le GDD local.

3 réglages × 4 consignes × 2 passages = 24 explorations de ``gpt-6-luna``. Les réglages se suivent
sur chaque consigne, dans un ordre qui tourne : la charge du service pèse autant sur chacun.

- ``--dry-run`` (défaut) : vérifie le GDD, les fiches imposées et les attendus, affiche l'ordre des
  essais et le coût ; **aucun** client LLM n'est créé.
- ``--run`` : essais **réels et facturés**. Arrêt dur à ``--max-usd`` (0,40 $ au plus) : un essai ne
  part que si son plafond tient dans le reste, et aucun tour ne part une fois le plafond atteint.
  Relancer reprend le rapport : la dépense passée compte, seuls les essais manquants ou invalidés
  partent. Un réglage dont deux essais finissent en repli s'arrête ; une erreur de mémoire du poste
  invalide l'essai sans compter contre lui.
- ``--limit N`` : N essais au plus pour ce lancement.

Trois fichiers : ``--report`` (relevés complets, avec le réglage), ``*.blind.json`` (listes de fiches
mélangées, sans réglage, pour juger le hors sujet) et ``*.key.json`` (à n'ouvrir qu'après jugement).
La console ne montre jamais les fiches choisies. Depuis la racine du dépôt :

    node scripts/getPythonPath.js scripts/llm_probes/context_selector_probe.py
    node scripts/getPythonPath.js scripts/llm_probes/context_selector_probe.py --run --limit 3
"""
from __future__ import annotations

import argparse
import asyncio
from dataclasses import dataclass, field
import json
import logging
from pathlib import Path
import random
import re
import statistics
import sys
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from api.schemas.context import SelectContextRequest  # noqa: E402
from constants import ModelNames  # noqa: E402
from core.context.context_builder import ContextBuilder  # noqa: E402
from core.llm.openai.usage_tracker import OpenAIUsageTracker  # noqa: E402
from services.configuration_service import ConfigurationService  # noqa: E402
from services.gdd_system_pages import GddSystemPagesReader  # noqa: E402
from services.gdd_tools_provider import GDDToolsProvider, ToolInputError, resolve_type  # noqa: E402
from services.llm_pricing_service import LLMPricingService  # noqa: E402
from services.rlm_context_selector import RLMContextSelector, create_selection_client  # noqa: E402
from services.selected_context_service import select_and_render_context  # noqa: E402

HARD_MAX_USD = 0.40
DEFAULT_REPORT = REPO_ROOT / "tmp" / "context_selector_probe.json"
PASSES = 2
MAX_FALLBACKS = 2
_MEMORY_ERRORS = ("MemoryError", "File too large")


@dataclass(frozen=True)
class Setting:
    """Un réglage comparé."""

    name: str
    effort: str
    service_tier: Optional[str] = None


SETTINGS: Tuple[Setting, ...] = (
    Setting("low", "low"),
    Setting("none", "none"),
    Setting("low+fast", "low", "fast"),
)


@dataclass(frozen=True)
class Expected:
    """Une fiche attendue : une de ces catégories, un nom qui correspond."""

    label: str
    types: Tuple[str, ...]
    pattern: str

    def found_in(self, names: Mapping[str, Sequence[str]]) -> bool:
        """Vrai si les fiches choisies, noms par type, contiennent celle-ci."""
        return any(
            re.search(self.pattern, name.replace("’", "'"), re.IGNORECASE)
            for entry_type in self.types
            for name in names.get(entry_type, ())
        )


@dataclass(frozen=True)
class Trial:
    """Une consigne : fiches imposées par l'auteur et fiches attendues, fixées avant les essais."""

    name: str
    instructions: str
    hints: Dict[str, List[str]] = field(default_factory=dict)
    expected: Tuple[Expected, ...] = ()


_WITNESSES = Expected("Témoins des profondeurs", ("communities",), r"^Témoins des profondeurs")
_REPUTATION = Expected("Réputation", ("game_systems",), r"^Réputation$")
_VOKNIR = Expected("Voknir", ("characters",), r"^Voknir\b")

TRIALS: Tuple[Trial, ...] = (
    Trial(
        "avec fiches imposées",
        "Uresaïr reçoit L'Éthérée dans la Nef Centrale. Il veut savoir ce qu'elle est venue chercher dans le "
        "Léviathan, sans lui avouer ce qu'il attend d'elle.",
        {"characters": ["Uresaïr", "L'Éthérée"]},
        (
            Expected("Nef Centrale", ("locations",), r"^Nef Centrale"),
            Expected("Léviathan pétrifié", ("locations",), r"^Léviathan pétrifié"),
        ),
    ),
    Trial(
        "sans fiche imposée",
        "Un marchand du Marché des Obeloi essaie de vendre au joueur un objet d'origine douteuse. La discussion "
        "glisse vers les Éteignoirs et ce qu'ils font aux morts.",
        expected=(
            Expected("Le Marché des Obeloi", ("locations",), r"Marché des Obeloi"),
            Expected("un lieu des Éteignoirs", ("locations",), r"des Éteignoirs"),
        ),
    ),
    Trial(
        "termes système",
        "Voknir teste la loyauté du joueur. Prévois un test de compétence sociale, un effet sur la réputation "
        "auprès de sa communauté et le flag à poser si le joueur accepte sa proposition.",
        expected=(
            _VOKNIR,
            _WITNESSES,
            _REPUTATION,
            Expected(
                "Caractéristiques et Compétences ou Core System",
                ("game_systems", "core_system"),
                r"Caractéristiques et Compétences|Core System",
            ),
            Expected("un Flag_perso_voknir_*", ("flags",), r"^Flag_perso_voknir_"),
        ),
    ),
    Trial(
        "large",
        "Dans les Plis d'ossements, Yul Esh'Maradel confronte Voknir devant Thyra Neth'Kelem au sujet de son "
        "bannissement ; Valkazer Reitar arbitre au nom des Témoins des profondeurs. Prévois un test social par "
        "camp, l'effet sur la réputation et les flags à poser selon l'issue.",
        expected=(
            Expected("Yul", ("characters",), r"^Yul\b"),
            _VOKNIR,
            Expected("Thyra", ("characters",), r"^Thyra\b"),
            Expected("Valkazer", ("characters",), r"^Valkazer\b"),
            Expected("Plis d'ossements", ("locations",), r"^Plis d'ossements"),
            _WITNESSES,
            _REPUTATION,
            Expected("un flag de l'intrigue", ("flags",), r"voknir|_yul_|thyra"),
        ),
    ),
)


@dataclass(frozen=True)
class PlannedTrial:
    """Un essai du plan : passage, consigne et réglage."""

    pass_number: int
    trial: Trial
    setting: Setting

    @property
    def key(self) -> str:
        """Identité de l'essai dans le rapport."""
        return f"{self.pass_number}|{self.trial.name}|{self.setting.name}"


def plan() -> List[PlannedTrial]:
    """Les 24 essais, réglages entrelacés : chacun passe à son tour en premier."""
    planned: List[PlannedTrial] = []
    for number in range(PASSES):
        for rank, trial in enumerate(TRIALS):
            shift = (number * len(TRIALS) + rank) % len(SETTINGS)
            planned += [PlannedTrial(number + 1, trial, s) for s in (*SETTINGS[shift:], *SETTINGS[:shift])]
    return planned


def trial_ceiling(setting: Setting) -> float:
    """Coût d'une exploration qui irait au bout de son plafond : 90 % d'entrée, 10 % de sortie."""
    tokens = RLMContextSelector.MAX_EXPLORATION_TOKENS
    cost = LLMPricingService().calculate_cost(
        model_name=ModelNames.ECONOMY,
        prompt_tokens=tokens - tokens // 10,
        completion_tokens=tokens // 10,
        service_tier=setting.service_tier,
    )
    return float(cost)


class SpendingCapReached(RuntimeError):
    """Le plafond de dépense interdit le tour suivant."""


class CallMeter:
    """Note le palier servi à chaque appel, compte la dépense et l'arrête au plafond."""

    def __init__(self, client: Any, setting: Setting, budget: float) -> None:
        """Branche le compteur sur le client OpenAI d'un essai.

        Args:
            client: Client de la sélection.
            setting: Réglage de l'essai.
            budget: Dépense encore permise ($) ; au-delà, aucun tour ne part.
        """
        self.cost = 0.0
        self.tiers: List[str] = []
        self.unanswered = False
        self.capped = False
        self._setting = setting
        self._budget = budget
        self._pricing = LLMPricingService()
        self._send = client._make_api_call_with_protection
        client._make_api_call_with_protection = self._call

    async def _call(self, params: Dict[str, Any]) -> Any:
        """Un appel de la Responses API, compté au prix du palier servi."""
        if self.cost >= self._budget:
            self.capped = True
            raise SpendingCapReached(f"Plafond de dépense atteint ({self.cost:.4f} $ pour cet essai).")
        try:
            response = await self._send(params)
        except BaseException:
            self.unanswered = True
            raise
        served = str(getattr(response, "service_tier", None) or "inconnu")
        self.tiers.append(served)
        usage = OpenAIUsageTracker.extract_usage_metrics(response)
        cost = self._pricing.calculate_cost(
            model_name=ModelNames.ECONOMY,
            prompt_tokens=usage["prompt_tokens"],
            completion_tokens=usage["completion_tokens"],
            cached_tokens=usage["cached_tokens"],
            cache_write_tokens=usage["cache_write_tokens"],
            service_tier=self._setting.service_tier if served == "inconnu" else served,
        )
        self.cost += float(cost)
        return response


def load_context() -> Tuple[ContextBuilder, GddSystemPagesReader]:
    """GDD local chargé comme par l'API : fiches narratives, relations et pages système."""
    from api.container import ServiceContainer

    container = ServiceContainer()
    return container.get_context_builder(), container.get_gdd_system_pages()


def _provider(builder: ContextBuilder, pages: GddSystemPagesReader) -> GDDToolsProvider:
    """Outils GDD ; construit l'index, que les essais réutilisent sans le compter dans leur durée."""
    if builder._element_repository is None:
        raise RuntimeError("GDD non chargé.")
    return GDDToolsProvider(builder._element_repository, pages)


def dry_run() -> int:
    """Vérifie les essais sans créer de client LLM ; 1 si une fiche imposée manque."""
    builder, pages = load_context()
    provider = _provider(builder, pages)
    missing: List[str] = []
    for rank, trial in enumerate(TRIALS, start=1):
        print(f"\nConsigne {rank} · {trial.name}\n  {trial.instructions}")
        for raw_type, names in trial.hints.items():
            for name in names:
                found = provider.find(resolve_type(raw_type) or "", name)
                print(f"  imposée : {name} -> {[entry.id for entry in found] or 'INTROUVABLE'}")
                missing += [] if found else [name]
        print(f"  attendus : {', '.join(item.label for item in trial.expected)}")
    print("\nOrdre des essais :")
    for number, planned in enumerate(plan(), start=1):
        print(f"  {number:2d}. passage {planned.pass_number} · {planned.trial.name} · {planned.setting.name}")
    ceilings = ", ".join(f"{setting.name} {trial_ceiling(setting):.4f} $" for setting in SETTINGS)
    print(
        f"\nÀ blanc : aucun appel LLM. Modèle {ModelNames.ECONOMY}, {RLMContextSelector.MAX_EXPLORATION_TOKENS} "
        f"tokens au plus par essai. Plafond par essai : {ceilings}. Arrêt dur : {HARD_MAX_USD:.2f} $."
    )
    return 1 if missing else 0


def _names(record: Mapping[str, Any], provider: GDDToolsProvider) -> Dict[str, List[str]]:
    """Vrais noms des fiches choisies, par type : la clé d'un homonyme est son id."""
    names: Dict[str, List[str]] = {}
    for entry_type, group in record["result"]["selected_elements"].items():
        for key, element in group.items():
            try:
                name = provider.resolve(element["id"]).name
            except ToolInputError:
                name = key
            names.setdefault(entry_type, []).append(name)
    return names


def _score(record: Dict[str, Any], provider: GDDToolsProvider) -> None:
    """Note les attendus trouvés et manquants d'un essai valide."""
    names = _names(record, provider)
    expected = next(trial.expected for trial in TRIALS if trial.name == record["trial"])
    record["found"] = [item.label for item in expected if item.found_in(names)]
    record["missing"] = [item.label for item in expected if not item.found_in(names)]


async def run_trial(
    planned: PlannedTrial, builder: ContextBuilder, pages: GddSystemPagesReader, usage: Any, budget: float
) -> Tuple[Dict[str, Any], Optional[BaseException]]:
    """Un essai facturé : son relevé, toujours, et l'erreur qui doit arrêter la série.

    Un essai qui échoue pour une raison étrangère au réglage est invalide, sa dépense gardée ; une
    erreur de mémoire du poste n'arrête pas la série.
    """
    trial, setting = planned.trial, planned.setting
    record: Dict[str, Any] = {
        "pass": planned.pass_number, "trial": trial.name, "setting": setting.name, "invalid": None,
    }
    error: Optional[BaseException] = None
    client = create_selection_client(ConfigurationService(), usage, f"context-selector-probe-{planned.key}")
    if not hasattr(client, "_make_api_call_with_protection"):
        await client.close()
        raise RuntimeError("Pas de client OpenAI (OPENAI_API_KEY absente ?) : essai non lancé.")
    meter = CallMeter(client, setting, budget)
    try:
        try:
            repository = builder._element_repository
            assert repository is not None
            selector = RLMContextSelector(repository, client, pages)
            selector.REASONING_EFFORT, selector.SERVICE_TIER = setting.effort, setting.service_tier
            response = await select_and_render_context(
                SelectContextRequest(user_instructions=trial.instructions, hints=trial.hints), selector, builder, pages
            )
            trace = response.trace
            if meter.capped:
                record["invalid"] = "Plafond de dépense atteint en cours d'essai."
            elif trace.fallback_reason and _is_memory_error(trace.fallback_detail or ""):
                record["invalid"] = trace.fallback_detail
            record |= {
                "duration_s": round(trace.duration_ms / 1000, 1),
                "turns": trace.turns,
                "exploration_tokens": trace.exploration_tokens,
                "context_tokens": trace.context_tokens,
                "fallback": trace.fallback_reason,
                "result": response.model_dump(mode="json", exclude={"context"}),
            }
            _score(record, _provider(builder, pages))
        finally:
            await client.close()
    except BaseException as exc:  # noqa: BLE001 - la dépense s'inscrit quoi qu'il arrive, puis l'erreur repart
        record["invalid"] = f"{type(exc).__name__} : {exc}"
        error = None if _is_memory_error(record["invalid"]) else exc
    # Un tour interrompu est peut-être facturé sans que son usage soit connu : on compte le plafond.
    engaged = max(meter.cost, trial_ceiling(setting)) if meter.unanswered else meter.cost
    return record | {"cost_usd": meter.cost, "engaged_usd": engaged, "served_tiers": meter.tiers}, error


def _is_memory_error(detail: str) -> bool:
    """Vrai pour une erreur de mémoire du poste, étrangère au réglage."""
    return any(mark in detail for mark in _MEMORY_ERRORS)


async def run(max_usd: float, report: Path, limit: Optional[int] = None) -> int:
    """Lance les essais facturés qui manquent au rapport, relevé écrit après chacun."""
    from dotenv import find_dotenv, load_dotenv

    from api.llm_usage_factory import create_llm_usage_service

    load_dotenv(find_dotenv(), override=False)
    records: List[Dict[str, Any]] = json.loads(report.read_text(encoding="utf-8")) if report.is_file() else []
    done = {_record_key(record) for record in records if not record["invalid"]}
    builder, pages = load_context()
    provider = _provider(builder, pages)
    for record in records:
        if not record["invalid"]:
            _score(record, provider)
    usage = create_llm_usage_service()
    launched = 0
    for planned in plan():
        if planned.key in done:
            continue
        if limit is not None and launched >= limit:
            break
        fallbacks = sum(
            1 for r in records if r["setting"] == planned.setting.name and not r["invalid"] and r["fallback"]
        )
        if fallbacks >= MAX_FALLBACKS:
            print(f"{planned.key} : réglage arrêté après {fallbacks} replis.")
            continue
        spent = sum(r["engaged_usd"] for r in records)
        if spent + trial_ceiling(planned.setting) > max_usd:
            print(f"Arrêt dur : {spent:.4f} $ engagés, l'essai suivant pourrait dépasser {max_usd:.2f} $.")
            break
        record, error = await run_trial(planned, builder, pages, usage, max_usd - spent)
        launched += 1
        records.append(record)
        _print_record(planned, record)
        write_reports(report, records, provider)
        if error is not None:
            raise error
    _print_summary(records)
    print(f"\nRelevés : {report}\nÀ juger sans le réglage : {_sibling(report, 'blind')}")
    return 0


def _record_key(record: Dict[str, Any]) -> str:
    """Identité d'un essai relevé, la même que ``PlannedTrial.key``."""
    return f"{record['pass']}|{record['trial']}|{record['setting']}"


def _sibling(report: Path, kind: str) -> Path:
    """Fichier voisin du rapport."""
    return report.with_suffix(f".{kind}.json")


def write_reports(report: Path, records: Sequence[Dict[str, Any]], provider: GDDToolsProvider) -> None:
    """Écrit les relevés, puis les listes anonymes dans un ordre tiré au sort et leur clé à part."""
    report.parent.mkdir(parents=True, exist_ok=True)
    judged = [record for record in records if not record["invalid"]]
    blind: List[Dict[str, Any]] = []
    key: Dict[str, str] = {}
    for number, record in enumerate(random.sample(judged, len(judged)), start=1):
        label = f"L{number:02d}"
        key[label] = _record_key(record)
        blind.append({
            "list": label,
            "instructions": next(trial.instructions for trial in TRIALS if trial.name == record["trial"]),
            "elements": sorted(f"[{kind}] {name}" for kind, names in _names(record, provider).items() for name in names),
        })
    for path, content in ((report, list(records)), (_sibling(report, "blind"), blind), (_sibling(report, "key"), key)):
        path.write_text(json.dumps(content, ensure_ascii=False, indent=2), encoding="utf-8")


def _print_record(planned: PlannedTrial, record: Dict[str, Any]) -> None:
    """Relevé d'un essai, sans les fiches choisies : elles se jugent dans les listes anonymes."""
    if record["invalid"]:
        print(f"{planned.key} : INVALIDE ({record['invalid']}), {record['cost_usd']:.4f} $")
        return
    print(
        f"{planned.key} : {record['duration_s']} s, {record['turns']} tours, {record['exploration_tokens']} tokens, "
        f"{record['cost_usd']:.4f} $, contexte {record['context_tokens']} tokens, repli {record['fallback'] or 'non'}, "
        f"attendus {len(record['found'])}/{len(planned.trial.expected)}, palier {sorted(set(record['served_tiers']))}"
    )


def _print_summary(records: Sequence[Dict[str, Any]]) -> None:
    """Médiane de durée, replis et attendus par réglage."""
    print("\nPar réglage :")
    for setting in SETTINGS:
        valid = [r for r in records if r["setting"] == setting.name and not r["invalid"]]
        if valid:
            print(
                f"  {setting.name} : {len(valid)} essais, durée médiane "
                f"{statistics.median(r['duration_s'] for r in valid):.1f} s, "
                f"{sum(1 for r in valid if r['fallback'])} repli(s), "
                f"attendus {sum(len(r['found']) for r in valid)}/{sum(len(r['found']) + len(r['missing']) for r in valid)}, "
                f"contexte médian {statistics.median(r['context_tokens'] for r in valid):.0f} tokens, "
                f"{sum(r['cost_usd'] for r in valid):.4f} $"
            )
    print(f"Dépense engagée : {sum(r['engaged_usd'] for r in records):.4f} $")


def _budget(raw: str) -> float:
    """Plafond de dépense, jamais au-delà de celui qui a été approuvé."""
    value = float(raw)
    if not 0 < value <= HARD_MAX_USD:
        raise argparse.ArgumentTypeError(f"entre 0 et {HARD_MAX_USD} $")
    return value


def main(argv: Optional[Sequence[str]] = None) -> int:
    """Point d'entrée : à blanc par défaut."""
    parser = argparse.ArgumentParser(description="Mesure des réglages du sélecteur de contexte (story 15.3).")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="Vérification seule, aucun appel LLM (défaut).")
    mode.add_argument("--run", action="store_true", help="Explorations réelles et facturées.")
    parser.add_argument("--max-usd", type=_budget, default=HARD_MAX_USD, help="Plafond de la dépense totale ($).")
    parser.add_argument("--limit", type=int, help="Nombre d'essais au plus pour ce lancement.")
    parser.add_argument("--report", type=Path, default=DEFAULT_REPORT, help="Relevés complets en JSON.")
    args = parser.parse_args(argv)
    return asyncio.run(run(args.max_usd, args.report, args.limit)) if args.run else dry_run()


if __name__ == "__main__":
    # La console Windows (cp1252) ne sait pas écrire tous les noms du GDD.
    sys.stdout.reconfigure(encoding="utf-8")  # type: ignore[union-attr]
    logging.basicConfig(level=logging.WARNING)
    raise SystemExit(main())
