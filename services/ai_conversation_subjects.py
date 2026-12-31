"""Sujets de conversation « Demander » (story 20.22) : ``gdd_query`` et ``ui_help``.

Deux résolveurs du contrat ``ai_conversation_contract`` :

- ``gdd_query`` : une question sur le monde du jeu. Les fiches que la question désigne
  (``GddFichesService.find_for_question``) partent en extraits numérotés, dans un budget de
  tokens fixe partagé entre elles ; le texte envoyé est celui de l'écran Fiches.
- ``ui_help`` : une question sur l'outil. Seuls les guides de la liste blanche
  (``docs/guides/auteur/``, ``services/help_guides.py``) partent, découpés en sections, avec la
  description de l'écran ouvert lue dans le guide ``ecrans`` et les raccourcis de cet écran
  envoyés par le front (bornés). Jamais de code, de secrets ni d'autres documents.

Le modèle n'a aucun outil : la graine est figée à la création, une question suivante repart
des mêmes extraits. Sa réponse finit par ``SOURCES : 1, 3`` ; ``split_cited_sources`` retire
cette ligne et rend les sources citées connues de la graine (jamais une source inventée).

Écart au plan : les extraits GDD ne passent pas par ``ContextBuilder`` mais par le texte de
l'écran Fiches : une source citée doit ouvrir le texte même que le modèle a lu.
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any, Callable, Dict, List, Mapping, Sequence

from services.ai_conversation_contract import ConversationSeed, InvalidSubjectError
from services.gdd_fiches_service import GddFichesService, question_words
from utils.text_folding import fold_search_text
from services.help_guides import (
    SCREEN_SECTIONS,
    SCREENS_GUIDE_ID,
    Guide,
    GuideSection,
    plain_guide_text,
    read_all_guides,
    screen_section,
)

GDD_QUERY_SUBJECT_KIND = "gdd_query"
UI_HELP_SUBJECT_KIND = "ui_help"

MAX_QUESTION_LENGTH = 4000
MAX_SHORTCUTS = 80
MAX_SHORTCUT_LENGTH = 160
GDD_QUERY_MAX_FICHES = 5
# Budgets des extraits, en tokens (4 caractères par token, comme l'estimation des tours).
GDD_QUERY_EXCERPT_TOKENS = 6000
# Tous les guides livrés doivent y tenir (`test_shipped_guides_all_reach_the_model`) : une section
# qui n'y tient pas serait écartée sans que rien ne le dise.
UI_HELP_GUIDE_TOKENS = 14000
_CHARS_PER_TOKEN = 4
_TITLE_MAX_LENGTH = 120
_ELLIPSIS = "…"

SOURCE_KIND_FICHE = "fiche"
SOURCE_KIND_GUIDE = "guide"

SCREEN_LABELS: Dict[str, str] = {
    "scene.script": "Scène — vue Script",
    "scene.graphe": "Scène — vue Graphe",
    "scene.jouer": "Scène — vue Jouer",
    "accueil": "Accueil",
    "fiches": "Fiches du GDD",
    "reglages": "Réglages",
    "profils": "Profils d'auteur",
    "usage": "Usage et coûts",
    "administration": "Administration",
    "aide": "Aide",
}

_SOURCES_LINE_RE = re.compile(r"^\s*[*_`]*\s*sources?\s*[*_`]*\s*:\s*(.*?)\s*[*_`]*\s*$", re.IGNORECASE)
_NUMBER_RE = re.compile(r"\d+")

_SOURCES_RULE = (
    "Ne mets pas les numéros des extraits dans le texte. Termine ta réponse par une dernière "
    "ligne exactement de la forme « SOURCES : 1, 3 » qui liste les numéros des extraits sur "
    "lesquels tu t'appuies ; si aucun ne sert, écris « SOURCES : aucune »."
)

GDD_QUERY_INSTRUCTIONS = (
    "Tu aides l'auteur d'un jeu de rôle à retrouver ce que dit son GDD (le document de "
    "conception du jeu). Réponds en français, en texte libre, sans JSON ni titres, à partir des "
    "seuls extraits de fiches fournis dans la note de l'application : ce sont les seules "
    "informations dont tu disposes. N'invente rien et ne complète pas avec ce que tu crois "
    "savoir : si les extraits ne répondent pas, ou seulement en partie, dis-le clairement et "
    "dis ce qui manque. " + _SOURCES_RULE
)

UI_HELP_INSTRUCTIONS = (
    "Tu aides l'auteur à se servir de l'application d'écriture de dialogues dans laquelle il "
    "travaille. Réponds en français, brièvement, en texte libre, avec des étapes concrètes qui "
    "reprennent les libellés et les raccourcis tels qu'ils apparaissent, à partir des seuls "
    "guides fournis dans la note de l'application, de la description de l'écran ouvert et de "
    "ses raccourcis. N'invente aucun bouton, menu ni raccourci : si les guides ne disent pas "
    "comment faire, dis-le. Tu ne lis ni ne modifies le code, et tu n'exécutes rien. "
    + _SOURCES_RULE
)


# ---------------------------------------------------------------------------
# Outils communs
# ---------------------------------------------------------------------------


def _question(subject: Mapping[str, Any]) -> str:
    """Question du sujet, sans espaces superflus ; vide ou trop longue : refusée."""
    question = " ".join(str(subject.get("question") or "").split())
    if not question:
        raise InvalidSubjectError("La question est vide.")
    if len(question) > MAX_QUESTION_LENGTH:
        raise InvalidSubjectError("La question est trop longue.")
    return question


def _question_hash(question: str) -> str:
    """Empreinte courte d'une question (clé de sujet stable, sans le texte)."""
    folded = fold_search_text(question)
    return hashlib.sha1(folded.encode("utf-8")).hexdigest()[:16]


