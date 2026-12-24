"""Repository pour le stockage des budgets LLM."""
import json
import logging
import os
import threading
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, Optional, Protocol

from services.atomic_io import write_text_atomic

logger = logging.getLogger(__name__)


class CostBudgetUnreadableError(RuntimeError):
    """Le fichier des budgets existe mais ne se lit pas : aucun budget ne peut être affirmé."""


def budget_for_month(
    stored: Optional[Dict[str, Any]], month: str, default_quota: float
) -> Dict[str, Any]:
    """Budget d'un compte pour un mois : le quota passe d'un mois à l'autre, pas la dépense.

    Seule règle de changement de mois, partagée par le repository et le service.

    Args:
        stored: Budget rangé, quel que soit son mois, ou None pour un compte jamais vu.
        month: Mois voulu, au format "YYYY-MM".
        default_quota: Quota d'un compte qui n'en a pas.

    Returns:
        Dictionnaire avec les clés: month, amount, quota.
    """
    stored = stored or {}
    spent = stored.get("amount", 0.0) if stored.get("month") == month else 0.0
    return {
        "month": month,
        "amount": float(spent),
        "quota": float(stored.get("quota", default_quota)),
    }


class ICostBudgetRepository(Protocol):
    """Interface pour le repository de budgets LLM."""
    
    def get_budget(self, user_id: str, month: str) -> Optional[Dict]:
        """Récupère le budget pour un utilisateur et un mois.
        
        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM" (ex: "2026-01").
            
        Returns:
            Dictionnaire avec les clés: month, amount, quota, updated_at.
            Retourne None si le budget n'existe pas.
        """
        ...
    
    def get_stored_budget(self, user_id: str) -> Optional[Dict]:
        """Récupère le budget rangé d'un utilisateur, quel que soit son mois.

        Args:
            user_id: ID de l'utilisateur.

        Returns:
            Dictionnaire avec les clés: month, amount, quota, updated_at.
            Retourne None si l'utilisateur n'a jamais eu de budget.
        """
        ...

    def update_budget(self, user_id: str, month: str, amount: float, quota: float) -> None:
        """Met à jour le budget pour un utilisateur et un mois.
        
        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            amount: Montant dépensé.
            quota: Quota mensuel.
        """
        ...
    
    def add_cost(self, user_id: str, month: str, delta: float, quota: float) -> float:
        """Ajoute un coût au montant dépensé de manière atomique.

        Cette méthode est conçue pour les cas concurrents (read-modify-write sous lock).

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            delta: Coût à ajouter (>= 0).
            quota: Quota mensuel (conservé si déjà présent).

        Returns:
            Nouveau montant total après ajout.
        """
        ...

    def set_quota(self, user_id: str, month: str, quota: float) -> None:
        """Change le quota sans toucher au montant dépensé, de manière atomique.

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            quota: Nouveau quota mensuel.
        """
        ...


class FileCostBudgetRepository:
    """Repository de budgets LLM basé sur fichier JSON.
    
    Stocke les budgets dans un fichier JSON unique.
    Format: data/cost_budgets.json
    Structure: {user_id: {month: "2026-01", amount: 90.0, quota: 100.0, updated_at: timestamp}}
    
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
            Dictionnaire {user_id: {month, amount, quota, updated_at}}, vide si le fichier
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
            budgets: Dictionnaire {user_id: {month, amount, quota, updated_at}}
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
            Dictionnaire avec les clés: month, amount, quota, updated_at.
            Retourne None si l'utilisateur n'a jamais eu de budget.
        """
        return self._load_all_budgets().get(user_id)
    
    def get_budget(self, user_id: str, month: str) -> Optional[Dict]:
        """Récupère le budget pour un utilisateur et un mois.
        
        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM" (ex: "2026-01").
            
        Returns:
            Dictionnaire avec les clés: month, amount, quota, updated_at.
            Retourne None si le budget n'existe pas.
        """
        user_budget = self.get_stored_budget(user_id)
        
        if user_budget is None:
            return None
        
        # Vérifier si le budget correspond au mois demandé
        if user_budget.get("month") == month:
            return user_budget
        
        # Budget d'un autre mois : `get_stored_budget` le rend.
        return None
    
    def update_budget(self, user_id: str, month: str, amount: float, quota: float) -> None:
        """Met à jour le budget pour un utilisateur et un mois.
        
        Opération atomique avec protection contre les race conditions.
        
        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            amount: Montant dépensé.
            quota: Quota mensuel.
        """
        with self._lock:  # Protection contre les race conditions (opération atomique)
            budgets = self._load_all_budgets()
            
            budgets[user_id] = {
                "month": month,
                "amount": amount,
                "quota": quota,
                "updated_at": datetime.now().isoformat()
            }
            
            self._save_all_budgets(budgets)
            logger.debug(f"Budget mis à jour pour {user_id} ({month}): {amount:.2f}€ / {quota:.2f}€")

    def add_cost(self, user_id: str, month: str, delta: float, quota: float) -> float:
        """Ajoute un coût au budget (opération atomique, thread-safe).

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            delta: Coût à ajouter (>= 0).
            quota: Quota mensuel (préservé si déjà présent).

        Returns:
            Nouveau montant total.
        """
        if delta < 0:
            raise ValueError(f"delta doit être >= 0 (reçu: {delta})")

        with self._lock:
            budgets = self._load_all_budgets()
            current = budget_for_month(budgets.get(user_id), month, quota)
            new_amount = current["amount"] + float(delta)
            budgets[user_id] = {
                **current,
                "amount": new_amount,
                "updated_at": datetime.now().isoformat(),
            }
            self._save_all_budgets(budgets)
            return new_amount

    def set_quota(self, user_id: str, month: str, quota: float) -> None:
        """Change le quota ; la dépense du mois est relue sous le verrou, donc jamais écrasée.

        Args:
            user_id: ID de l'utilisateur.
            month: Mois au format "YYYY-MM".
            quota: Nouveau quota mensuel.
        """
        with self._lock:
            budgets = self._load_all_budgets()
            budgets[user_id] = {
                **budget_for_month(budgets.get(user_id), month, quota),
                "quota": quota,
                "updated_at": datetime.now().isoformat(),
            }
            self._save_all_budgets(budgets)
