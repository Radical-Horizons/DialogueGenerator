"""Repository pour le stockage de l'historique d'utilisation LLM."""
import json
import logging
import os
import threading
import time
from dataclasses import dataclass, fields
from datetime import datetime, date
from pathlib import Path
from typing import Callable, Collection, Dict, Iterable, List, Optional, Protocol, Tuple, Union

from models.llm_usage import NOT_NODE_GENERATION_ENDPOINTS, LLMUsageRecord
from services.atomic_io import write_text_atomic

logger = logging.getLogger(__name__)


@dataclass(frozen=True, slots=True)
class LLMUsageCostLine:
    """Ce que les agrégats et l'écran d'usage lisent d'un appel, sans le prompt ni la réponse (90 % du volume).

    Figée, et distincte de :class:`LLMUsageRecord` : gardée en mémoire, elle ne doit jamais
    servir à réécrire un relevé, dont elle effacerait le prompt et la réponse.
    """

    request_id: str
    call_id: Optional[str]
    dialogue_id: Optional[str]
    node_id: Optional[str]
    timestamp: datetime
    model_name: str
    endpoint: str
    action: Optional[str]
    interrupted: bool
    k_variants: int
    error_message: Optional[str]
    option_rank: Optional[int]
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated_cost: float
    duration_ms: int
    success: bool
    deleted: bool
    fallback_from: Optional[str]
    fallback_reason: Optional[str]
    billable_user_id: Optional[str]

    @classmethod
    def from_record(cls, record: LLMUsageRecord) -> "LLMUsageCostLine":
        """Ligne de coût d'un relevé complet."""
        return cls(**{field.name: getattr(record, field.name) for field in fields(cls)})


def is_unkept_option(call: Union[LLMUsageRecord, LLMUsageCostLine]) -> bool:
    """Autre option d'une réplique déjà écrite, que l'auteur n'a pas gardée (ou pas encore)."""
    return call.action == "variant" and call.option_rank is None


def is_same_dialogue(recorded: Optional[str], dialogue_id: str) -> bool:
    """Un appel est-il de ce dialogue ? ``D`` et ``D.json`` le nomment : d'anciens appels portent le fichier."""
    return recorded is not None and recorded.removesuffix(".json") == dialogue_id.removesuffix(".json")


def wrote_its_node(call: Union[LLMUsageRecord, LLMUsageCostLine]) -> bool:
    """Vrai si l'appel a écrit la réplique à laquelle il est rattaché, au lieu de s'y ajouter."""
    return call.endpoint not in NOT_NODE_GENERATION_ENDPOINTS and not is_unkept_option(call)


