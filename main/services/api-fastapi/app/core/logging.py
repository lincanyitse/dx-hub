"""日志初始化。"""

from __future__ import annotations

import logging


def configure_logging(level: str) -> None:
    resolved = getattr(logging, level.upper(), None)
    if not isinstance(resolved, int):
        resolved = logging.INFO
    root = logging.getLogger()
    if not root.handlers:
        logging.basicConfig(level=resolved)
    else:
        root.setLevel(resolved)
