"""Rôles PJ/PNJ et enrichissement du contexte GDD pour la génération de dialogues."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Iterable, List, Optional, Sequence, Tuple

from constants import PlayableCharacters
from models.context_selection import ContextSelection
from services.gdd_relation_resolver import resolve_scene_location_labels
from utils.text_folding import comparable_name

PLAYABLE_CHARACTERS: Tuple[str, ...] = PlayableCharacters.NAMES
NPC_FORBIDDEN_NAMES: Tuple[str, ...] = (PlayableCharacters.ETHEEREE,)
DEFAULT_PLAYER_CHARACTER: str = PlayableCharacters.DEFAULT_PLAYER
UNNAMED_NPC: str = "PNJ"
"""Interlocuteur quand personne ne peut l'être : aucune fiche ne lui correspond."""


def normalize_character_name(name: str) -> str:
    """Clé de comparaison d'un nom de personnage ou de lieu."""
    return comparable_name(name)


def is_playable_character(name: Optional[str]) -> bool:
    """Indique si le nom correspond à un PJ jouable Alteir."""
    if not name or not str(name).strip():
        return False
    key = normalize_character_name(str(name))
    return any(normalize_character_name(p) == key for p in PLAYABLE_CHARACTERS)


def is_forbidden_npc(name: Optional[str]) -> bool:
    """L'Éthérée ne peut jamais être PNJ (speaker des répliques)."""
    if not name:
        return False
    key = normalize_character_name(str(name))
    return any(normalize_character_name(f) == key for f in NPC_FORBIDDEN_NAMES)


def is_valid_npc(name: Optional[str], player_character_id: str) -> bool:
    """PNJ valide : autre PJ (≠ PJ sélectionné, jamais l'Éthérée) ou tout autre personnage."""
    if not name or not str(name).strip():
        return False
    if is_forbidden_npc(name):
        return False
    if normalize_character_name(str(name)) == normalize_character_name(player_character_id):
        return False
    return True


def resolve_canonical_name_from_catalog(name: Optional[str], catalog: Sequence[str]) -> str:
    """Retourne le nom GDD canonique correspondant (comparaison insensible aux accents)."""
    if not name or not str(name).strip() or not catalog:
        return str(name).strip() if name else ""
    key = normalize_character_name(str(name))
    for candidate in catalog:
        if normalize_character_name(candidate) == key:
            return candidate
    return str(name).strip()


def split_scene_place(
    scene_location: Optional[Dict[str, Any]],
    context_builder: Any,
) -> Optional[Dict[str, Any]]:
    """Range le lieu d'une fiche de scène en région + sous-lieu (story 20.27 lot C).

    La fiche porte un seul lieu (``{"lieu": X}``). Quand X est un sous-lieu d'une région de
    scène du GDD, la génération reçoit ``{"lieu": région, "sous_lieu": X}``, comme la page
    Générer avec ses deux sélecteurs. Un ``sous_lieu`` déjà posé, une région ou un lieu
    inconnu restent tels quels ; la première région qui contient X l'emporte.

    Args:
        scene_location: ``scene_location`` de la sélection (peut être absent).
        context_builder: ContextBuilder (régions et sous-lieux de scène), ``None`` = inchangé.

    Returns:
        Le lieu rangé, ou ``scene_location`` inchangé.
    """
    if not isinstance(scene_location, dict) or context_builder is None:
        return scene_location
    place = scene_location.get("lieu")
    if scene_location.get("sous_lieu") or not isinstance(place, str) or not place.strip():
        return scene_location
    key = normalize_character_name(place)
    regions = context_builder.get_scene_region_names() or []
    if any(normalize_character_name(region) == key for region in regions):
        return scene_location
    for region in regions:
        for name in context_builder.get_scene_sub_location_names(region) or []:
            if normalize_character_name(name) == key:
                return {**scene_location, "lieu": region, "sous_lieu": name}
    return scene_location


def infer_parent_location_for_scene(
    sous_lieu: str,
    npc_speaker_id: str,
    context_builder: Any,
) -> Optional[str]:
    """Infère le lieu parent GDD à partir du sous-lieu ou de la fiche PNJ.

    Args:
        sous_lieu: Sous-lieu narratif (ex. atelier).
        npc_speaker_id: PNJ de la scène.
        context_builder: ContextBuilder pour lire fiches et lieux.

    Returns:
        Nom canonique du lieu parent, ou None.
    """
    location_names = context_builder.get_locations_names()
    sub_key = normalize_character_name(sous_lieu)
    for loc_name in location_names:
        if normalize_character_name(loc_name) == sub_key:
            return loc_name

    npc_data = context_builder.get_character_details_by_name(npc_speaker_id)
    if isinstance(npc_data, dict):
        sections = npc_data.get("sections") or {}
        haystack = " ".join(
            str(sections.get(key) or "")
            for key in ("contexte", "rencontre_initiale", "re_sume__de_la_fiche")
        )
        for loc_name in sorted(location_names, key=len, reverse=True):
            if loc_name in haystack:
                return loc_name
    return None


