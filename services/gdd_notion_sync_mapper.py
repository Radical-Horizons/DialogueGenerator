"""Transformation Notion → enregistrement GDD minimal (Nom + sections)."""
from __future__ import annotations

import bisect
from typing import Any, Callable, Dict, List, Mapping, MutableSequence, Optional, Sequence, Tuple

from services.gdd_sections_split import (
    normalize_notion_enhanced_markdown_for_section_split,
    split_sections_general_text,
)

# Bases synchronisées comme **tables** : pas d’appel ``get_page_content`` dès le départ ;
# export **compact** ``Nom`` + ``values`` (sections vides). Les autres bases lisent toujours
# le corps de chaque ligne (voir ``gdd_notion_sync_reader``).
NOTION_DATABASE_COMPACT_TABLE_IDS: frozenset[str] = frozenset(
    {
        "22c6e4d2-1b45-8066-b17c-c2af998de0b8",  # Chronologie d'Escelion
        "935bdaad-d395-4cdb-be6b-7f7f9a6789d2",  # Noms
        "2d16e4d2-1b45-8016-ba74-ccb4fbd92b72",  # Vocabulaire Alteir
        "10f87005-d58e-46cc-94dc-580b4be9a5cd",  # Compétences
        "0e4cee6a-0546-456a-b49d-5592f553cc9a",  # Compétences de perso
        "5a3b2abf-221b-40c1-9b2a-98c91e13dfd9",  # Flags
        "75ab57dc-e48c-4172-8cab-d48f45bda04e",  # Inventaires_PNJ
        "09204171-5d4d-40e8-9237-d7bac6a5c1a0",  # Valeurs_de_Flag
    }
)


def extract_page_title(page: Mapping[str, Any]) -> str:
    """Extrait le titre affiché d'une page Notion (API officielle)."""
    props = page.get("properties") or {}
    for _key, prop in props.items():
        if not isinstance(prop, dict):
            continue
        if prop.get("type") == "title":
            title_arr = prop.get("title") or []
            parts = [t.get("plain_text", "") for t in title_arr if isinstance(t, dict)]
            name = "".join(parts).strip()
            if name:
                return name
    return ""


def _plain_from_rich_text(items: Sequence[Mapping[str, Any]]) -> str:
    parts: List[str] = []
    for item in items:
        if not isinstance(item, dict):
            continue
        parts.append(str(item.get("plain_text", "") or ""))
    return "".join(parts).strip()


def _text(value: Any) -> str:
    """Valeur scalaire en texte, vide si absente."""
    return str(value or "").strip()


def _named(value: Any) -> str:
    """Nom d'une option ou d'un statut."""
    return _text(value.get("name")) if isinstance(value, dict) else ""


def _joined(items: Any, key: str) -> str:
    """Champ ``key`` de chaque élément qui le porte, séparés par des virgules."""
    return ", ".join(str(item[key]) for item in items or [] if isinstance(item, dict) and item.get(key))


def _date_text(value: Any) -> str:
    if not isinstance(value, dict):
        return ""
    start = value.get("start", "")
    return f"{start} → {value['end']}" if value.get("end") else str(start or "")


def _formula_text(value: Any) -> str:
    formula = value if isinstance(value, dict) else {}
    results = (formula.get(key) for key in ("string", "number", "boolean", "date"))
    return next((str(result) for result in results if result is not None), "")


def _rollup_text(value: Any) -> str:
    rollup = value if isinstance(value, dict) else {}
    if rollup.get("type") == "array":
        return "; ".join(
            _format_property_value(item) for item in rollup.get("array") or [] if isinstance(item, dict)
        )
    return str(rollup.get("number", rollup.get("date", rollup.get("string", ""))) or "")


def _files_text(value: Any) -> str:
    urls = (
        (file.get(file["type"]) or {}).get("url")
        for file in value or []
        if isinstance(file, dict) and file.get("type") in ("external", "file")
    )
    return ", ".join(str(url) for url in urls if url)


def _unique_id_text(value: Any) -> str:
    if not isinstance(value, dict):
        return ""
    number = value.get("number")
    return f"{value.get('prefix') or ''}{'' if number is None else number}"


