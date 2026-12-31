"""Catalogue des flags du jeu : ceux du GDD, complétés par le CSV Unity."""
import csv
import logging
from pathlib import Path
from typing import List, Optional, Dict, Any, Tuple, Union

from services.dialogue_flag_validation import (
    default_counter_bounds,
    infer_semantic_type,
)
from services.gdd_flag_definitions import flag_definitions_from_gdd
from services.gdd_system_pages import FLAGS, GddSystemPagesReader

logger = logging.getLogger(__name__)

class FlagCatalogUnreadableError(ValueError):
    """Le fichier du catalogue est abîmé ; ce qui cloche est au journal."""

    def __init__(self) -> None:
        """Phrase pour l'auteur : les flags de sa scène ne sont pas en cause."""
        super().__init__(
            "Flags non vérifiés : le catalogue du serveur est illisible. Prévenir l'administrateur."
        )


_SCOPE_CONVERSATIONAL_CATEGORIES = frozenset({"Event", "Choice", "Item"})


def _derive_scope(category: str, scope_override: Optional[str]) -> str:
    """Déduit la portée FR89 (conversationnel / mécanique) depuis la catégorie GDD."""
    o = (scope_override or "").strip()
    if o:
        return o
    c = (category or "").strip()
    return "conversationnel" if c in _SCOPE_CONVERSATIONAL_CATEGORIES else "mécanique"


def _parse_optional_numeric(val: Optional[str]) -> Optional[Union[int, float]]:
    """Parse un nombre depuis une cellule CSV optionnelle."""
    if val is None:
        return None
    s = str(val).strip()
    if not s:
        return None
    try:
        return float(s) if "." in s else int(s)
    except ValueError:
        return None


