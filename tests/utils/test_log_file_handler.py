"""Tests pour le handler de fichier rotatif de logs."""
import builtins
import json
import pytest
import logging
import subprocess
import sys
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch
from api.utils import exclusive_file, log_file_handler
from api.utils.exclusive_file import exclusive
from api.utils.log_file_handler import DateRotatingFileHandler


@pytest.fixture
def tmp_log_dir(tmp_path):
    """Crée un dossier temporaire pour les logs."""
    log_dir = tmp_path / "logs"
    log_dir.mkdir()
    return log_dir


@pytest.fixture
def handler(tmp_log_dir):
    """Crée un handler de test."""
    handler = DateRotatingFileHandler(
        log_dir=str(tmp_log_dir),
        retention_days=30,
        max_file_size_mb=1  # 1MB pour les tests
    )
    yield handler
    handler.close()


def test_handler_creates_file(handler, tmp_log_dir):
    """Teste que le handler crée un fichier de log."""
    logger = logging.getLogger("test")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    
    logger.info("Test message")
    handler.flush()
    
    # Vérifier qu'un fichier a été créé
    today = date.today()
    expected_file = tmp_log_dir / f"logs_{today.isoformat()}.json"
    assert expected_file.exists()
    
    # Vérifier le contenu
    with open(expected_file, 'r', encoding='utf-8') as f:
        logs = json.load(f)
        assert len(logs) == 1
        assert logs[0]["message"] == "Test message"
        assert logs[0]["level"] == "INFO"


def test_handler_rotates_by_date(handler, tmp_log_dir):
    """Teste que le handler fait une rotation au changement de jour."""
    logger = logging.getLogger("test")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    
    # Écrire un log aujourd'hui
    logger.info("Log today")
    handler.flush()
    
    # Vérifier qu'un fichier a été créé pour aujourd'hui
    today = date.today()
    today_file = tmp_log_dir / f"logs_{today.isoformat()}.json"
    assert today_file.exists()
    
    # Simuler le jour suivant en modifiant directement current_date du handler
    # puis en appelant _rotate_if_needed qui détectera le changement
    yesterday = today - timedelta(days=1)
    handler.current_date = yesterday  # Simuler qu'on était hier
    handler._rotate_if_needed()  # Devrait détecter le changement vers today et créer un nouveau fichier
    
    # Écrire un autre log (qui devrait utiliser le fichier d'aujourd'hui)
    logger.info("Log after rotation")
    handler.flush()
    
    # Vérifier que le fichier d'aujourd'hui existe toujours
    assert today_file.exists()
    
    # Le test vérifie que _rotate_if_needed gère correctement le changement de date
    # En pratique, la rotation se fait automatiquement au changement réel de jour


def _set_aside(log_dir: Path) -> list[Path]:
    """Journaux abîmés gardés sous un autre nom."""
    return list(log_dir.glob(f"logs_{date.today().isoformat()}_*_abime.json"))


def test_a_damaged_file_is_kept_at_startup(tmp_log_dir: Path) -> None:
    """Régression : au démarrage, un journal du jour abîmé était supprimé ; ses traces avec lui."""
    damaged = b'[{"message": "avant"}' + b"\0" * 1000 + b"]"
    log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
    log_path.write_bytes(damaged)

    handler = DateRotatingFileHandler(log_dir=str(tmp_log_dir))
    handler.emit(logging.LogRecord("api", logging.INFO, __file__, 1, "après", (), None))
    handler.close()

    [kept] = _set_aside(tmp_log_dir)
    assert kept.read_bytes() == damaged
    assert [entry["message"] for entry in json.loads(log_path.read_text(encoding="utf-8"))] == ["après"]


def test_a_damaged_file_expires_like_the_others(handler, tmp_log_dir: Path) -> None:
    """Le nom gardé porte la date : la purge le comprend."""
    old_day = (date.today() - timedelta(days=35)).isoformat()
    kept = tmp_log_dir / f"logs_{old_day}_101530000000_abime.json"
    kept.write_bytes(b"\0")

    assert handler.cleanup_old_files() == 1
    assert not kept.exists()


def test_an_empty_file_is_not_damaged(tmp_log_dir: Path) -> None:
    """Un autre processus vient de créer le fichier sans y avoir écrit."""
    (tmp_log_dir / f"logs_{date.today().isoformat()}.json").touch()

    DateRotatingFileHandler(log_dir=str(tmp_log_dir)).close()

    assert _set_aside(tmp_log_dir) == []