_PROPERTY_FORMATTERS: Mapping[str, Callable[[Any], str]] = {
    "title": lambda value: _plain_from_rich_text(value or []),
    "rich_text": lambda value: _plain_from_rich_text(value or []),
    "number": lambda value: "" if value is None else str(value),
    "select": _named,
    "multi_select": lambda value: _joined(value, "name"),
    "status": _named,
    "date": _date_text,
    "checkbox": lambda value: "oui" if value else "non",
    "url": _text,
    "email": _text,
    "phone_number": _text,
    "people": lambda value: _joined(value, "name"),
    "relation": lambda value: _joined(value, "id"),
    "formula": _formula_text,
    "rollup": _rollup_text,
    "files": _files_text,
    "created_time": lambda value: str(value or ""),
    "last_edited_time": lambda value: str(value or ""),
    "created_by": lambda value: str(value["name"]) if isinstance(value, dict) and value.get("name") else "",
    "last_edited_by": lambda value: str(value["name"]) if isinstance(value, dict) and value.get("name") else "",
    "unique_id": _unique_id_text,
}


def _format_property_value(prop: Mapping[str, Any]) -> str:
    """Convertit une propriété Notion API en texte lisible (une ligne ou court bloc)."""
    if not isinstance(prop, dict):
        return ""
    ptype = prop.get("type")
    formatter = _PROPERTY_FORMATTERS.get(ptype) if isinstance(ptype, str) else None
    return formatter(prop.get(ptype)) if formatter else ""


def rich_text_properties_as_markdown_sections(
    properties: Mapping[str, Any],
) -> str:
    """Produit des blocs ``## Nom de colonne`` pour chaque propriété ``rich_text`` non vide.

    Permet de récupérer du narratif stocké dans les colonnes de la base lorsque le corps
    de page Notion n'expose pas d'enfants de blocs (API ``results: []``).

    Args:
        properties: ``page["properties"]`` (API Notion).

    Returns:
        Markdown concaténé, ou chaîne vide.
    """
    parts: List[str] = []
    for key in sorted(properties.keys()):
        prop = properties.get(key)
        if not isinstance(prop, dict) or prop.get("type") != "rich_text":
            continue
        txt = _format_property_value(prop).strip()
        if not txt:
            continue
        parts.append(f"## {key}\n\n{txt}")
    return "\n\n".join(parts)


def markdown_body_to_sync_sections(body_text: str) -> Tuple[Dict[str, str], Dict[str, str]]:
    """Découpe le markdown du corps de page en sections nommées par slug (titres #/##/###).

    Le texte peut inclure des titres ``##`` issus des colonnes ``rich_text`` fusionnées
    par :func:`notion_page_to_gdd_record_merge_body_and_properties`.

    Returns:
        Tuple ``(sections, section_titles)`` avec ``sections[slug] = corps`` et
        ``section_titles[slug] = titre affichable`` (ex. « Préambule », « Caractérisation »).
    """
    body = (body_text or "").strip()
    if not body:
        return {}, {}
    body = normalize_notion_enhanced_markdown_for_section_split(body)
    chunks = split_sections_general_text(body)
    sections: Dict[str, str] = {}
    titles: Dict[str, str] = {}
    for slug, title, chunk_body in chunks:
        sections[slug] = chunk_body
        titles[slug] = title
    return sections, titles


def notion_properties_to_values_flat(properties: Mapping[str, Any]) -> Dict[str, str]:
    """Colonnes Notion (hors titre) → texte plat, une entrée par nom de propriété."""
    values: Dict[str, str] = {}
    for key in sorted(properties.keys()):
        prop = properties.get(key)
        if not isinstance(prop, dict):
            continue
        if prop.get("type") == "title":
            continue
        val = _format_property_value(prop)
        if val:
            values[str(key)] = val
    return values


def notion_query_row_has_properties(page: Mapping[str, Any]) -> bool:
    """True si une ligne ``query_database`` inclut déjà les colonnes (évite ``get_page``)."""
    props = page.get("properties")
    return isinstance(props, dict) and bool(props)


def notion_page_to_compact_row_record(page: Mapping[str, Any]) -> Dict[str, Any]:
    """Construit une ligne de base Notion au format compact (colonnes → ``values``).

    Le titre Notion devient ``Nom`` ; chaque autre propriété non vide devient une entrée
    ``values[nom_colonne]`` (texte plat). Pas de parcours des blocs de page ; les colonnes
    ne sont pas recopiées dans ``sections``.

    Args:
        page: Payload JSON page/ligne retourné par l’API (``get_page``).

    Returns:
        Dict avec ``Nom``, ``values`` et ``sections`` vide.
    """
    title = extract_page_title(page)
    props = page.get("properties") or {}
    values = notion_properties_to_values_flat(props)
    return {
        "Nom": title or "SansTitre",
        "values": values,
        "sections": {},
    }


