"""命令行：创建管理员与演示数据。"""

from __future__ import annotations

import argparse
import asyncio
import sys
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.db.models import Post, Skill, Work
from app.db.session import get_sessionmaker
from app.services.auth import create_admin
from app.services.content import ensure_slug, get_or_create_profile, save_row, upsert_tag


async def _create_admin(email: str, password: str) -> None:
    session = get_sessionmaker()()
    async with session:
        await create_admin(session, email, password)
    print(f"已创建管理员 {email}")


async def _seed() -> None:
    session = get_sessionmaker()()
    async with session:
        profile = await get_or_create_profile(session)
        profile.name = "独阋"
        profile.headline = "独立开发者"
        profile.bio = "用作品和文章建立信任。"
        skill = await session.scalar(select(Skill).where(Skill.name == "TypeScript"))
        if skill is None:
            session.add(Skill(name="TypeScript", group_name="前端", featured=True, sort_order=1))
        published = await session.scalar(select(Work).where(Work.slug == "sample-work"))
        if published is None:
            tag = await upsert_tag(session, "Web", "web")
            work = Work(
                slug=ensure_slug("sample-work"),
                title="示例作品",
                summary="已发布的示例。",
                meta_description="已发布作品的描述",
                status="published",
                published_at=datetime.now(UTC) - timedelta(days=1),
                featured=True,
            )
            work.tags = [tag]
            await save_row(session, work)
        else:
            await session.commit()
        draft = await session.scalar(select(Work).where(Work.slug == "draft-work"))
        if draft is None:
            await save_row(session, Work(slug="draft-work", title="草稿作品", status="draft"))
        future = await session.scalar(select(Post).where(Post.slug == "future-post"))
        if future is None:
            await save_row(
                session,
                Post(
                    slug="future-post",
                    title="定时文章",
                    meta_description="还没到发布时间",
                    body_md="稍后可见",
                    status="published",
                    published_at=datetime.now(UTC) + timedelta(days=2),
                ),
            )
        live = await session.scalar(select(Post).where(Post.slug == "hello-post"))
        if live is None:
            await save_row(
                session,
                Post(
                    slug="hello-post",
                    title="你好",
                    summary="第一篇文章",
                    meta_description="已发布文章",
                    body_md="# 你好\n\n这是一篇已发布的文章。",
                    status="published",
                    published_at=datetime.now(UTC) - timedelta(hours=1),
                ),
            )
        await session.commit()
    print("演示数据已写入")


def main() -> None:
    if sys.platform == "win32":
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)
    create = sub.add_parser("create-admin")
    create.add_argument("--email", required=True)
    create.add_argument("--password", required=True)
    sub.add_parser("seed-demo")
    reset = sub.add_parser("reset-password")
    reset.add_argument("--email", required=True)
    reset.add_argument("--password", required=True)
    args = parser.parse_args()
    get_settings()
    if args.command == "create-admin":
        asyncio.run(_create_admin(args.email, args.password))
    elif args.command == "seed-demo":
        asyncio.run(_seed())
    elif args.command == "reset-password":
        asyncio.run(_reset(args.email, args.password))


async def _reset(email: str, password: str) -> None:
    from app.core.security import hash_password
    from app.db.models import AdminUser

    session = get_sessionmaker()()
    async with session:
        user = await session.scalar(select(AdminUser).where(AdminUser.email == email))
        if user is None:
            raise SystemExit("管理员不存在")
        user.password_hash = hash_password(password)
        await session.commit()
    print("密码已重置")


if __name__ == "__main__":
    main()