def _title(question: str) -> str:
    """Titre de la conversation : la question, bornée."""
    if len(question) <= _TITLE_MAX_LENGTH:
        return question
    return question[: _TITLE_MAX_LENGTH - 1].rstrip() + _ELLIPSIS


def share_budget(lengths: Sequence[int], total: int) -> List[int]:
    """Partage max-min d'un budget : les textes courts entiers, le reste également aux longs.

    Args:
        lengths: Longueur de chaque texte (caractères).
        total: Budget total (caractères).

    Returns:
        La part de chaque texte, dans l'ordre reçu (somme ≤ ``total``).
    """
    shares = [0] * len(lengths)
    remaining = max(0, total)
    order = sorted(range(len(lengths)), key=lambda i: lengths[i])
    for rank, index in enumerate(order):
        fair = remaining // (len(order) - rank)
        shares[index] = min(lengths[index], fair)
        remaining -= shares[index]
    return shares


def _clip(text: str, limit: int) -> str:
    """Texte coupé à ``limit`` caractères, par la fin, marqué d'une ellipse."""
    if len(text) <= limit:
        return text
    if limit <= len(_ELLIPSIS):
        return ""
    return text[: limit - len(_ELLIPSIS)].rstrip() + _ELLIPSIS


def split_cited_sources(answer: str, sources: Sequence[Mapping[str, Any]]) -> tuple[str, List[Dict[str, Any]]]:
    """Retire la ligne ``SOURCES : …`` d'une réponse et rend les sources citées connues.

    Seule la dernière ligne non vide compte. Un numéro absent de ``sources`` est ignoré : une
    source n'est jamais inventée. Sans ligne exploitable, la réponse est rendue telle quelle et
    aucune source.

    Args:
        answer: Réponse du modèle.
        sources: Sources numérotées de la graine (``key`` = numéro en texte).

    Returns:
        ``(réponse sans la ligne, sources citées dans l'ordre de la ligne)``.
    """
    lines = answer.rstrip().split("\n")
    while lines and not lines[-1].strip():
        lines.pop()
    if not lines:
        return answer, []
    match = _SOURCES_LINE_RE.match(lines[-1])
    if match is None:
        return answer, []
    known = {str(source.get("key")): source for source in sources}
    cited: List[Dict[str, Any]] = []
    for number in _NUMBER_RE.findall(match.group(1)):
        source = known.get(str(int(number)))
        if source is not None and source not in cited:
            cited.append(dict(source))
    return "\n".join(lines[:-1]).rstrip(), cited


# ---------------------------------------------------------------------------
# Sujet « gdd_query »
# ---------------------------------------------------------------------------


GddFichesServiceFactory = Callable[[], GddFichesService]


