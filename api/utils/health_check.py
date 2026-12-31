"""Health checks pour vérifier les dépendances de l'API."""
import os
import logging
import sqlite3
import tempfile
from typing import Dict, Any, Optional, Sequence
from api.config.security_config import get_security_config
from api.app_version import APP_VERSION
from services.configuration_service import DEFAULT_UNITY_DIALOGUES_PATH
from services.gdd_loader import GDDLoader
from services.repositories.sqlite.state import get_database_status

logger = logging.getLogger(__name__)

#: Raison publique par vérification : ``/health`` est anonyme, donc ni chemin ni texte d'erreur.
PUBLIC_REASONS = {
    "config": "Configuration de sécurité à corriger",
    "storage": "Dossier des scènes inaccessible en écriture",
    "database": "Base de données indisponible",
    "gdd_files": "GDD incomplet : fichiers illisibles ou absents",
    "startup": "Démarrage incomplet : voir le journal du serveur",
    "system_prompt": "Prompt système vide ou illisible",
    "skill_catalog": "Catalogue des compétences absent, vide ou illisible",
    "trait_catalog": "Catalogue des traits absent, vide ou illisible",
    "flag_catalog": "Catalogue des flags absent, vide ou illisible",
    "llm_connectivity": "Clé d'API du modèle absente",
}

#: Ce qu'une génération lit hors du GDD, et le fichier à réparer. Sans prompt système elle est
#: refusée ; sans catalogue elle a lieu, moins bien renseignée.
PROMPT_SOURCES = {
    "system_prompt": "config/system_prompts/default.txt",
    "skill_catalog": "data/UnityData/SkillCatalog.csv",
    "trait_catalog": "data/UnityData/TraitCatalog.csv",
    "flag_catalog": "data/UnityData/FlagCatalog.csv",
}


class HealthCheckResult:
    """Résultat d'un health check individuel."""
    
    def __init__(self, name: str, status: str, message: Optional[str] = None, details: Optional[Dict[str, Any]] = None):
        """Initialise un résultat de health check.
        
        Args:
            name: Nom du check.
            status: Statut ("healthy", "degraded", "unhealthy").
            message: Message descriptif (optionnel).
            details: Détails supplémentaires (optionnel).
        """
        self.name = name
        self.status = status
        self.message = message
        self.details = details or {}
    
    def to_dict(self) -> Dict[str, Any]:
        """Convertit le résultat en dictionnaire.
        
        Returns:
            Dictionnaire représentant le résultat.
        """
        result: Dict[str, Any] = {
            "name": self.name,
            "status": self.status
        }
        if self.message:
            result["message"] = self.message
        if self.details:
            result["details"] = self.details
        return result


def check_gdd_files(unreadable_files: Sequence[str] = ()) -> HealthCheckResult:
    """Dit si le GDD est servi en entier.

    Args:
        unreadable_files: Fichiers trouvés illisibles au dernier chargement.

    Returns:
        ``degraded`` si une source manque ou si un fichier est illisible : l'application
        fonctionne, mais les fiches concernées n'arrivent plus dans le contexte.
    """
    issues = [*GDDLoader().missing_sources(), *(f"Fichier illisible : {name}" for name in unreadable_files)]
    if issues:
        return HealthCheckResult(
            name="gdd_files", status="degraded", message="GDD incomplet", details={"issues": issues}
        )
    return HealthCheckResult(name="gdd_files", status="healthy", message="Fichiers GDD lisibles")


def check_prompt_source(name: str, missing: Sequence[str] = ()) -> HealthCheckResult:
    """Dit si une source du prompt (clé de ``PROMPT_SOURCES``) arrive aux générations.

    Args:
        name: Source vérifiée.
        missing: Sources absentes, vides ou illisibles (``ServiceContainer.missing_prompt_sources``).
    """
    if name in missing:
        return HealthCheckResult(
            name=name,
            status="degraded",
            message=PUBLIC_REASONS[name],
            details={"file": PROMPT_SOURCES[name]},
        )
    return HealthCheckResult(name=name, status="healthy", message="Lisible")


