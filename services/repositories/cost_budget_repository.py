"""Repository pour le stockage des budgets LLM."""
import json
import logging
import os
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional, Protocol

from services.atomic_io import write_text_atomic
from services.llm_cost_estimation import usd_to_eur

logger = logging.getLogger(__name__)


class CostBudgetUnreadableError(RuntimeError):
    """Le fichier des budgets existe mais ne se lit pas : aucun budget ne peut être affirmé."""


# Jusqu'au 2026-12-31, la première dépense d'un compte écrivait ce quota dans son budget, sans que
# personne l'ait choisi.
_FORMER_DEFAULT_QUOTA_USD = 10.0


def own_quota(stored: Optional[Dict[str, Any]]) -> Optional[float]:
    """Quota choisi pour ce compte, ou None s'il suit celui de l'équipe.

    Un budget écrit avant le passage aux euros porte ``quota``, en USD. À 10 USD sans
    ``quota_chosen``, c'est la valeur par défaut d'alors ; tout autre montant n'a pu venir que de
    l'administrateur.

    Args:
        stored: Budget rangé, ou None pour un compte jamais vu.

    Returns:
        Quota mensuel en euros (0 : aucun plafond), ou None.
    """
    stored = stored or {}
    if stored.get("quota_eur") is not None:
        return float(stored["quota_eur"])
    quota = stored.get("quota")
    if quota is None:
        return None
    if float(quota) == _FORMER_DEFAULT_QUOTA_USD and not stored.get("quota_chosen"):
        return None
    return usd_to_eur(float(quota))


def spent_in_month(stored: Optional[Dict[str, Any]], month: str) -> float:
    """Dépense d'un compte pour un mois : elle repart de zéro au changement de mois.

    Args:
        stored: Budget rangé, quel que soit son mois, ou None pour un compte jamais vu.
        month: Mois voulu, au format "YYYY-MM".

    Returns:
        Montant dépensé en USD.
    """
    if not stored or stored.get("month") != month:
        return 0.0
    return float(stored.get("amount", 0.0))


def _budget_entry(month: str, amount: float, quota: Optional[float]) -> Dict[str, Any]:
    """Budget à ranger ; sans quota propre, aucun quota n'est écrit."""
    chosen = {} if quota is None else {"quota_eur": quota}
    return {"month": month, "amount": amount, **chosen, "updated_at": datetime.now().isoformat()}


class ICostBudgetRepository(Protocol):
    """Interface pour le repository de budgets LLM."""
    
    def get_stored_budget(self, user_id: str) -> Optional[Dict]:
        """Récupère le budget rangé d'un utilisateur, quel que soit son mois.

        Args:
            user_id: ID de l'utilisateur.

        Returns:
            Dictionnaire avec les clés: month, amount (USD), updated_at, et quota_eur s'il en a un.
            Retourne None si l'utilisateur n'a jamais eu de budget.
        """
        ...

    def add_cost(self, user_id: str, month: str, delta: float) -> float:
        """Ajoute un coût au montant dépensé de manière atomique.

        Cette méthode est conçue pour les cas concurrents (read-modify-write sous lock).

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            delta: Coût à ajouter (>= 0).

        Returns:
            Nouveau montant total après ajout.
        """
        ...

    def set_quota(self, user_id: str, month: str, quota: Optional[float]) -> None:
        """Change le quota sans toucher au montant dépensé, de manière atomique.

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            quota: Nouveau quota mensuel en euros, ou None pour suivre celui de l'équipe.
        """
        ...


