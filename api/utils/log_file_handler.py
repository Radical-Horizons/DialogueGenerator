"""Handler de fichier rotatif pour les logs avec rotation par date."""
import os
import json
import logging
import threading
import time
from pathlib import Path
from datetime import date, datetime, timezone
from typing import Any, BinaryIO, Dict, Optional
from logging.handlers import BaseRotatingHandler

from api.utils.exclusive_file import exclusive
from api.utils.log_cleanup import DAMAGED_LOG_SUFFIX, cleanup_old_logs
from api.utils.timestamps import utc_now_iso

# Fenêtre suffisante pour retrouver le « ] » final malgré du whitespace de fin.
_TAIL_PROBE_BYTES = 64

#: Fichier réservé par un autre processus : sans cette pause, chaque entrée attendrait le verrou.
_BUSY_PAUSE_SECONDS = 5.0


def _warn_from_emit(message: str, *args: Any) -> None:
    """Avertit depuis l'``emit`` d'un handler.

    Depuis Python 3.13, ``Logger.handle`` ignore tout enregistrement émis pendant qu'un
    handler écrit (garde ``_tls.in_progress``) : un ``logger.warning`` ici serait perdu en
    silence. ``callHandlers`` n'a pas cette garde ; le handler qui avertit, lui, s'ignore
    (``_emitting``).
    """
    logger = logging.getLogger(__name__)
    # Pas `isEnabledFor` : en 3.13 il consulte la même garde et répond toujours non ici.
    if logger.disabled or logger.getEffectiveLevel() > logging.WARNING:
        return
    record = logger.makeRecord(logger.name, logging.WARNING, __file__, 0, message, args, None)
    logger.callHandlers(record)