def order_scene_character_names(
    names: Iterable[str],
    dramatis: SceneDramatis,
) -> List[str]:
    """Ordonne les personnages : PNJ speaker d'abord, PJ ensuite, puis le reste (alpha).

    Garantit que la troncature « tête de contexte » conserve la fiche du speaker.
    """
    remaining = list(dict.fromkeys(n for n in names if n))
    ordered: List[str] = []
    for priority in (dramatis.npc_speaker_id, dramatis.player_character_id):
        if priority and priority in remaining:
            ordered.append(priority)
            remaining.remove(priority)
    ordered.extend(sorted(remaining))
    return ordered


def other_playable_characters(player_character_id: str) -> List[str]:
    """Autres PJ jouables utilisables comme PNJ interlocuteur."""
    player_key = normalize_character_name(player_character_id)
    return [
        name
        for name in PLAYABLE_CHARACTERS
        if normalize_character_name(name) != player_key and not is_forbidden_npc(name)
    ]


@dataclass(frozen=True)
class SceneDramatis:
    """Distribution PJ (choix) / PNJ (speaker des répliiques)."""

    player_character_id: str
    npc_speaker_id: str


def _protagonists_from_context(context: Optional[Dict[str, Any]]) -> Tuple[Optional[str], Optional[str]]:
    if not context:
        return None, None
    raw = context.get("scene_protagonists") or context.get("_scene_protagonists")
    if not isinstance(raw, dict):
        return None, None
    personnage_a = raw.get("personnage_a")
    personnage_b = raw.get("personnage_b")
    a = str(personnage_a).strip() if isinstance(personnage_a, str) and personnage_a.strip() else None
    b = str(personnage_b).strip() if isinstance(personnage_b, str) and personnage_b.strip() else None
    return a, b


def resolve_scene_dramatis(
    *,
    player_character_id: Optional[str] = None,
    npc_speaker_id: Optional[str] = None,
    context_selections: Optional[Dict[str, Any]] = None,
    character_catalog: Optional[Sequence[str]] = None,
) -> SceneDramatis:
    """Résout PJ et PNJ à partir des champs explicites ou scene_protagonists."""
    prot_a, prot_b = _protagonists_from_context(context_selections)
    player = player_character_id or prot_a
    npc = npc_speaker_id or prot_b

    if character_catalog:
        if player:
            player = resolve_canonical_name_from_catalog(player, character_catalog)
        if npc:
            npc = resolve_canonical_name_from_catalog(npc, character_catalog)

    if not player or not is_playable_character(player):
        player = DEFAULT_PLAYER_CHARACTER
        if character_catalog:
            player = resolve_canonical_name_from_catalog(player, character_catalog)

    if not npc or not is_valid_npc(npc, player):
        candidates: List[str] = []
        candidates.extend(other_playable_characters(player))
        if context_selections:
            for name in context_selections.get("characters") or []:
                if isinstance(name, str) and is_valid_npc(name, player):
                    candidates.append(name)
            for name in context_selections.get("characters_full") or []:
                if isinstance(name, str) and is_valid_npc(name, player):
                    candidates.append(name)
        if character_catalog:
            candidates = [
                resolve_canonical_name_from_catalog(name, character_catalog)
                for name in candidates
            ]
        npc = candidates[0] if candidates else UNNAMED_NPC
    elif character_catalog:
        npc = resolve_canonical_name_from_catalog(npc, character_catalog)

    return SceneDramatis(player_character_id=player, npc_speaker_id=npc)


def context_has_location(context: Any) -> bool:
    """Vérifie qu'au moins un lieu est présent dans la sélection."""
    if context is None:
        return False
    if hasattr(context, "locations_full"):
        if (context.locations_full or []) or (context.locations_excerpt or []):
            return True
        scene_loc = getattr(context, "scene_location", None)
        if isinstance(scene_loc, dict) and any(scene_loc.values()):
            return True
        return False
    if isinstance(context, dict):
        if context.get("locations") or context.get("locations_full") or context.get("locations_excerpt"):
            return True
        scene_loc = context.get("scene_location") or context.get("_scene_location")
        if isinstance(scene_loc, dict) and any(v for v in scene_loc.values() if v):
            return True
    return False


def enrich_context_selections_for_scene(
    context: ContextSelection | Dict[str, Any],
    dramatis: SceneDramatis,
    *,
    context_builder: Any = None,
) -> ContextSelection:
    """Injecte PJ/PNJ/lieu dans une copie du contexte ; aucun personnage que la scène ne nomme pas.

    Une scène qui porte une recherche (``gdd_search``) reçoit la région de son lieu dans toutes les
    générations, ouverture comprise.
    """
    data = ContextSelection.model_validate(context).model_copy(deep=True)
    if data.gdd_search is not None and data.gdd_search.searched:
        data = ContextSelection.model_validate(place_scene_selections(data.model_dump(), context_builder))
    data.scene_protagonists = {
        "personnage_a": dramatis.player_character_id,
        "personnage_b": dramatis.npc_speaker_id,
    }
    _add_cast(data, dramatis)
    if data.scene_location:
        _add_scene_place(data, data.scene_location, dramatis.npc_speaker_id, context_builder)
    return data


