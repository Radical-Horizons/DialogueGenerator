"""Utilitaire de nettoyage automatique des logs anciens."""
import logging
import os
from datetime import date, timedelta
from pathlib import Path
from typing import Optional

from constants import resolve_logs_dir

logger = logging.getLogger(__name__)

#: Fin du nom d'un journal abîmé, mis de côté par ``DateRotatingFileHandler`` et purgé comme les autres.
DAMAGED_LOG_SUFFIX = "_abime"


def _log_file_date(file_path: Path) -> Optional[date]:
    """Lit la date dans ``logs_YYYY-MM-DD[_…].json`` ; ``None`` si le nom n'en porte pas."""
    try:
        return date.fromisoformat(file_path.stem.split("_")[1])
    except (ValueError, IndexError):
        return None


def cleanup_old_logs(
    retention_days: int = 30,
    log_dir: Optional[str] = None,
    max_total_size_mb: Optional[int] = None,
) -> int:
    """Supprime les fichiers trop anciens, puis les plus vieux tant que le dossier dépasse son plafond.
    
    Args:
        retention_days: Nombre de jours de rétention (défaut: 30).
        log_dir: Dossier contenant les fichiers de logs. Par défaut: ``resolve_logs_dir()``.
        max_total_size_mb: Taille totale maximale du dossier. Par défaut: ``LOG_MAX_TOTAL_SIZE_MB`` ou 1000.

    Returns:
        Nombre de fichiers supprimés.
    """
    log_path = Path(log_dir) if log_dir is not None else resolve_logs_dir()
    if not log_path.exists():
        logger.debug(f"Dossier de logs n'existe pas: {log_path}")
        return 0

    if max_total_size_mb is None:
        max_total_size_mb = int(os.getenv("LOG_MAX_TOTAL_SIZE_MB", "1000"))
    cutoff_date = date.today() - timedelta(days=retention_days)
    deleted_count = 0

    dated_files = [
        (file_date, file_path.stat(), file_path)
        for file_path in log_path.glob("logs_*.json")
        if (file_date := _log_file_date(file_path)) is not None
    ]
    dated_files.sort(key=lambda entry: (entry[0], entry[1].st_mtime, entry[2].name))
    total_size = sum(stat.st_size for _, stat, _ in dated_files)

    for file_date, stat, file_path in dated_files:
        # Le plus récent est celui qui s'écrit : le plafond ne l'emporte jamais.
        over_cap = total_size > max_total_size_mb * 1024 * 1024 and file_path != dated_files[-1][2]
        if file_date >= cutoff_date and not over_cap:
            break
        try:
            file_path.unlink()
        except OSError as e:
            logger.warning(f"Fichier de log impossible à supprimer: {file_path.name} ({e})")
            continue
        total_size -= stat.st_size
        deleted_count += 1
        logger.info(f"Fichier de log supprimé: {file_path.name} (date: {file_date.isoformat()})")

    if deleted_count > 0:
        logger.info(f"Nettoyage des logs terminé: {deleted_count} fichier(s) supprimé(s)")
    
    return deleted_count


def cleanup_on_startup() -> None:
    """Effectue un nettoyage des logs au démarrage de l'application.
    
    Utilise la variable d'environnement LOG_RETENTION_DAYS ou la valeur par défaut (30 jours).
    """
    retention_days = int(os.getenv("LOG_RETENTION_DAYS", "30"))
    deleted_count = cleanup_old_logs(retention_days=retention_days)
    
    if deleted_count > 0:
        logger.info(f"Nettoyage automatique des logs au démarrage: {deleted_count} fichier(s) supprimé(s)")


if __name__ == "__main__":
    # Permet d'exécuter le script directement pour nettoyer les logs
    import sys
    
    retention_days = 30
    if len(sys.argv) > 1:
        try:
            retention_days = int(sys.argv[1])
        except ValueError:
            print(f"Usage: {sys.argv[0]} [retention_days]")
            sys.exit(1)
    
    deleted = cleanup_old_logs(retention_days=retention_days)
    print(f"Suppression de {deleted} fichier(s) de log(s)")

