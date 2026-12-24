"""Cache LRU dont une lecture se fait doubler par un autre fil, pour prouver qu'un verrou la protège."""
from __future__ import annotations

import threading
from collections import OrderedDict
from typing import Any, Callable, Optional

_RIVAL_HEADSTART_SECONDS = 0.5


class RacingCache(OrderedDict):
    """Dès que ``rival`` est posé, la lecture suivante qui trouve son entrée le lance dans un autre fil.

    Sans verrou, ``rival`` va au bout avant que la lecture reprenne ; avec, il attend qu'elle finisse.
    """

    rival: Optional[Callable[[], None]] = None
    rival_thread: Optional[threading.Thread] = None

    def get(self, key: Any, default: Any = None) -> Any:
        """Lit une entrée, puis laisse passer ``rival`` une seule fois."""
        found = super().get(key, default)
        if found is not None and self.rival is not None:
            self.rival_thread = threading.Thread(target=self.rival)
            self.rival = None
            self.rival_thread.start()
            self.rival_thread.join(timeout=_RIVAL_HEADSTART_SECONDS)
        return found