def gdd_fiches_reader(gdd_root: Callable[[], Path]) -> GddFichesServiceFactory:
    """Fabrique du service Fiches en lecture seule (aucun usage de scène calculé)."""

    def build() -> GddFichesService:
        """Service de lecture seule du GDD courant (aucun dialogue listé)."""
        return GddFichesService(gdd_root=gdd_root(), dialogues_dir=None, can_list=lambda _id, _path: False)

    return build


class GddQuerySubjectResolver:
    """Sujet ``gdd_query`` : une question sur le GDD, avec les extraits des fiches trouvées."""

    kind = GDD_QUERY_SUBJECT_KIND

    def __init__(
        self,
        fiches_service: GddFichesServiceFactory,
        *,
        max_fiches: int = GDD_QUERY_MAX_FICHES,
        budget_tokens: int = GDD_QUERY_EXCERPT_TOKENS,
    ) -> None:
        """Injecte la lecture des fiches et les bornes de l'extrait.

        Args:
            fiches_service: Fabrique du service Fiches (dossier GDD lu à chaque appel).
            max_fiches: Nombre maximal de fiches envoyées.
            budget_tokens: Budget total des extraits, partagé entre les fiches.
        """
        self._fiches = fiches_service
        self._max_fiches = max_fiches
        self._budget_chars = budget_tokens * _CHARS_PER_TOKEN

    def check_access(self, subject: Mapping[str, Any], current_user: Mapping[str, object]) -> None:
        """Rien à vérifier au-delà du compte non invité (le GDD se lit par tous)."""
        _question(subject)

    def resolve(self, subject: Mapping[str, Any], current_user: Mapping[str, object]) -> ConversationSeed:
        """Graine : fiches trouvées, extraits numérotés dans le budget, consigne de citation."""
        question = _question(subject)
        service = self._fiches()
        found = service.find_for_question(question, self._max_fiches)
        extracts = service.fiche_extracts((f["category"], f["id"]) for f in found)
        fiches = [f for f in found if (f["category"], f["id"]) in extracts]
        texts = [extracts[(f["category"], f["id"])] for f in fiches]
        shares = share_budget([len(t) for t in texts], self._budget_chars)

        sources: List[Dict[str, Any]] = []
        blocks: List[str] = []
        for number, (fiche, text, share) in enumerate(zip(fiches, texts, shares), start=1):
            sources.append(
                {
                    "key": str(number),
                    "kind": SOURCE_KIND_FICHE,
                    "name": fiche["name"],
                    "category": fiche["category"],
                    "category_label": fiche["category_label"],
                    "entry_id": fiche["id"],
                }
            )
            blocks.append(f"[{number}] {fiche['name']} — {fiche['category_label']}\n{_clip(text, share)}")

        if blocks:
            note = (
                "[Note de l'application] Question au GDD. Extraits des fiches trouvées pour la "
                f"question de l'auteur ({len(blocks)} fiche{'s' if len(blocks) > 1 else ''}), "
                "numérotés :\n\n" + "\n\n".join(blocks)
            )
        else:
            note = (
                "[Note de l'application] Question au GDD. Aucune fiche du GDD ne correspond à la "
                "question de l'auteur : dis-lui que tu ne trouves rien dans les fiches, sans "
                "compléter de toi-même, et termine par « SOURCES : aucune »."
            )
        return ConversationSeed(
            subject={"kind": self.kind, "question": question},
            subject_key=f"{self.kind}:{_question_hash(question)}",
            title=_title(question),
            instructions=GDD_QUERY_INSTRUCTIONS,
            context_messages=[{"role": "user", "content": note}],
            generation={"sources": sources, "found_count": len(sources)},
        )


# ---------------------------------------------------------------------------
# Sujet « ui_help »
# ---------------------------------------------------------------------------


def _screen(subject: Mapping[str, Any]) -> str:
    """Écran annoncé par le front ; un écran hors de la liste fermée est refusé."""
    screen = str(subject.get("screen") or "")
    if screen not in SCREEN_SECTIONS:
        raise InvalidSubjectError(f"Écran inconnu : {screen!r}")
    return screen


def _shortcuts(subject: Mapping[str, Any]) -> List[str]:
    """Raccourcis envoyés par le front : textes courts, en nombre borné."""
    raw = subject.get("shortcuts") or []
    if not isinstance(raw, (list, tuple)):
        raise InvalidSubjectError("Les raccourcis doivent être une liste.")
    if len(raw) > MAX_SHORTCUTS:
        raise InvalidSubjectError("Trop de raccourcis.")
    shortcuts: List[str] = []
    for item in raw:
        text = " ".join(str(item).split())
        if len(text) > MAX_SHORTCUT_LENGTH:
            raise InvalidSubjectError("Raccourci trop long.")
        if text and text not in shortcuts:
            shortcuts.append(text)
    return shortcuts