class DateRotatingFileHandler(BaseRotatingHandler):
    """Handler de logging qui écrit dans des fichiers JSON rotatifs par date.
    
    Les logs sont écrits dans des fichiers nommés `logs_YYYY-MM-DD.json`.
    Chaque fichier contient un tableau JSON d'objets log.
    La rotation se fait automatiquement au changement de jour.

    Plusieurs processus peuvent écrire le même fichier (deux serveurs, ou un rechargement) : chaque
    ajout se fait sous verrou. Un fichier abîmé est renommé à côté, jamais effacé.
    """
    
    def __init__(
        self,
        log_dir: str,
        retention_days: int = 30,
        max_file_size_mb: int = 100,
        encoding: Optional[str] = "utf-8"
    ):
        """Initialise le handler.
        
        Args:
            log_dir: Dossier où stocker les fichiers de logs.
            retention_days: Nombre de jours de rétention (défaut: 30).
            max_file_size_mb: Taille maximale d'un fichier en MB avant rotation intra-jour (défaut: 100).
            encoding: Encodage des fichiers (défaut: utf-8).
        """
        self.log_dir = Path(log_dir)
        self.retention_days = retention_days
        self.max_file_size_bytes = max_file_size_mb * 1024 * 1024
        self.encoding = encoding
        self.current_date: Optional[date] = None
        self.current_file_path: Optional[Path] = None
        self._file_handle: Optional[BinaryIO] = None
        # Le handler signale ses propres incidents via `logging`, donc vers lui-même.
        self._emitting = threading.local()
        # Fichier dont l'ouverture a échoué : pas de nouvel essai avant la rotation.
        self._unopenable_path: Optional[Path] = None
        # Fichier réservé par un autre processus : nouvel essai à cette heure (``time.monotonic``).
        self._retry_at = 0.0
        
        # Créer le dossier s'il n'existe pas
        try:
            self.log_dir.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            # Si on ne peut pas créer le dossier, on log vers console uniquement
            logging.getLogger(__name__).error(f"Impossible de créer le dossier de logs {log_dir}: {e}")
            raise
        
        # Initialiser avec la date actuelle
        self._rotate_if_needed()
        
        # Appeler le constructeur parent (sans baseFilename car on gère nous-mêmes)
        # ``delay`` : le flux du parent ne sert pas, et le garder ouvert interdit sous Windows de
        # renommer un fichier abîmé.
        super().__init__(filename=str(self.current_file_path), mode='a', encoding=encoding, delay=True)
    
    def _get_file_path(self, target_date: date) -> Path:
        """Génère le chemin du fichier pour une date donnée.
        
        Args:
            target_date: Date pour laquelle générer le chemin.
            
        Returns:
            Chemin du fichier JSON.
        """
        filename = f"logs_{target_date.isoformat()}.json"
        return self.log_dir / filename
    
    def _rotate_if_needed(self) -> None:
        """Vérifie si une rotation est nécessaire et l'effectue si besoin.
        
        Rotation si :
        - Changement de jour
        - Fichier actuel trop volumineux (> max_file_size_bytes)

        Chaque rotation nettoie le dossier : le worker vit des semaines, le nettoyage du
        démarrage ne suffit pas. L'ouverture initiale n'en est pas une.
        """
        today = date.today()
        
        # Rotation si changement de jour
        if self.current_date != today:
            is_rotation = self.current_date is not None
            self._close_current_file()
            self.current_date = today
            self.current_file_path = self._get_file_path(today)
            self._open_file()
            if is_rotation:
                self.cleanup_old_files()
            return
        
        # Rotation si fichier trop volumineux
        if self.current_file_path and self.current_file_path.exists():
            file_size = self.current_file_path.stat().st_size
            if file_size > self.max_file_size_bytes:
                self._close_current_file()
                self.current_file_path = self._side_path(today)
                self._open_file()
                self.cleanup_old_files()
    
    def _side_path(self, day: date, suffix: str = "") -> Path:
        """Nom daté d'un fichier de plus pour ce jour, que la purge et la lecture reconnaissent."""
        timestamp = datetime.now(timezone.utc).strftime("%H%M%S%f")
        return self.log_dir / f"logs_{day.isoformat()}_{timestamp}{suffix}.json"

    def _open_file(self) -> None:
        """Ouvre le fichier de log actuel, créé au besoin ; un fichier abîmé est mis de côté."""
        if not self.current_file_path:
            return

        try:
            if self._is_damaged(self.current_file_path):
                self._set_aside(self.current_file_path)
            self.current_file_path.touch()
            # Sans tampon : le verrou et l'ajout portent sur le fichier lui-même.
            self._file_handle = open(self.current_file_path, 'r+b', buffering=0)
            self._unopenable_path = None

        except TimeoutError:
            self._pause_while_busy()

        except OSError as e:
            _warn_from_emit("Impossible d'ouvrir le fichier de log %s : %s", self.current_file_path, e)
            self._file_handle = None
            self._unopenable_path = self.current_file_path

    def _pause_while_busy(self) -> None:
        """Suspend le journal quelques secondes : un verrou se rend, le fichier n'est pas perdu."""
        self._close_current_file()
        self._retry_at = time.monotonic() + _BUSY_PAUSE_SECONDS
        _warn_from_emit(
            "Fichier de log réservé par un autre processus (%s) : nouvel essai dans %d s, "
            "les entrées d'ici là n'y seront pas.",
            self.current_file_path, _BUSY_PAUSE_SECONDS,
        )

    def _is_damaged(self, path: Path) -> bool:
        """Dit si un fichier existant n'est plus un tableau JSON ; un fichier vide est neuf.

        Raises:
            OSError: Fichier illisible parce que tenu par un autre : il n'est pas abîmé pour autant.
        """
        if not path.exists():
            return False
        with open(path, 'r+b', buffering=0) as f:
            # Sous verrou : un autre processus est peut-être en train d'écrire la fin du tableau.
            with exclusive(f.fileno()):
                f.seek(0)
                content = f.read()
        if not content:
            return False
        try:
            return not isinstance(json.loads(content.decode(self.encoding or 'utf-8')), list)
        except ValueError:
            return True

    def _set_aside(self, damaged: Path) -> None:
        """Renomme un fichier abîmé ; s'il est tenu par un autre, le journal continue ailleurs."""
        day = self.current_date or date.today()
        kept_as = self._side_path(day, DAMAGED_LOG_SUFFIX)
        try:
            damaged.rename(kept_as)
        except OSError as error:
            self.current_file_path = self._side_path(day)
            _warn_from_emit(
                "Fichier de log abîmé (%s), impossible à renommer (%s) : la suite va dans %s.",
                damaged, error, self.current_file_path.name,
            )
        else:
            _warn_from_emit("Fichier de log abîmé (%s), gardé sous le nom %s.", damaged, kept_as.name)

    def _close_current_file(self) -> None:
        """Ferme le fichier de log actuel."""
        if self._file_handle:
            try:
                self._file_handle.close()
            except IOError:
                pass
            finally:
                self._file_handle = None
    
    def emit(self, record: logging.LogRecord) -> None:
        """Émet un log record vers le fichier.
        
        Args:
            record: Le record de log à écrire.
        """
        # Ses propres avertissements (fichier corrompu, verrouillé) reviennent ici par
        # `logging` : sans cette garde, _open_file → warning → emit → _open_file… jusqu'à
        # la récursion maximale, à chaque enregistrement. Vécu le 2026-11-20 : deux pytest
        # concurrents partageant LOG_DIR, l'un verrouillait le fichier, l'autre semblait figé.
        # L'avertissement atteint toujours les autres handlers (console, caplog).
        if getattr(self._emitting, "active", False):
            return
        self._emitting.active = True
        try:
            # Vérifier si rotation nécessaire
            self._rotate_if_needed()
            
            # Si le fichier n'est pas ouvert, essayer de l'ouvrir (une fois par fichier, sauf s'il
            # est seulement réservé)
            if (
                not self._file_handle
                and self._unopenable_path != self.current_file_path
                and time.monotonic() >= self._retry_at
            ):
                self._open_file()
            
            # Si toujours pas de fichier, fallback vers console
            if not self._file_handle:
                return
            
            # Formater le record en JSON
            log_entry = self._format_record(record)
            
            if not self._append_log_entry(log_entry):
                # Tableau non refermé : rouvrir le met de côté, ou trouve le fichier sain qu'un
                # autre processus vient de recréer.
                self._close_current_file()
                self._open_file()
                self._append_log_entry(log_entry)
            
        except Exception as e:
            # En cas d'erreur, ne pas bloquer l'application
            # Log vers console uniquement
            try:
                import sys
                print(f"Erreur lors de l'écriture du log: {e}", file=sys.stderr)
            except Exception:
                pass  # Dernier recours, ignorer
        finally:
            self._emitting.active = False
    
    def _format_record(self, record: logging.LogRecord) -> Dict[str, Any]:
        """Formate un record de log en dictionnaire JSON.
        
        Args:
            record: Le record de log.
            
        Returns:
            Dictionnaire représentant le log.
        """
        log_data: Dict[str, Any] = {
            "timestamp": utc_now_iso(),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
            "module": record.module,
            "function": record.funcName,
            "line": record.lineno
        }
        
        # Ajouter le contexte enrichi si présent
        if hasattr(record, "request_id"):
            log_data["request_id"] = record.request_id
        if hasattr(record, "user_id"):
            log_data["user_id"] = record.user_id
        if hasattr(record, "endpoint"):
            log_data["endpoint"] = record.endpoint
        if hasattr(record, "method"):
            log_data["method"] = record.method
        if hasattr(record, "status_code"):
            log_data["status_code"] = record.status_code
        if hasattr(record, "duration_ms"):
            log_data["duration_ms"] = record.duration_ms
        if hasattr(record, "environment"):
            log_data["environment"] = record.environment
        
        # Ajouter l'exception si présente
        if record.exc_info:
            log_data["exception"] = self.format(record)
            log_data["exception_type"] = record.exc_info[0].__name__ if record.exc_info[0] else None
        
        # Ajouter les extra fields si présents
        if hasattr(record, "extra_fields"):
            log_data.update(record.extra_fields)
        
        return log_data
    
    def _append_log_entry(self, log_entry: Dict[str, Any]) -> bool:
        """Ajoute une entrée au tableau JSON du fichier courant.

        L'entrée est épissée à la place du « ] » final : le coût ne dépend pas du
        nombre de lignes déjà écrites. La version précédente relisait et réécrivait
        le fichier entier à chaque enregistrement, ce qui rendait le coût d'une
        session quadratique — la CI y perdait plus d'une heure.

        Le fichier reste un tableau JSON valide après chaque écriture : la nouvelle fin recouvre
        l'ancienne en une fois, sans troncature intermédiaire.

        Args:
            log_entry: L'entrée de log à ajouter.

        Returns:
            Faux si le tableau n'est pas refermé (écriture interrompue) : rien n'est écrit.
        """
        handle = self._file_handle
        if not self.current_file_path or not handle:
            return True

        payload = json.dumps(
            log_entry, ensure_ascii=False, separators=(',', ':')
        ).encode(self.encoding or 'utf-8')

        try:
            with exclusive(handle.fileno()):
                size = handle.seek(0, os.SEEK_END)
                if size == 0:
                    handle.write(b'[' + payload + b']')
                    return True
                # Le « ] » final se cherche en ignorant le whitespace de fin : ouvrir
                # data/logs/*.json dans un éditeur pour déboguer suffit à y laisser un
                # saut de ligne, qui n'est pas une corruption.
                queue_len = min(size, _TAIL_PROBE_BYTES)
                handle.seek(size - queue_len)
                queue = handle.read(queue_len)
                depouillee = queue.rstrip(b' \t\r\n')
                if not depouillee.endswith(b']'):
                    return False
                handle.seek(size - (len(queue) - len(depouillee)) - 1)
                # Une entrée est toujours plus longue que la fin sondée : rien ne dépasse derrière.
                separator = b'' if depouillee == b'[]' else b','
                handle.write(separator + payload + b']')
                return True

        except TimeoutError:
            self._pause_while_busy()
            return True

        except OSError as e:
            _warn_from_emit("Erreur lors de l'écriture du log : %s", e)
            self._close_current_file()
            return True

    def close(self) -> None:
        """Ferme le handler et libère les ressources."""
        self._close_current_file()
        super().close()
    
    def doRollover(self) -> None:
        """Effectue une rotation manuelle (appelée par le système de logging).
        
        Note: La rotation est gérée automatiquement par _rotate_if_needed().
        """
        self._rotate_if_needed()
    
    def cleanup_old_files(self) -> int:
        """Supprime les fichiers trop anciens ou en trop (voir ``cleanup_old_logs``).
        
        Returns:
            Nombre de fichiers supprimés.
        """
        return cleanup_old_logs(retention_days=self.retention_days, log_dir=str(self.log_dir))