def check_startup(failed_steps: Sequence[str] = ()) -> HealthCheckResult:
    """Rappelle les étapes facultatives du démarrage qui ont échoué (``api/startup.py``)."""
    if failed_steps:
        return HealthCheckResult(
            name="startup",
            status="degraded",
            message="Des étapes du démarrage ont échoué",
            details={"failed_steps": list(failed_steps)},
        )
    return HealthCheckResult(name="startup", status="healthy", message="Démarrage complet")


def check_storage() -> HealthCheckResult:
    """Vérifie que le dossier des scènes est accessible en écriture.
    
    Returns:
        HealthCheckResult avec le statut de vérification.
    """
    try:
        storage_dir = DEFAULT_UNITY_DIALOGUES_PATH
        
        # Vérifier que le répertoire existe
        if not storage_dir.exists():
            # Essayer de créer le répertoire
            try:
                storage_dir.mkdir(parents=True, exist_ok=True)
            except Exception as e:
                return HealthCheckResult(
                    name="storage",
                    status="unhealthy",
                    message=f"Impossible de créer le répertoire de stockage: {str(e)}",
                    details={"path": str(storage_dir), "error": str(e)}
                )
        
        if not storage_dir.is_dir():
            return HealthCheckResult(
                name="storage",
                status="unhealthy",
                message="Le chemin de stockage n'est pas un répertoire",
                details={"path": str(storage_dir)}
            )
        
        # Vérifier les permissions en écriture sans laisser de fichier résiduel.
        try:
            with tempfile.TemporaryFile(dir=storage_dir) as temporary_file:
                temporary_file.write(b"health-check")
                temporary_file.flush()
        except Exception as e:
            return HealthCheckResult(
                name="storage",
                status="unhealthy",
                message=f"Pas d'accès en écriture au répertoire de stockage: {str(e)}",
                details={"path": str(storage_dir), "error": str(e)}
            )
        
        return HealthCheckResult(
            name="storage",
            status="healthy",
            message="Répertoire de stockage accessible en écriture",
            details={"path": str(storage_dir)}
        )
    
    except Exception as e:
        logger.exception("Erreur lors de la vérification du stockage")
        return HealthCheckResult(
            name="storage",
            status="unhealthy",
            message=f"Erreur lors de la vérification: {str(e)}",
            details={"error": str(e)}
        )


def check_config() -> HealthCheckResult:
    """Vérifie que les configurations critiques sont chargées.
    
    Returns:
        HealthCheckResult avec le statut de vérification.
    """
    try:
        security_config = get_security_config()
        issues = []
        
        # Vérifier JWT_SECRET_KEY (si en production)
        if security_config.is_production and security_config.jwt_secret_key == "your-secret-key-change-in-production":
            issues.append("JWT_SECRET_KEY utilise la valeur par défaut en production")
        
        if issues:
            return HealthCheckResult(
                name="config",
                status="unhealthy" if security_config.is_production else "degraded",
                message="Problèmes de configuration détectés",
                details={"issues": issues}
            )
        
        return HealthCheckResult(
            name="config",
            status="healthy",
            message="Configuration valide",
            details={"environment": security_config.environment}
        )
    
    except Exception as e:
        logger.exception("Erreur lors de la vérification de la configuration")
        return HealthCheckResult(
            name="config",
            status="unhealthy",
            message=f"Erreur lors de la vérification: {str(e)}",
            details={"error": str(e)}
        )