def _add_cast(data: ContextSelection, dramatis: SceneDramatis) -> None:
    """Met le PNJ en fiche complète et le PJ en extrait, quel que soit le mode choisi par l'auteur.

    La voix et le registre du PNJ sont indispensables à l'incarnation ; du PJ, le résumé et les champs
    de voix suffisent et libèrent le budget.
    """
    full = set(data.characters_full)
    excerpt = set(data.characters_excerpt)
    if dramatis.npc_speaker_id != UNNAMED_NPC:
        excerpt.discard(dramatis.npc_speaker_id)
        full.add(dramatis.npc_speaker_id)
    full.discard(dramatis.player_character_id)
    excerpt.add(dramatis.player_character_id)
    data.characters_full = order_scene_character_names(full, dramatis)
    data.characters_excerpt = order_scene_character_names(excerpt, dramatis)


def _add_scene_place(
    data: ContextSelection, scene_location: Dict[str, Any], npc_speaker_id: str, context_builder: Any
) -> None:
    """Nomme le lieu comme le GDD et met ses fiches en entier, sauf celles que l'auteur a déjà choisies.

    Sans GDD, seul le plus précis de ``sous_lieu`` et ``lieu`` est ajouté.
    """
    place = dict(scene_location)
    catalog: Sequence[str] = context_builder.get_locations_names() if context_builder else ()
    if catalog:
        place.update(resolve_scene_location_labels(place, context_builder.locations))
        region = _scene_region(place, npc_speaker_id, context_builder, catalog)
        if region:
            place["lieu"] = region
            if not _is_chosen_place(data, region):
                data.locations_full = [*data.locations_full, region]
    data.scene_location = place

    name = place.get("sous_lieu") or place.get("lieu")
    if not isinstance(name, str) or not name.strip():
        return
    if _is_chosen_place(data, name):
        return
    fiche = resolve_canonical_name_from_catalog(name, catalog) if catalog else name
    if not catalog or fiche in catalog:
        data.locations_full = [*data.locations_full, fiche]


def _is_chosen_place(data: ContextSelection, name: str) -> bool:
    """Vrai si la fiche du lieu est déjà dans la sélection, en entier ou en extrait, accents et casse ignorés."""
    key = normalize_character_name(name)
    return any(normalize_character_name(chosen) == key for chosen in [*data.locations_full, *data.locations_excerpt])


def _scene_region(
    place: Dict[str, Any], npc_speaker_id: str, context_builder: Any, catalog: Sequence[str]
) -> Optional[str]:
    """Lieu de la scène sous son nom du GDD, ou déduit du sous-lieu et du PNJ quand il manque."""
    lieu, sous_lieu = (str(place.get(key) or "").strip() for key in ("lieu", "sous_lieu"))
    if lieu:
        return resolve_canonical_name_from_catalog(lieu, catalog)
    if sous_lieu:
        return infer_parent_location_for_scene(sous_lieu, npc_speaker_id, context_builder)
    return None


def _with_region_excerpt(context_selections: Dict[str, Any], region: str) -> Dict[str, Any]:
    """Ajoute la région du lieu en extrait, si sa fiche n'est pas déjà dans la sélection.

    Avec un contexte GDD, le prompt ne nomme le lieu que par ses fiches : sans elle, la région
    rangée par :func:`split_scene_place` ne servirait qu'à l'empreinte du contexte.
    """
    full = context_selections.get("locations_full") or []
    excerpt = context_selections.get("locations_excerpt") or []
    key = normalize_character_name(region)
    if any(normalize_character_name(str(name)) == key for name in [*full, *excerpt]):
        return context_selections
    placed = {**context_selections, "locations_excerpt": [*excerpt, region]}
    if isinstance(placed.get("gdd_search"), dict):
        placed["gdd_search"] = {**placed["gdd_search"], "added_region": region}
    return placed


def place_scene_selections(context_selections: Dict[str, Any], context_builder: Any) -> Dict[str, Any]:
    """Range le lieu de la fiche en région + sous-lieu et met la région en extrait.

    Commun aux générations du graphe et à expand-tree (story 20.27 lot C).

    Args:
        context_selections: Sélections de contexte (dict) de la requête.
        context_builder: Builder GDD, pour reconnaître régions et sous-lieux.

    Returns:
        Les sélections, inchangées si le lieu n'a rien à ranger.
    """
    place = split_scene_place(context_selections.get("scene_location"), context_builder)
    if place is None or place is context_selections.get("scene_location"):
        return context_selections
    return _with_region_excerpt({**context_selections, "scene_location": place}, place["lieu"])

