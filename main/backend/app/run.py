"""启动入口：在 Windows 上强制 Selector 事件循环（psycopg 异步要求）。

用法：python -m app.run [--port 8000]
"""

from __future__ import annotations

import argparse
import asyncio
import sys

import uvicorn

from app.core.config import get_settings

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--reload", action="store_true")
    args = parser.parse_args()

    settings = get_settings()
    config = uvicorn.Config("app.main:app", host=args.host, port=args.port, reload=args.reload, log_level=settings.log_level.lower())
    server = uvicorn.Server(config)
    # 显式传入工厂，绕过 uvicorn 在 Windows 上默认的 ProactorEventLoop。
    asyncio.run(server.serve(), loop_factory=asyncio.SelectorEventLoop)


if __name__ == "__main__":
    main()