def _section_score(section: GuideSection, words: Sequence[str]) -> int:
    """Pertinence d'une section pour la question : occurrences des mots porteurs."""
    title = fold_search_text(section.title)
    body = fold_search_text(plain_guide_text(section.text))
    return sum(5 * title.count(word) + body.count(word) for word in words)


class UiHelpSubjectResolver:
    """Sujet ``ui_help`` : une question sur l'outil, avec les guides de la liste blanche."""

    kind = UI_HELP_SUBJECT_KIND

    def __init__(self, guides_dir: Callable[[], Path], *, budget_tokens: int = UI_HELP_GUIDE_TOKENS) -> None:
        """Injecte le dossier des guides (liste blanche) et le budget des extraits.

        Args:
            guides_dir: Dossier ``docs/guides/auteur`` (lu à chaque appel).
            budget_tokens: Budget des sections envoyées (écran compris).
        """
        self._guides_dir = guides_dir
        self._budget_chars = budget_tokens * _CHARS_PER_TOKEN

    def check_access(self, subject: Mapping[str, Any], current_user: Mapping[str, object]) -> None:
        """Rien à vérifier au-delà du compte non invité ; le sujet doit rester valide."""
        _question(subject)
        _screen(subject)
        _shortcuts(subject)

    def resolve(self, subject: Mapping[str, Any], current_user: Mapping[str, object]) -> ConversationSeed:
        """Graine : écran courant, ses raccourcis, puis les sections des guides par pertinence."""
        question = _question(subject)
        screen = _screen(subject)
        shortcuts = _shortcuts(subject)
        guides_dir = self._guides_dir()
        guides = read_all_guides(guides_dir)
        located = screen_section(guides_dir, screen)
        words = question_words(question)

        candidates: List[tuple[int, int, Guide, GuideSection]] = []
        order = 0
        for guide in guides:
            for section in guide.sections:
                order += 1
                if located and guide.id == SCREENS_GUIDE_ID and section.id == located[1].id:
                    continue
                candidates.append((_section_score(section, words), order, guide, section))
        candidates.sort(key=lambda item: (-item[0], item[1]))
        chosen: List[tuple[Guide, GuideSection]] = [located] if located else []
        chosen.extend((guide, section) for _, _, guide, section in candidates)

        sources: List[Dict[str, Any]] = []
        blocks: List[str] = []
        remaining = self._budget_chars
        for guide, section in chosen:
            block_body = plain_guide_text(section.text)
            if len(block_body) > remaining:
                if blocks:
                    continue
                block_body = _clip(block_body, remaining)
            number = len(sources) + 1
            sources.append(
                {
                    "key": str(number),
                    "kind": SOURCE_KIND_GUIDE,
                    "name": section.title,
                    "category_label": guide.title,
                    "guide_id": guide.id,
                    "section_id": section.id,
                }
            )
            blocks.append(f"[{number}] {guide.title} — {section.title}\n{block_body}")
            remaining -= len(block_body)

        screen_label = SCREEN_LABELS[screen]
        parts = [
            "[Note de l'application] Question sur l'outil.",
            f"Écran ouvert : {screen_label}"
            + (" (décrit par l'extrait 1)." if located else "."),
        ]
        if shortcuts:
            parts.append("Raccourcis de cet écran :\n" + "\n".join(f"- {s}" for s in shortcuts))
        parts.append("Extraits des guides, numérotés :\n\n" + "\n\n".join(blocks) if blocks else "Aucun guide disponible.")
        return ConversationSeed(
            subject={"kind": self.kind, "question": question, "screen": screen, "shortcuts": shortcuts},
            subject_key=f"{self.kind}:{screen}:{_question_hash(question)}",
            title=_title(question),
            instructions=UI_HELP_INSTRUCTIONS,
            context_messages=[{"role": "user", "content": "\n\n".join(parts)}],
            generation={
                "sources": sources,
                "found_count": len(sources),
                "screen": screen,
                "screen_label": screen_label,
            },
        )