class FlagCatalogService:
    """Flags du GDD et de ``FlagCatalog.csv`` ; à nom égal, la fiche du GDD l'emporte."""

    def __init__(self, csv_path: Optional[Path] = None, gdd_pages: Optional[GddSystemPagesReader] = None):
        """Prépare le catalogue.

        Args:
            csv_path: Fichier partagé avec Unity ; ``None`` = ``data/UnityData/FlagCatalog.csv``.
            gdd_pages: Lecteur des pages système du GDD ; ``None`` = CSV seul.
        """
        if csv_path is None:
            csv_path = Path(__file__).resolve().parent.parent / "data" / "UnityData" / "FlagCatalog.csv"
        self.csv_path = csv_path.resolve()
        self._gdd_pages = gdd_pages
        self._loaded: Optional[Tuple[Any, Optional[int], List[Dict[str, Any]]]] = None

    def _enrich_flag_definition(self, flag_dict: Dict[str, Any]) -> None:
        """Complète ``semanticType``, ``scope``, bornes numériques pour les compteurs."""
        category = str(flag_dict.get("category") or "")
        flag_type = str(flag_dict.get("type") or "bool").strip().lower()
        enum_values = flag_dict.get("enumValues")
        if not isinstance(enum_values, list):
            enum_values = []
            flag_dict["enumValues"] = enum_values
        semantic = infer_semantic_type(flag_type, enum_values)
        flag_dict["semanticType"] = semantic
        so = str(flag_dict.get("scopeOverride") or "").strip()
        flag_dict["scope"] = _derive_scope(category, so or None)
        lo_d, hi_d = default_counter_bounds(flag_type)
        if semantic == "compteur":
            if flag_dict.get("minValue") is None:
                flag_dict["minValue"] = lo_d
            if flag_dict.get("maxValue") is None:
                flag_dict["maxValue"] = hi_d
        else:
            flag_dict["minValue"] = None
            flag_dict["maxValue"] = None
    
    def parse_default_value(self, value_str: str, flag_type: str) -> Union[bool, int, float, str]:
        """Parse une valeur par défaut selon le type du flag.
        
        Args:
            value_str: Valeur en string depuis le CSV.
            flag_type: Type du flag ("bool", "int", "float", "string").
            
        Returns:
            Valeur parsée selon le type (bool, int, float, ou string).
        """
        if not value_str:
            # Valeur par défaut selon le type
            if flag_type == "bool":
                return False
            elif flag_type in ("int", "float"):
                return 0
            else:
                return ""
        
        if flag_type == "bool":
            return value_str.lower() in ("true", "1", "yes")
        elif flag_type == "int":
            try:
                return int(value_str)
            except ValueError:
                logger.warning(f"Impossible de parser '{value_str}' en int, utilisation de 0")
                return 0
        elif flag_type == "float":
            try:
                return float(value_str)
            except ValueError:
                logger.warning(f"Impossible de parser '{value_str}' en float, utilisation de 0.0")
                return 0.0
        else:  # string
            return value_str
    
    def load_definitions(self) -> List[Dict[str, Any]]:
        """Définitions du GDD puis celles que seul le CSV connaît.

        La même liste est rendue tant que ni les fiches ni le CSV ne changent : une synchro Notion
        se voit sans redémarrer.

        Raises:
            ValueError: Si le CSV est mal formaté ou n'a pas les colonnes attendues.
        """
        records = self._gdd_pages.load()[FLAGS] if self._gdd_pages is not None else None
        csv_mtime = self.csv_path.stat().st_mtime_ns if self.csv_path.exists() else None
        loaded = self._loaded
        if loaded is not None and loaded[0] is records and loaded[1] == csv_mtime:
            return loaded[2]

        definitions = flag_definitions_from_gdd(records or ())
        for definition in definitions:
            definition["defaultValueParsed"] = self.parse_default_value(
                definition["defaultValue"], definition["type"]
            )
            self._enrich_flag_definition(definition)
        unity_rows = self._read_csv()
        in_unity = {row["id"] for row in unity_rows}
        in_gdd = {definition["id"] for definition in definitions}
        definitions.extend(row for row in unity_rows if row["id"] not in in_gdd)
        for definition in definitions:
            definition["inUnity"] = definition["id"] in in_unity
        self._loaded = (records, csv_mtime, definitions)
        logger.info("Catalogue de flags : %d du GDD, %d du CSV Unity", len(in_gdd), len(definitions) - len(in_gdd))
        return definitions

    def unity_definitions(self) -> List[Dict[str, Any]]:
        """Définitions du seul CSV Unity, sans lire les fiches du GDD.

        Raises:
            FlagCatalogUnreadableError: CSV mal formaté ou sans les colonnes attendues.
        """
        return self._read_csv()

    def _read_csv(self) -> List[Dict[str, Any]]:
        """Définitions du CSV Unity ; vides si le fichier n'existe pas."""
        if not self.csv_path.exists():
            logger.warning("Fichier CSV introuvable : %s", self.csv_path)
            return []

        flags = []
        
        try:
            with open(self.csv_path, 'r', encoding='utf-8') as f:
                reader = csv.DictReader(f)
                
                # Vérifier que les colonnes attendues existent
                required_columns = ["Id", "Type", "Category", "Label", "Description", "DefaultValue", "Tags", "IsFavorite"]
                missing_columns = [col for col in required_columns if col not in (reader.fieldnames or [])]
                if missing_columns:
                    logger.error(
                        "Colonnes manquantes dans %s : %s (présentes : %s)",
                        self.csv_path, missing_columns, reader.fieldnames,
                    )
                    raise FlagCatalogUnreadableError()
                
                for row in reader:
                    flag_id = row.get("Id", "").strip()
                    flag_type = row.get("Type", "bool").strip()
                    category = row.get("Category", "").strip()
                    label = row.get("Label", "").strip()
                    description = row.get("Description", "").strip()
                    default_value = row.get("DefaultValue", "").strip()
                    tags_raw = row.get("Tags", "").strip()
                    is_favorite_raw = row.get("IsFavorite", "false").strip()
                    
                    # Ignorer les lignes où l'ID est vide
                    if not flag_id:
                        continue
                    
                    # Parser les tags (séparés par point-virgule)
                    tags = [t.strip() for t in tags_raw.split(";") if t.strip()] if tags_raw else []
                    
                    # Parser isFavorite (bool)
                    is_favorite = is_favorite_raw.lower() in ("true", "1", "yes")
                    
                    # Parser la valeur par défaut selon le type
                    parsed_default_value = self.parse_default_value(default_value, flag_type)

                    enum_raw = (row.get("EnumValues") or "").strip()
                    enum_values = [x.strip() for x in enum_raw.split(";") if x.strip()]
                    scope_override = (row.get("Scope") or "").strip()
                    mv_min = _parse_optional_numeric(row.get("MinValue"))
                    mv_max = _parse_optional_numeric(row.get("MaxValue"))

                    flag_dict = {
                        "id": flag_id,
                        "type": flag_type,
                        "category": category,
                        "label": label,
                        "description": description,
                        "defaultValue": default_value,
                        "defaultValueParsed": parsed_default_value,
                        "tags": tags,
                        "isFavorite": is_favorite,
                        "enumValues": enum_values,
                        "scopeOverride": scope_override,
                        "minValue": mv_min,
                        "maxValue": mv_max,
                    }
                    self._enrich_flag_definition(flag_dict)
                    flags.append(flag_dict)
            
            return flags
            
        except (csv.Error, UnicodeDecodeError) as e:
            logger.error(f"Erreur lors du parsing du CSV: {e}")
            raise FlagCatalogUnreadableError() from e
        except Exception as e:
            logger.error(f"Erreur inattendue lors du chargement des flags: {e}")
            raise
    
    def search(
        self,
        query: Optional[str] = None,
        category: Optional[str] = None,
        favorites_only: bool = False,
        semantic_type: Optional[str] = None,
        scope: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """Recherche des flags selon des critères.
        
        Args:
            query: Terme de recherche (recherche dans id, label, description, tags).
            category: Filtrer par catégorie.
            favorites_only: Ne retourner que les favoris.
            semantic_type: Filtre FR89 ``bool`` | ``compteur`` | ``enum`` (``semanticType`` catalogue).
            scope: Filtre ``conversationnel`` | ``mécanique`` (champ ``scope`` enrichi).
            
        Returns:
            Liste des flags correspondant aux critères.
        """
        flags = self.load_definitions()
        results = flags
        
        # Filtrer par favoris
        if favorites_only:
            results = [f for f in results if f.get("isFavorite", False)]
        
        # Filtrer par catégorie
        if category:
            results = [f for f in results if f.get("category", "").lower() == category.lower()]

        if semantic_type:
            st = semantic_type.strip().lower()
            results = [
                f for f in results
                if str(f.get("semanticType", "")).lower() == st
            ]

        if scope:
            sc = scope.strip().lower()
            results = [
                f for f in results
                if str(f.get("scope", "")).lower() == sc
            ]
        
        # Recherche textuelle
        if query:
            query_lower = query.lower()
            results = [
                f for f in results
                if (
                    query_lower in f.get("id", "").lower()
                    or query_lower in f.get("label", "").lower()
                    or query_lower in f.get("description", "").lower()
                    or any(query_lower in tag.lower() for tag in f.get("tags", []))
                )
            ]
        
        return results