def notion_page_to_gdd_record_merge_body_and_properties(
    page: Mapping[str, Any], body_text: str
) -> Dict[str, Any]:
    """Enregistrement GDD pour sync base Notion.

    - ``values`` : colonnes (hors titre), texte plat.
    - ``sections`` : corps de page + colonnes ``rich_text`` (titres ``##``), découpé par
      titres markdown (clés = slugs).
    - ``section_titles`` : libellés affichables slug → titre de section.
    """
    title = extract_page_title(page) or "SansTitre"
    props = page.get("properties") or {}
    values = notion_properties_to_values_flat(props)
    props_md = rich_text_properties_as_markdown_sections(props)
    core_body = (body_text or "").strip()
    if props_md:
        core_body = f"{core_body}\n\n{props_md}".strip() if core_body else props_md
    sections, titles = markdown_body_to_sync_sections(core_body)
    out: Dict[str, Any] = {
        "Nom": title,
        "values": values,
        "sections": sections,
    }
    if titles:
        out["section_titles"] = titles
    return out


def _sections_have_text_content(sections: Any) -> bool:
    if not isinstance(sections, dict):
        return False
    for key, val in sections.items():
        if isinstance(val, str) and val.strip():
            return True
        if isinstance(val, dict) and val:
            return True
    return False


def is_record_empty_for_sync(record: Mapping[str, Any]) -> bool:
    """True si l’entité n’a ni nom exploitable ni contenu (à ne pas fusionner dans le GDD).

    Les lignes entièrement vides sont ignorées ; le manifeste peut quand même être
    avancé côté service pour éviter de les retraiter indéfiniment.
    """
    nom = str(record.get("Nom") or "").strip()
    if nom and nom != "SansTitre":
        return False
    vals = record.get("values")
    if isinstance(vals, dict) and any(str(v).strip() for v in vals.values()):
        return False
    if _sections_have_text_content(record.get("sections")):
        return False
    return True


def database_id_is_compact_table_export(database_id_normalized: str) -> bool:
    """True si cette base est exportée uniquement via lignes compactes (sans blocs)."""
    return database_id_normalized in NOTION_DATABASE_COMPACT_TABLE_IDS


def merge_records_by_nom(
    existing: MutableSequence[Dict[str, Any]],
    new_records: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """Fusionne des enregistrements : même page Notion remplace l'enregistrement existant.

    La clé est ``notion_page_id`` quand les deux enregistrements l'ont : deux lignes d'une
    base peuvent porter le même ``Nom`` (« Axes de caractère » : le même axe pour deux PJ)
    et ne doivent pas s'écraser. Repli sur ``Nom`` (première occurrence) quand l'un des
    deux n'a pas d'id — enregistrement écrit avant que l'id ne soit exporté.

    Args:
        existing: Liste actuelle (sera copiée, non mutée destructivement).
        new_records: Nouveaux enregistrements issus de Notion.

    Returns:
        Nouvelle liste fusionnée.
    """
    out: List[Dict[str, Any]] = [dict(x) for x in existing]

    def page_id(item: Dict[str, Any]) -> str:
        """``notion_page_id`` d'un enregistrement, vide s'il n'en a pas."""
        return str(item.get("notion_page_id") or "").strip()

    # Positions par clé, dans l'ordre de la liste : linéaire sur une base de milliers de lignes.
    # Une ligne remplacée peut changer de clé ; son ancienne position reste dans l'index et se
    # saute à la lecture (`first`), sans tout réindexer.
    by_pid: Dict[str, List[int]] = {}
    by_nom: Dict[Any, List[int]] = {}

    def index(i: int) -> None:
        """Inscrit la position ``i`` sous les clés de ``out[i]``, dans l'ordre de la liste."""
        pid, nom = page_id(out[i]), out[i].get("Nom")
        if pid:
            bisect.insort(by_pid.setdefault(pid, []), i)
        if nom:
            bisect.insort(by_nom.setdefault(nom, []), i)

    def first(positions: Optional[List[int]], matches: Callable[[Dict[str, Any]], bool]) -> Optional[int]:
        """Première position encore valide de ``positions``."""
        for i in positions or []:
            if matches(out[i]):
                return i
        return None

    for i in range(len(out)):
        index(i)
    for rec in new_records:
        pid, nom = page_id(rec), rec.get("Nom")
        idx = first(by_pid.get(pid), lambda item: page_id(item) == pid) if pid else None
        if idx is None and nom:
            idx = first(
                by_nom.get(nom),
                lambda item: item.get("Nom") == nom and not (pid and page_id(item)),
            )
        if idx is None:
            out.append(dict(rec))
            index(len(out) - 1)
            continue
        previous = out[idx]
        out[idx] = dict(rec)
        if page_id(previous) != pid or previous.get("Nom") != nom:
            index(idx)
    return out