_WRITER = """
import logging, sys
from api.utils.log_file_handler import DateRotatingFileHandler

handler = DateRotatingFileHandler(log_dir=sys.argv[1])
print("prêt", flush=True)
sys.stdin.readline()
for index in range(300):
    handler.emit(logging.LogRecord("api", logging.INFO, "", 1, f"{sys.argv[2]}-{index}", (), None))
handler.close()
"""


def test_two_processes_keep_each_other_s_entries(tmp_log_dir: Path) -> None:
    """Régression : deux serveurs sur le même journal écrasaient chacun la fin écrite par l'autre."""
    writers = [
        subprocess.Popen(
            [sys.executable, "-X", "utf8", "-c", _WRITER, str(tmp_log_dir), name],
            cwd=Path(__file__).resolve().parents[2],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            encoding="utf-8",
        )
        for name in ("a", "b")
    ]
    for writer in writers:
        assert writer.stdout is not None and writer.stdout.readline().strip() == "prêt"
    for writer in writers:
        assert writer.stdin is not None
        writer.stdin.write("\n")
        writer.stdin.flush()
    for writer in writers:
        writer.communicate(timeout=60)

    [log_path] = tmp_log_dir.iterdir()
    messages = [entry["message"] for entry in json.loads(log_path.read_text(encoding="utf-8"))]
    assert sorted(messages) == sorted(f"{name}-{index}" for name in ("a", "b") for index in range(300))


def test_handler_handles_corrupted_file(handler, tmp_log_dir):
    """Teste que le handler gère les fichiers corrompus."""
    today = date.today()
    log_file = tmp_log_dir / f"logs_{today.isoformat()}.json"
    
    # Créer un fichier corrompu
    with open(log_file, 'w', encoding='utf-8') as f:
        f.write("invalid json{")
    
    logger = logging.getLogger("test")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    
    # Le handler devrait recréer le fichier
    logger.info("Test message")
    handler.flush()
    
    # Vérifier que le fichier est valide maintenant
    with open(log_file, 'r', encoding='utf-8') as f:
        logs = json.load(f)
        assert len(logs) == 1


def test_handler_cleanup_old_files(handler, tmp_log_dir):
    """Teste la suppression des fichiers anciens."""
    # Créer des fichiers de logs pour différentes dates
    old_date = date.today() - timedelta(days=35)
    recent_date = date.today() - timedelta(days=5)
    
    old_file = tmp_log_dir / f"logs_{old_date.isoformat()}.json"
    recent_file = tmp_log_dir / f"logs_{recent_date.isoformat()}.json"
    
    # Créer les fichiers
    with open(old_file, 'w', encoding='utf-8') as f:
        json.dump([{"message": "old"}], f)
    with open(recent_file, 'w', encoding='utf-8') as f:
        json.dump([{"message": "recent"}], f)
    
    # Nettoyer avec rétention de 30 jours
    deleted_count = handler.cleanup_old_files()
    
    # Vérifier que seul le fichier ancien a été supprimé
    assert deleted_count == 1
    assert not old_file.exists()
    assert recent_file.exists()


def test_handler_enriches_log_context(handler, tmp_log_dir):
    """Teste que le handler enrichit les logs avec le contexte."""
    logger = logging.getLogger("test")
    logger.setLevel(logging.INFO)
    logger.addHandler(handler)
    
    # Créer un record avec contexte
    record = logging.LogRecord(
        name="test",
        level=logging.INFO,
        pathname="test.py",
        lineno=42,
        msg="Test message",
        args=(),
        exc_info=None
    )
    record.request_id = "req123"
    record.endpoint = "/api/test"
    record.method = "GET"
    
    handler.emit(record)
    handler.flush()
    
    # Vérifier le contenu
    today = date.today()
    log_file = tmp_log_dir / f"logs_{today.isoformat()}.json"
    with open(log_file, 'r', encoding='utf-8') as f:
        logs = json.load(f)
        assert logs[0]["request_id"] == "req123"
        assert logs[0]["endpoint"] == "/api/test"
        assert logs[0]["method"] == "GET"

