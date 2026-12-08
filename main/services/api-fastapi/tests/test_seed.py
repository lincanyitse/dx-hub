from __future__ import annotations

from httpx import ASGITransport, AsyncClient
from sqlalchemy import func, select

from app.cli import _seed
from app.db.models import Post, Skill, Work
from app.db.session import get_sessionmaker
from app.main import create_app


async def _counts() -> tuple[int, int, int]:
    async with get_sessionmaker()() as session:
        works = await session.scalar(select(func.count()).select_from(Work))
        posts = await session.scalar(select(func.count()).select_from(Post))
        skills = await session.scalar(select(func.count()).select_from(Skill))
    return int(works or 0), int(posts or 0), int(skills or 0)


async def test_seed_demo_is_idempotent_and_filters_unpublished() -> None:
    await _seed()
    first = await _counts()
    await _seed()
    assert await _counts() == first

    transport = ASGITransport(app=create_app())
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        works = (await client.get("/api/v1/public/works")).json()["items"]
        posts = (await client.get("/api/v1/public/posts")).json()["items"]
    titles = [item["title"] for item in works] + [item["title"] for item in posts]
    assert "示例作品" in titles
    assert "你好" in titles
    assert "草稿作品" not in titles
    assert "定时文章" not in titles