class FileCostBudgetRepository:
    """Repository de budgets LLM basé sur fichier JSON.
    
    Stocke les budgets dans un fichier JSON unique.
    Format: data/cost_budgets.json
    Structure: {user_id: {month: "2026-01", amount: 90.0, quota_eur: 100.0,
    updated_at: timestamp}} ; amount en USD, pas de quota_eur pour un compte qui suit l'équipe.
    
    Protection contre les race conditions: utilise un verrou de fichier (threading.RLock)
    pour garantir l'atomicité des opérations read-modify-write.

    Un fichier illisible lève ``CostBudgetUnreadableError`` et reste en place. Le lire comme
    vide, ou le renommer, rouvrirait le quota par défaut à tous les comptes.
    """
    
    # Verrou global partagé par toutes les instances pour le même fichier
    # (Permet la protection même si plusieurs instances sont créées)
    _file_locks: Dict[str, "threading.RLock"] = {}
    _locks_lock = threading.Lock()  # Verrou pour protéger _file_locks
    
    def __init__(self, storage_file: str):
        """Initialise le repository avec un fichier de stockage.
        
        Args:
            storage_file: Chemin vers le fichier JSON de stockage.
        """
        self.storage_file = Path(storage_file)
        # Créer le dossier parent si nécessaire
        os.makedirs(self.storage_file.parent, exist_ok=True)
        
        # Obtenir ou créer un verrou pour ce fichier
        file_key = str(self.storage_file.absolute())
        with self._locks_lock:
            if file_key not in self._file_locks:
                self._file_locks[file_key] = threading.RLock()
            self._lock = self._file_locks[file_key]
        
        logger.info(f"FileCostBudgetRepository initialisé avec le fichier: {self.storage_file.absolute()}")
    
    def _load_all_budgets(self) -> Dict[str, Dict]:
        """Charge tous les budgets depuis le fichier.
        
        Returns:
            Dictionnaire {user_id: {month, amount, quota_eur, updated_at}}, vide si le fichier
            n'existe pas encore.

        Raises:
            CostBudgetUnreadableError: Le fichier existe mais ne se lit pas.
        """
        with self._lock:
            try:
                data = json.loads(self.storage_file.read_text(encoding="utf-8"))
            except FileNotFoundError:
                return {}
            except (ValueError, OSError) as e:
                raise self._unreadable(str(e)) from e
            budgets = data.get("budgets", {}) if isinstance(data, dict) else None
            if not isinstance(budgets, dict):
                raise self._unreadable("aucun dictionnaire « budgets »")
            return budgets

    def _unreadable(self, reason: str) -> CostBudgetUnreadableError:
        """Journalise un fichier illisible et prépare l'erreur à lever."""
        message = f"Budgets LLM illisibles dans {self.storage_file} ({reason})"
        logger.error("%s : fichier laissé en place, à réparer ou à restaurer.", message)
        return CostBudgetUnreadableError(message)
    
    def _save_all_budgets(self, budgets: Dict[str, Dict]) -> None:
        """Sauvegarde tous les budgets dans le fichier.
        
        Args:
            budgets: Dictionnaire {user_id: {month, amount, quota_eur, updated_at}}
        """
        with self._lock:
            data = {
                "budgets": budgets
            }
            
            try:
                write_text_atomic(
                    self.storage_file,
                    json.dumps(data, indent=2, ensure_ascii=False, default=str),
                )
                logger.debug(f"Budgets sauvegardés dans {self.storage_file}")
            except IOError as e:
                logger.error(f"Erreur lors de la sauvegarde dans {self.storage_file}: {e}")
                raise

    def get_stored_budget(self, user_id: str) -> Optional[Dict]:
        """Récupère le budget rangé d'un utilisateur, quel que soit son mois.

        Args:
            user_id: ID de l'utilisateur.

        Returns:
            Dictionnaire avec les clés: month, amount (USD), updated_at, et quota_eur s'il en a un.
            Retourne None si l'utilisateur n'a jamais eu de budget.
        """
        return self._load_all_budgets().get(user_id)
    
    def add_cost(self, user_id: str, month: str, delta: float) -> float:
        """Ajoute un coût au budget (opération atomique, thread-safe).

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            delta: Coût à ajouter (>= 0).

        Returns:
            Nouveau montant total.
        """
        if delta < 0:
            raise ValueError(f"delta doit être >= 0 (reçu: {delta})")

        with self._lock:
            budgets = self._load_all_budgets()
            stored = budgets.get(user_id)
            new_amount = spent_in_month(stored, month) + float(delta)
            budgets[user_id] = _budget_entry(month, new_amount, own_quota(stored))
            self._save_all_budgets(budgets)
            return new_amount

    def set_quota(self, user_id: str, month: str, quota: Optional[float]) -> None:
        """Change le quota ; la dépense du mois est relue sous le verrou, donc jamais écrasée.

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            quota: Nouveau quota mensuel en euros, ou None pour suivre celui de l'équipe.
        """
        with self._lock:
            budgets = self._load_all_budgets()
            budgets[user_id] = _budget_entry(
                month, spent_in_month(budgets.get(user_id), month), quota
            )
            self._save_all_budgets(budgets)