class ILLMUsageRepository(Protocol):
    """Interface pour le repository d'utilisation LLM."""
    
    def save(self, record: LLMUsageRecord) -> None:
        """Sauvegarde un enregistrement d'utilisation.
        
        Args:
            record: L'enregistrement à sauvegarder.
        """
        ...
    
    def get_by_date_range(
        self,
        start_date: date,
        end_date: date,
        model_name: Optional[str] = None
    ) -> List[LLMUsageRecord]:
        """Récupère les enregistrements dans une plage de dates.
        
        Args:
            start_date: Date de début (incluse).
            end_date: Date de fin (incluse).
            model_name: Filtrer par modèle (optionnel).
            
        Returns:
            Liste des enregistrements correspondants.
        """
        ...
    
    def get_all(self, model_name: Optional[str] = None) -> List[LLMUsageRecord]:
        """Récupère tous les enregistrements.
        
        Args:
            model_name: Filtrer par modèle (optionnel).
            
        Returns:
            Liste de tous les enregistrements.
        """
        ...
    
    def get_cost_lines(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        model_name: Optional[str] = None,
    ) -> List[LLMUsageCostLine]:
        """Lignes de coût des appels, en lecture seule : la source de tous les agrégats.

        Args:
            start_date: Date de début incluse (optionnel).
            end_date: Date de fin incluse (optionnel).
            model_name: Filtrer par modèle (optionnel).

        Returns:
            Une ligne par appel, la plus récente en premier.
        """
        ...

    def get_by_call_id(self, call_id: str) -> Optional[LLMUsageRecord]:
        """Récupère l'enregistrement d'un appel LLM précis (tous les fichiers).

        Args:
            call_id: Identifiant unique de l'appel.

        Returns:
            L'enregistrement trouvé, ou None.
        """
        ...

    def get_by_call_ids(self, call_ids: Iterable[str]) -> Dict[str, LLMUsageRecord]:
        """Récupère plusieurs appels en un seul parcours des fichiers.

        Args:
            call_ids: Identifiants d'appels.

        Returns:
            ``call_id → record`` pour les appels trouvés.
        """
        ...

    def rename_dialogue(self, dialogue_id: str, new_name: str, *, except_account: Optional[str]) -> int:
        """Range sous un autre nom les appels d'un dialogue, sauf ceux d'un compte.

        Args:
            dialogue_id: Nom actuel.
            new_name: Nom sous lequel les ranger.
            except_account: Compte dont les appels gardent le nom actuel.

        Returns:
            Nombre d'appels renommés.
        """
        ...

    def update(self, record: LLMUsageRecord, fields: Optional[Collection[str]] = None) -> bool:
        """Met à jour un enregistrement existant (même call_id, même jour).

        Un record antérieur à ``call_id`` est retrouvé par ``(request_id, timestamp)``.

        Args:
            record: L'enregistrement modifié à persister.
            fields: Seuls champs à écrire (``None`` = tous).

        Returns:
            True si l'entrée a été réécrite.
        """
        ...

    def update_many(
        self, records: Iterable[LLMUsageRecord], fields: Optional[Collection[str]] = None
    ) -> int:
        """Met à jour plusieurs enregistrements, chaque fichier du jour lu et écrit une fois.

        Args:
            records: Enregistrements modifiés.
            fields: Voir :meth:`update_many_written`.

        Returns:
            Nombre d'enregistrements réécrits.
        """
        ...

    def update_many_written(
        self, records: Iterable[LLMUsageRecord], fields: Optional[Collection[str]] = None
    ) -> List[LLMUsageRecord]:
        """Comme :meth:`update_many`, mais rend les enregistrements effectivement réécrits.

        Args:
            records: Enregistrements modifiés.
            fields: Seuls champs à poser sur le relevé du fichier, ``None`` = le remplacer entier.
                Un relevé lu avant l'appel a pu changer depuis (nœud marqué supprimé, option
                gardée) : l'écrire entier effacerait ce changement.

        Returns:
            Les enregistrements écrits, dans l'ordre reçu (les cibles introuvables ou
            ambiguës en sont absentes).
        """
        ...

    def get_by_dialogue_id(self, dialogue_id: str) -> List[LLMUsageRecord]:
        """Récupère tous les enregistrements associés à un dialogue.
        
        Args:
            dialogue_id: ID du dialogue.
            
        Returns:
            Liste des enregistrements, triés par timestamp croissant.
        """
        ...

    def get_by_dialogue_and_node(
        self,
        dialogue_id: str,
        node_id: str,
    ) -> Optional[LLMUsageRecord]:
        """Récupère l'enregistrement associé à un dialogue et un nœud (Story 1.14/1.15).
        
        Args:
            dialogue_id: ID du dialogue.
            node_id: ID du nœud généré.
            
        Returns:
            L'enregistrement trouvé, ou None.
        """
        ...

    def mark_node_deleted(self, node_id: str, dialogue_id: str) -> List[LLMUsageRecord]:
        """Marque comme supprimés tous les enregistrements encore actifs d'un nœud.

        Args:
            node_id: ID du nœud supprimé.
            dialogue_id: Dialogue du nœud ; un nœud homonyme d'un autre dialogue reste actif.

        Returns:
            Les enregistrements réécrits ; vide si aucun.
        """
        ...

    def restore_node_calls(self, node_id: str, dialogue_id: str, call_ids: Collection[str]) -> int:
        """Rend actifs des appels marqués supprimés avec leur nœud (rejet annulé).

        Args:
            node_id: ID du nœud revenu.
            dialogue_id: Dialogue du nœud.
            call_ids: Appels que le rejet avait marqués ; les autres le restent.

        Returns:
            Nombre d'enregistrements réécrits.
        """
        ...