def test_append_does_not_rewrite_whole_file(handler, tmp_log_dir):
    """L'ajout d'une entrée ne relit ni ne réécrit le tableau entier.

    Régression : `_append_log_entry` relisait tout le fichier, le parsait, puis le
    réécrivait à chaque enregistrement. Le coût d'une session devenait quadratique —
    la CI backend a dépassé son plafond d'une heure trente alors que la même suite
    tourne en quatre minutes en local.

    On compte les octets qui transitent par le fichier de log, quel que soit le
    descripteur employé : sonder le seul `_file_handle` laisserait passer une
    régression qui rouvrirait le fichier à côté. Le chronomètre est évité, il
    rendrait le test sensible à la charge de la machine.
    """
    logger = logging.getLogger("test_append_cost")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    logger.addHandler(handler)

    for i in range(200):
        logger.info("entrée de garnissage numéro %d", i)
    handler.flush()

    log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
    assert log_path.stat().st_size > 10_000, "le fichier doit peser assez pour qu'une relecture se voie"

    volume = [0]
    real_open = builtins.open

    class _CountingFile:
        """Compte ce qui passe en lecture et en écriture, délègue le reste."""

        def __init__(self, inner):
            self._inner = inner

        def read(self, *args):
            chunk = self._inner.read(*args)
            volume[0] += len(chunk)
            return chunk

        def write(self, data):
            volume[0] += len(data)
            return self._inner.write(data)

        def __getattr__(self, name):
            return getattr(self._inner, name)

        def __enter__(self):
            self._inner.__enter__()
            return self

        def __exit__(self, *args):
            return self._inner.__exit__(*args)

    def counting_open(file, *args, **kwargs):
        handle = real_open(file, *args, **kwargs)
        return _CountingFile(handle) if str(file) == str(log_path) else handle

    with patch("builtins.open", counting_open):
        logger.info("entrée mesurée")
        handler.flush()

    assert volume[0] < 1024, (
        f"{volume[0]} octets transférés pour un seul ajout : le fichier entier est "
        "relu ou réécrit, le coût d'une session redevient quadratique"
    )

    with open(log_path, "r", encoding="utf-8") as f:
        logs = json.load(f)
    assert len(logs) == 201
    assert logs[-1]["message"] == "entrée mesurée"


def test_un_saut_de_ligne_final_nefface_pas_la_journee(handler, tmp_log_dir):
    """Du whitespace en fin de fichier ne doit pas être pris pour une corruption.

    Régression : l'épissure cherchait le « ] » sur le tout dernier octet. Ouvrir
    `data/logs/*.json` dans un éditeur pour déboguer — ce que la règle meta-agent
    demande explicitement de faire — y laisse un saut de ligne final. Le prochain log
    émis repartait alors d'un tableau vide et effaçait toute la journée, sans le
    moindre avertissement.
    """
    logger = logging.getLogger("test_trailing_ws")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    logger.addHandler(handler)

    for i in range(5):
        logger.info("entrée %d", i)
    handler.flush()

    log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
    with open(log_path, "ab") as f:
        f.write(b"\n")

    logger.info("entrée après le saut de ligne")
    handler.flush()

    with open(log_path, "r", encoding="utf-8") as f:
        logs = json.load(f)

    assert len(logs) == 6, "les entrées précédentes ont été effacées"
    assert logs[0]["message"] == "entrée 0"
    assert logs[-1]["message"] == "entrée après le saut de ligne"


def test_un_tableau_vraiment_corrompu_est_signale(handler, tmp_log_dir, caplog):
    """Repartir d'un fichier neuf garde l'ancien, et le dit."""
    logger = logging.getLogger("test_corrompu")
    logger.setLevel(logging.INFO)
    logger.propagate = False
    logger.addHandler(handler)

    logger.info("première entrée")
    handler.flush()

    log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
    with open(log_path, "wb") as f:
        f.write(b'[{"message": "tronqu')

    with caplog.at_level(logging.WARNING):
        logger.info("après la troncature")
        handler.flush()

    with open(log_path, "r", encoding="utf-8") as f:
        logs = json.load(f)
    assert len(logs) == 1

    [kept] = _set_aside(tmp_log_dir)
    assert kept.read_bytes() == b'[{"message": "tronqu'
    assert any(kept.name in message for message in caplog.messages)


