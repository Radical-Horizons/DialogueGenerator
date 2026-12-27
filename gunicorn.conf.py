"""Configuration de gunicorn, la même sur le serveur et dans les tests.

    gunicorn -c gunicorn.conf.py api.main:app

L'adresse d'écoute se change en ligne de commande (``--bind``), pas ici.
"""

from pathlib import Path

# Un seul worker, jamais recyclé : les générations payées et leurs flux SSE vivent dans sa
# mémoire. Un second worker répondrait 404 aux flux du premier, un recyclage les couperait.
workers = 1
max_requests = 0
max_requests_jitter = 0

worker_class = "uvicorn_worker.UvicornWorker"

# Boucle locale seulement : c'est nginx qui est exposé.
bind = "127.0.0.1:4242"

timeout = 300

accesslog = "-"
errorlog = "-"
loglevel = "info"

proc_name = "dialogue-generator-api"

chdir = str(Path(__file__).resolve().parent)

preload_app = True