def check_database() -> HealthCheckResult:
    """Vérifie que la base SQLite est initialisée et accessible."""
    database_status = get_database_status()
    if database_status.ready:
        database_path = database_status.database_path
        if database_path is None or not database_path.is_file():
            return HealthCheckResult(
                name="database",
                status="unhealthy",
                message="Le fichier SQLite n'est plus accessible",
                details={"path": str(database_path) if database_path else None},
            )
        try:
            connection = sqlite3.connect(str(database_path), timeout=1.0)
            try:
                connection.execute("SELECT 1").fetchone()
            finally:
                connection.close()
        except (OSError, sqlite3.Error) as exc:
            logger.error("Sonde SQLite en échec pour %s: %s", database_path, exc)
            return HealthCheckResult(
                name="database",
                status="unhealthy",
                message="La base SQLite n'est plus opérationnelle",
                details={"path": str(database_path), "error": str(exc)},
            )
        return HealthCheckResult(
            name="database",
            status="healthy",
            message="Base SQLite disponible",
            details={"path": str(database_status.database_path)},
        )

    if database_status.error is None:
        return HealthCheckResult(
            name="database",
            status="unhealthy",
            message="Initialisation SQLite en attente du lifespan",
        )

    return HealthCheckResult(
        name="database",
        status="unhealthy",
        message=database_status.error or "Base SQLite non initialisée",
        details={"path": str(database_status.database_path) if database_status.database_path else None},
    )


def check_llm_connectivity() -> HealthCheckResult:
    """Vérifie la connectivité LLM (ping optionnel).
    
    Cette vérification peut être lente et est désactivable via HEALTH_CHECK_LLM_PING.
    
    Returns:
        HealthCheckResult avec le statut de vérification.
    """
    try:
        # Vérifier si le ping est activé
        llm_ping_enabled = os.getenv("HEALTH_CHECK_LLM_PING", "false").lower() in ("true", "1", "yes")
        
        if not llm_ping_enabled:
            return HealthCheckResult(
                name="llm_connectivity",
                status="healthy",
                message="Vérification LLM désactivée (ping non requis)",
                details={"ping_enabled": False}
            )
        
        # Vérifier que la clé API est configurée
        api_key = os.getenv("OPENAI_API_KEY")
        if not api_key:
            return HealthCheckResult(
                name="llm_connectivity",
                status="degraded",
                message="Clé API OpenAI non configurée",
                details={"note": "L'application utilisera DummyLLMClient"}
            )
        
        # Note: Un vrai ping nécessiterait un appel API, ce qui est coûteux
        # Pour l'instant, on vérifie juste que la clé est présente
        # Un ping réel pourrait être ajouté plus tard si nécessaire
        
        return HealthCheckResult(
            name="llm_connectivity",
            status="healthy",
            message="Clé API OpenAI configurée",
            details={"ping_enabled": True, "api_key_present": True}
        )
    
    except Exception as e:
        logger.exception("Erreur lors de la vérification de la connectivité LLM")
        return HealthCheckResult(
            name="llm_connectivity",
            status="degraded",
            message=f"Erreur lors de la vérification: {str(e)}",
            details={"error": str(e)}
        )


def perform_health_checks(
    detailed: bool = False,
    unreadable_gdd_files: Sequence[str] = (),
    startup_failures: Sequence[str] = (),
    missing_prompt_sources: Sequence[str] = (),
) -> Dict[str, Any]:
    """Effectue les health checks.

    Args:
        detailed: Ajoute la vérification du modèle.
        unreadable_gdd_files: Fichiers GDD illisibles au dernier chargement.
        startup_failures: Étapes facultatives du démarrage en échec.
        missing_prompt_sources: Sources du prompt qui n'arrivent pas aux générations.

    Returns:
        État global, raisons publiques, détail par vérification et version servie.
    """
    checks = [
        check_config(),
        check_storage(),
        check_database(),
        check_gdd_files(unreadable_gdd_files),
        check_startup(startup_failures),
        *(check_prompt_source(name, missing_prompt_sources) for name in PROMPT_SOURCES),
    ]
    if detailed:
        checks.append(check_llm_connectivity())

    statuses = {check.status for check in checks}
    overall_status = next(
        (status for status in ("unhealthy", "degraded") if status in statuses), "healthy"
    )
    return {
        "status": overall_status,
        "reasons": [PUBLIC_REASONS[check.name] for check in checks if check.status != "healthy"],
        "checks": [check.to_dict() for check in checks],
        "app_version": APP_VERSION,
    }