def test_fichier_verrouille_ne_fait_pas_boucler_le_handler(handler, tmp_log_dir, monkeypatch):
    """Fichier du jour corrompu et tenu par un autre (verrou Windows) : ni boucle, ni relance.

    Le handler signale l'incident par ``logging`` ; attaché au logger racine comme dans
    l'app, ce signalement lui revenait : _open_file → warning → emit → _open_file… jusqu'à
    la récursion maximale, et ce pour chaque enregistrement. Vécu le 2026-11-20 : deux
    pytest concurrents partageaient LOG_DIR et l'un semblait figé avant même de collecter.
    """
    root = logging.getLogger()
    root.addHandler(handler)
    try:
        handler._close_current_file()
        log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
        log_path.write_bytes(b'[{"message": "tronqu')

        def verrouille(self, *args, **kwargs):
            raise PermissionError(32, "fichier utilisé par un autre processus")

        ouvertures: list[int] = []
        ouvrir = handler._open_file

        def ouverture_comptee() -> None:
            ouvertures.append(1)
            ouvrir()

        monkeypatch.setattr(Path, "rename", verrouille)
        monkeypatch.setattr(handler, "_open_file", ouverture_comptee)

        root.warning("premier enregistrement")
        root.warning("second enregistrement")

        assert len(ouvertures) == 1, "un échec d'ouverture ne se retente qu'à la rotation"
        assert log_path.read_bytes() == b'[{"message": "tronqu', "le fichier d'autrui reste intact"
        [suite] = [path for path in tmp_log_dir.iterdir() if path != log_path]
        messages = [entry["message"] for entry in json.loads(suite.read_text(encoding="utf-8"))]
        assert messages == ["premier enregistrement", "second enregistrement"]
    finally:
        root.removeHandler(handler)


def test_writing_resumes_once_another_process_frees_the_file(handler, tmp_log_dir, monkeypatch, caplog):
    """Régression : deux attentes expirées de suite coupaient le journal jusqu'au lendemain."""
    clock = [1000.0]
    monkeypatch.setattr(log_file_handler.time, "monotonic", lambda: clock[0])
    monkeypatch.setattr(exclusive_file.time, "sleep", lambda seconds: clock.__setitem__(0, clock[0] + 1.0))

    def emit(message: str) -> None:
        handler.emit(logging.LogRecord("api", logging.INFO, __file__, 1, message, (), None))

    emit("avant")
    log_path = tmp_log_dir / f"logs_{date.today().isoformat()}.json"
    with open(log_path, "r+b", buffering=0) as held, exclusive(held.fileno()):
        emit("première attente")
        waited = clock[0]
        emit("pendant la pause")
        assert clock[0] == waited, "une entrée émise pendant la pause n'attend pas le verrou"
        clock[0] += log_file_handler._BUSY_PAUSE_SECONDS
        emit("seconde attente")
    clock[0] += log_file_handler._BUSY_PAUSE_SECONDS
    emit("après")

    messages = [entry["message"] for entry in json.loads(log_path.read_text(encoding="utf-8"))]
    assert messages == ["avant", "après"]
    assert sum("réservé par un autre processus" in message for message in caplog.messages) == 2


def test_rotation_cleans_the_folder(handler, tmp_log_dir, monkeypatch):
    """Un worker qui vit des semaines purge à chaque rotation, pas seulement au démarrage."""
    monkeypatch.setenv("LOG_MAX_TOTAL_SIZE_MB", "1")
    expired = tmp_log_dir / f"logs_{(date.today() - timedelta(days=40)).isoformat()}.json"
    bulky = tmp_log_dir / f"logs_{(date.today() - timedelta(days=1)).isoformat()}.json"
    expired.write_text("[]", encoding="utf-8")
    bulky.write_bytes(b"x" * 1_500_000)

    handler.emit(logging.LogRecord("api", logging.INFO, __file__, 1, "avant minuit", (), None))
    assert expired.exists()
    handler.current_date = date.today() - timedelta(days=1)
    handler.emit(logging.LogRecord("api", logging.INFO, __file__, 1, "nouveau jour", (), None))

    assert [path.name for path in tmp_log_dir.iterdir()] == [f"logs_{date.today().isoformat()}.json"]
    assert "nouveau jour" in handler.current_file_path.read_text(encoding="utf-8")