class FileLLMUsageRepository:
    """Repository d'utilisation LLM basé sur fichiers JSON.
    
    Stocke les enregistrements dans des fichiers JSON, un fichier par jour.
    Format: data/llm_usage/usage_YYYY-MM-DD.json
    """
    
    def __init__(self, storage_dir: str):
        """Initialise le repository avec un dossier de stockage.
        
        Args:
            storage_dir: Chemin vers le dossier où stocker les fichiers JSON.
        """
        self.storage_dir = Path(storage_dir)
        os.makedirs(self.storage_dir, exist_ok=True)
        # Chaque écriture relit puis réécrit tout le fichier du jour. Les appels LLM sont
        # tracés depuis la boucle d'événements et les annotations depuis des threads
        # (asyncio.to_thread) : sans ce verrou, une écriture en écrase une autre.
        self._lock = threading.RLock()
        # Lignes de coût par jour, avec (mtime_ns, taille) du fichier dont elles sortent.
        self._cost_lines: Dict[date, Tuple[Tuple[int, int], Tuple[LLMUsageCostLine, ...]]] = {}
        logger.info(f"FileLLMUsageRepository initialisé avec le dossier: {self.storage_dir.absolute()}")
    
    def _get_file_path(self, target_date: date) -> Path:
        """Génère le chemin du fichier pour une date donnée.
        
        Args:
            target_date: Date pour laquelle générer le chemin.
            
        Returns:
            Chemin du fichier JSON.
        """
        filename = f"usage_{target_date.isoformat()}.json"
        return self.storage_dir / filename
    
    def _load_records_for_date(self, target_date: date) -> List[LLMUsageRecord]:
        """Charge les enregistrements pour une date donnée.
        
        Args:
            target_date: Date pour laquelle charger les enregistrements.
            
        Returns:
            Liste des enregistrements pour cette date.
        """
        file_path = self._get_file_path(target_date)

        with self._lock:
            if not file_path.exists():
                return []

            try:
                with open(file_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)

                records = []
                for record_data in data.get("records", []):
                    # Convertir le timestamp string en datetime
                    if isinstance(record_data.get("timestamp"), str):
                        record_data["timestamp"] = datetime.fromisoformat(
                            record_data["timestamp"].replace('Z', '+00:00')
                        )
                    records.append(LLMUsageRecord(**record_data))

                return records
            except (json.JSONDecodeError, KeyError, ValueError) as e:
                self._quarantine(file_path, e)
                return []

    @staticmethod
    def _file_stamp(file_path: Path) -> Tuple[int, int]:
        """Date de modification et taille : ce qui change dès qu'un fichier du jour est réécrit."""
        status = file_path.stat()
        return status.st_mtime_ns, status.st_size

    def _cost_lines_for_date(self, target_date: date) -> Tuple[LLMUsageCostLine, ...]:
        """Lignes de coût d'un jour ; son fichier n'est relu que s'il a changé.

        Args:
            target_date: Jour voulu.

        Returns:
            Les lignes dans l'ordre du fichier, vide s'il n'existe pas.
        """
        with self._lock:
            try:
                # Avant la lecture : une réécriture survenue entre les deux fera relire.
                stamp = self._file_stamp(self._get_file_path(target_date))
            except FileNotFoundError:
                return ()
            cached = self._cost_lines.get(target_date)
            if cached is None or cached[0] != stamp:
                records = self._load_records_for_date(target_date)
                cached = (stamp, tuple(map(LLMUsageCostLine.from_record, records)))
                self._cost_lines[target_date] = cached
            return cached[1]

    def _load_records_where(
        self,
        matches: Callable[[Union[LLMUsageRecord, LLMUsageCostLine]], bool],
    ) -> List[LLMUsageRecord]:
        """Relevés complets qui répondent au critère, en ne relisant que les jours qui en ont un.

        Args:
            matches: Critère, sur des champs communs au relevé et à sa ligne de coût.

        Returns:
            Les relevés, triés par timestamp croissant.
        """
        found = [
            record
            for day in self._dated_files_newest_first()
            if any(map(matches, self._cost_lines_for_date(day)))
            for record in self._load_records_for_date(day)
            if matches(record)
        ]
        found.sort(key=lambda record: record.timestamp)
        return found

    def _quarantine(self, file_path: Path, error: Exception) -> None:
        """Met de côté un fichier du jour illisible au lieu de le laisser écraser.

        Rendre ``[]`` sans rien faire faisait réécrire le fichier par la sauvegarde
        suivante avec ce seul nouvel enregistrement : la journée entière était perdue.
        Le fichier renommé (``…json.corrupt-<horodatage>``) reste récupérable à la main.

        Args:
            file_path: Fichier illisible.
            error: Erreur de lecture rencontrée.
        """
        quarantined = file_path.with_name(f"{file_path.name}.corrupt-{int(time.time() * 1000)}")
        try:
            os.replace(file_path, quarantined)
            logger.error(
                "Fichier d'usage illisible %s (%s) : mis de côté sous %s",
                file_path,
                error,
                quarantined.name,
            )
        except OSError as move_error:
            logger.error(
                "Fichier d'usage illisible %s (%s), et impossible de le mettre de côté : %s",
                file_path,
                error,
                move_error,
            )
            raise
    
    def _save_records_for_date(self, target_date: date, records: List[LLMUsageRecord]) -> None:
        """Sauvegarde les enregistrements pour une date donnée.
        
        Args:
            target_date: Date pour laquelle sauvegarder.
            records: Liste des enregistrements à sauvegarder.
        """
        file_path = self._get_file_path(target_date)
        
        # Convertir les enregistrements en dictionnaires pour JSON
        records_data = [record.model_dump() for record in records]
        
        data = {
            "date": target_date.isoformat(),
            "records": records_data
        }
        
        text = json.dumps(data, indent=2, ensure_ascii=False, default=str)
        with self._lock:
            try:
                # Une écriture par appel LLM : pas d'attente du disque.
                write_text_atomic(file_path, text, fsync=False)
                self._cost_lines[target_date] = (
                    self._file_stamp(file_path),
                    tuple(map(LLMUsageCostLine.from_record, records)),
                )
                logger.debug(f"Enregistrements sauvegardés dans {file_path} ({len(records)} enregistrements)")
            except IOError as e:
                logger.error(f"Erreur lors de la sauvegarde dans {file_path}: {e}")
                raise

    def save(self, record: LLMUsageRecord) -> None:
        """Sauvegarde un enregistrement d'utilisation.

        Args:
            record: L'enregistrement à sauvegarder.
        """
        # Extraire la date du timestamp
        record_date = record.timestamp.date()

        with self._lock:
            # Charger les enregistrements existants pour cette date
            existing_records = self._load_records_for_date(record_date)

            # Ajouter le nouvel enregistrement
            existing_records.append(record)

            # Sauvegarder
            self._save_records_for_date(record_date, existing_records)
    
    def get_by_date_range(
        self,
        start_date: date,
        end_date: date,
        model_name: Optional[str] = None
    ) -> List[LLMUsageRecord]:
        """Récupère les enregistrements dans une plage de dates.
        
        Args:
            start_date: Date de début (incluse).
            end_date: Date de fin (incluse).
            model_name: Filtrer par modèle (optionnel).
            
        Returns:
            Liste des enregistrements correspondants.
        """
        all_records = []
        
        # Parcourir toutes les dates dans la plage
        current_date = start_date
        while current_date <= end_date:
            records = self._load_records_for_date(current_date)
            all_records.extend(records)
            # Passer à la date suivante
            from datetime import timedelta
            current_date += timedelta(days=1)
        
        # Filtrer par modèle si demandé
        if model_name:
            all_records = [r for r in all_records if r.model_name == model_name]
        
        # Trier par timestamp (plus récent en premier)
        all_records.sort(key=lambda r: r.timestamp, reverse=True)
        
        return all_records
    
    def get_all(self, model_name: Optional[str] = None) -> List[LLMUsageRecord]:
        """Récupère tous les enregistrements.
        
        Args:
            model_name: Filtrer par modèle (optionnel).
            
        Returns:
            Liste de tous les enregistrements.
        """
        all_records = []
        
        # Parcourir tous les fichiers dans le dossier
        if not self.storage_dir.exists():
            return []
        
        for file_path in self.storage_dir.glob("usage_*.json"):
            try:
                # Extraire la date du nom de fichier
                date_str = file_path.stem.replace("usage_", "")
                file_date = datetime.fromisoformat(date_str).date()
                records = self._load_records_for_date(file_date)
                all_records.extend(records)
            except (ValueError, AttributeError) as e:
                logger.warning(f"Impossible de parser la date du fichier {file_path}: {e}")
                continue
        
        # Filtrer par modèle si demandé
        if model_name:
            all_records = [r for r in all_records if r.model_name == model_name]
        
        # Trier par timestamp (plus récent en premier)
        all_records.sort(key=lambda r: r.timestamp, reverse=True)
        
        return all_records
    
    def _dated_files_newest_first(self) -> List[date]:
        """Dates des fichiers d'usage présents, la plus récente d'abord."""
        if not self.storage_dir.exists():
            return []
        dates: List[date] = []
        for file_path in self.storage_dir.glob("usage_*.json"):
            try:
                dates.append(datetime.fromisoformat(file_path.stem.replace("usage_", "")).date())
            except (ValueError, AttributeError) as e:
                logger.warning(f"Impossible de parser la date du fichier {file_path}: {e}")
        return sorted(dates, reverse=True)

    def get_by_call_id(self, call_id: str) -> Optional[LLMUsageRecord]:
        """Récupère l'enregistrement d'un appel LLM précis (fichiers les plus récents d'abord).

        Args:
            call_id: Identifiant unique de l'appel.

        Returns:
            L'enregistrement trouvé, ou None.
        """
        if not call_id:
            return None
        return self.get_by_call_ids([call_id]).get(call_id)

    def get_by_call_ids(self, call_ids: Iterable[str]) -> Dict[str, LLMUsageRecord]:
        """Récupère plusieurs appels en un seul parcours (arrêt dès que tous sont trouvés).

        Args:
            call_ids: Identifiants d'appels.

        Returns:
            ``call_id → record`` pour les appels trouvés.
        """
        wanted = {call_id for call_id in call_ids if call_id}
        found: Dict[str, LLMUsageRecord] = {}
        for file_date in self._dated_files_newest_first():
            if len(found) == len(wanted):
                break
            for record in self._load_records_for_date(file_date):
                if record.call_id in wanted and record.call_id not in found:
                    found[record.call_id] = record
        return found

    @staticmethod
    def _target_indices(
        existing_records: List[LLMUsageRecord],
        record: LLMUsageRecord,
    ) -> Optional[List[int]]:
        """Entrées que ``record`` remplace, ou None si la cible est introuvable ou ambiguë.

        Avec ``call_id`` : l'unique entrée de même ``call_id``. Record antérieur à
        ``call_id`` : les entrées de même ``(request_id, timestamp)``. Plusieurs entrées ne
        sont acceptées que si ce sont des copies identiques — l'ancien ``update()``
        transformait une requête multi-appels en N copies d'un même record.
        """
        if record.call_id:
            matches = [i for i, r in enumerate(existing_records) if r.call_id == record.call_id]
            return matches if len(matches) == 1 else None
        matches = [
            i
            for i, r in enumerate(existing_records)
            if r.call_id is None
            and r.request_id == record.request_id
            and r.timestamp == record.timestamp
        ]
        if not matches:
            return None
        if len(matches) == 1:
            return matches
        reference = existing_records[matches[0]].model_dump()
        if all(existing_records[i].model_dump() == reference for i in matches[1:]):
            return matches
        return None

    def update_many(
        self, records: Iterable[LLMUsageRecord], fields: Optional[Collection[str]] = None
    ) -> int:
        """Remplace les entrées désignées, chaque fichier du jour lu et écrit une seule fois.

        Une requête peut produire plusieurs appels sous le même ``request_id`` : la cible
        d'un record est l'entrée de même ``call_id`` (voir :meth:`_target_indices` pour
        les records antérieurs). Les autres entrées du fichier restent intactes.

        Args:
            records: Enregistrements modifiés à persister.
            fields: Seuls champs à écrire (``None`` = tous).

        Returns:
            Nombre d'enregistrements réécrits (les cibles introuvables ou ambiguës sont
            ignorées avec un warning).
        """
        return len(self.update_many_written(records, fields))

    def update_many_written(
        self, records: Iterable[LLMUsageRecord], fields: Optional[Collection[str]] = None
    ) -> List[LLMUsageRecord]:
        """Comme :meth:`update_many`, mais rend les enregistrements effectivement réécrits.

        Args:
            records: Enregistrements modifiés à persister.
            fields: Seuls champs à poser sur le relevé relu sous le verrou (``None`` = tous).

        Returns:
            Les enregistrements écrits, dans l'ordre reçu.
        """
        ordered = list(records)
        by_date: Dict[date, List[LLMUsageRecord]] = {}
        for record in ordered:
            by_date.setdefault(record.timestamp.date(), []).append(record)

        written_ids: set[int] = set()
        with self._lock:
            for record_date, day_records in by_date.items():
                existing_records = self._load_records_for_date(record_date)
                changed = False
                for record in day_records:
                    indices = self._target_indices(existing_records, record)
                    if indices is None:
                        logger.warning(
                            "update(): cible introuvable ou ambiguë pour call_id=%r request_id=%r "
                            "dans %s — rien n'est modifié.",
                            record.call_id,
                            record.request_id,
                            record_date,
                        )
                        continue
                    for index in indices:
                        existing_records[index] = (
                            record
                            if fields is None
                            else existing_records[index].model_copy(
                                update={name: getattr(record, name) for name in fields}
                            )
                        )
                    written_ids.add(id(record))
                    changed = True
                if changed:
                    self._save_records_for_date(record_date, existing_records)
        return [record for record in ordered if id(record) in written_ids]

    def update(self, record: LLMUsageRecord, fields: Optional[Collection[str]] = None) -> bool:
        """Remplace l'entrée qui désigne le même appel LLM, dans le fichier de son jour.

        Args:
            record: L'enregistrement modifié à persister.
            fields: Seuls champs à écrire (``None`` = tous).

        Returns:
            True si l'entrée a été réécrite.
        """
        return self.update_many([record], fields) == 1

    def get_by_dialogue_id(self, dialogue_id: str) -> List[LLMUsageRecord]:
        """Récupère tous les enregistrements associés à un dialogue.
        
        Args:
            dialogue_id: ID du dialogue.
            
        Returns:
            Liste des enregistrements triés par timestamp croissant.
        """
        return self._load_records_where(lambda record: is_same_dialogue(record.dialogue_id, dialogue_id))

    def get_by_dialogue_and_node(
        self,
        dialogue_id: str,
        node_id: str,
    ) -> Optional[LLMUsageRecord]:
        """Récupère l'enregistrement associé à un dialogue et un nœud (Story 1.14/1.15).

        Le plus récent de ceux qui ont écrit la réplique ; l'option gardée l'emporte. Une autre
        option non gardée, rangée sous le même nœud, n'est jamais rendue.

        Args:
            dialogue_id: ID du dialogue.
            node_id: ID du nœud généré.
            
        Returns:
            L'enregistrement trouvé, ou None.
        """
        generations = self._load_records_where(
            lambda record: is_same_dialogue(record.dialogue_id, dialogue_id)
            and record.node_id == node_id
            and not record.deleted
            and wrote_its_node(record)
        )
        kept = [record for record in generations if record.option_rank is not None]
        return next(reversed(kept or generations), None)

    def mark_node_deleted(self, node_id: str, dialogue_id: str) -> List[LLMUsageRecord]:
        """Marque comme supprimés tous les enregistrements encore actifs d'un nœud.

        Un nœud régénéré a plusieurs enregistrements : n'en marquer qu'un laissait
        l'ancienne génération active, et une conversation sur un nœud recréé sous le même
        identifiant expliquait alors une génération qui n'était plus la sienne.

        Args:
            node_id: ID du nœud supprimé.
            dialogue_id: Dialogue du nœud ; un nœud homonyme d'un autre dialogue reste actif.

        Returns:
            Les enregistrements réécrits ; vide si aucun.
        """
        with self._lock:
            targets = self._load_records_where(
                lambda record: record.node_id == node_id
                and not record.deleted
                and is_same_dialogue(record.dialogue_id, dialogue_id)
            )
            for record in targets:
                record.deleted = True
            return self.update_many_written(targets)

    def restore_node_calls(self, node_id: str, dialogue_id: str, call_ids: Collection[str]) -> int:
        """Rend actifs des appels marqués supprimés avec leur nœud (rejet annulé).

        Les appels sont nommés : un nœud recréé sous le même identifiant laisse derrière lui
        d'anciennes générations, qui doivent rester supprimées.

        Args:
            node_id: ID du nœud revenu.
            dialogue_id: Dialogue du nœud.
            call_ids: Appels que le rejet avait marqués ; les autres le restent.

        Returns:
            Nombre d'enregistrements réécrits.
        """
        wanted = set(call_ids)
        with self._lock:
            targets = self._load_records_where(
                lambda record: record.call_id in wanted
                and record.deleted
                and record.node_id == node_id
                and is_same_dialogue(record.dialogue_id, dialogue_id)
            )
            for record in targets:
                record.deleted = False
            return self.update_many(targets, ("deleted",))

    def rename_dialogue(self, dialogue_id: str, new_name: str, *, except_account: Optional[str]) -> int:
        """Range sous un autre nom les appels d'un dialogue, sauf ceux d'un compte."""
        with self._lock:
            targets = self._load_records_where(
                lambda call: is_same_dialogue(call.dialogue_id, dialogue_id)
                and call.billable_user_id != except_account
            )
            for record in targets:
                record.dialogue_id = new_name
            return self.update_many(targets, ("dialogue_id",))

    def get_cost_lines(
        self,
        start_date: Optional[date] = None,
        end_date: Optional[date] = None,
        model_name: Optional[str] = None,
    ) -> List[LLMUsageCostLine]:
        """Lignes de coût des appels ; un fichier du jour inchangé n'est pas rouvert.

        Args:
            start_date: Date de début incluse (optionnel).
            end_date: Date de fin incluse (optionnel).
            model_name: Filtrer par modèle (optionnel).

        Returns:
            Une ligne par appel, la plus récente en premier.
        """
        lines = [
            line
            for day in self._dated_files_newest_first()
            if (start_date is None or day >= start_date) and (end_date is None or day <= end_date)
            for line in self._cost_lines_for_date(day)
            if not model_name or line.model_name == model_name
        ]
        lines.sort(key=lambda line: line.timestamp, reverse=True)
        return lines
