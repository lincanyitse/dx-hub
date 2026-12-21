"""备份导出与合并恢复。

导出内容与配置（不含管理员账号、操作日志、构建历史）。恢复按自然键（slug / code）合并：
已存在则更新，不存在则创建；备份里没有的现有数据保留不删。全部在一笔事务内完成。
"""

from __future__ import annotations

import base64
import binascii
import logging
from datetime import datetime
from typing import Any

from sqlalchemy import delete, insert, inspect, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.core.config import Settings
from app.core.errors import AppError
from app.db.models import (
    Category,
    DictItem,
    DictType,
    Inquiry,
    InquiryNote,
    Media,
    Menu,
    Permission,
    Post,
    PostSeries,
    PostTag,
    Resume,
    Role,
    RolePermission,
    SiteBuilderSettings,
    SystemVar,
    Tag,
    Work,
    WorkTag,
)
from app.schemas.backup import (
    BackupCategory,
    BackupCounts,
    BackupData,
    BackupDictItem,
    BackupDictType,
    BackupFile,
    BackupInquiry,
    BackupInquiryNote,
    BackupMedia,
    BackupMenu,
    BackupPermission,
    BackupPost,
    BackupPostSeries,
    BackupRestoreResult,
    BackupResume,
    BackupRole,
    BackupSystemVar,
    BackupTag,
    BackupWork,
)
from app.schemas.content import WorkGalleryItem
from app.schemas.system import SiteBuilderSettingsInput
from app.services import site_builder
from app.services.serialize import utc_now
from app.services.storage import get_storage, resolve_storage_config

logger = logging.getLogger(__name__)

_LOCK_KEY = "dxhub_backup_restore"
_SYSTEM_ROLE_CODES = {"admin"}


# ---- export --------------------------------------------------------------


async def _export_data(session: AsyncSession, settings: Settings) -> BackupData:
    categories = (await session.execute(select(Category).order_by(Category.id))).scalars().all()
    tags = (await session.execute(select(Tag).order_by(Tag.id))).scalars().all()
    works = (await session.execute(select(Work).order_by(Work.id))).scalars().all()
    series_rows = (await session.execute(select(PostSeries).order_by(PostSeries.sort_order, PostSeries.id))).scalars().all()
    posts = (await session.execute(select(Post).order_by(Post.id))).scalars().all()
    resumes = (await session.execute(select(Resume).order_by(Resume.id))).scalars().all()
    inquiries = (await session.execute(select(Inquiry).order_by(Inquiry.id))).scalars().all()
    permissions = (await session.execute(select(Permission).order_by(Permission.sort_order, Permission.code))).scalars().all()
    roles = (await session.execute(select(Role).order_by(Role.id))).scalars().all()
    menus = (await session.execute(select(Menu).order_by(Menu.sort_order, Menu.id))).scalars().all()
    dict_types = (await session.execute(select(DictType).order_by(DictType.id))).scalars().all()
    system_vars = (await session.execute(select(SystemVar).order_by(SystemVar.sort_order, SystemVar.id))).scalars().all()
    media_rows = (await session.execute(select(Media).order_by(Media.id))).scalars().all()
    settings_row = (await session.execute(select(SiteBuilderSettings).order_by(SiteBuilderSettings.id).limit(1))).scalar_one_or_none()

    menu_by_id = {m.id: m.code for m in menus}
    storage_config = await resolve_storage_config(session, settings)

    async def media_out(asset: Media) -> BackupMedia:
        content: str | None = None
        try:
            raw = await get_storage(storage_config, asset.storage).read(asset.stored_name)
            if raw is not None and len(raw) <= storage_config.max_upload_mb * 1024 * 1024:
                content = base64.b64encode(raw).decode("ascii")
        except OSError:
            content = None
        return BackupMedia(
            stored_name=asset.stored_name,
            original_name=asset.original_name,
            mime_type=asset.mime_type,
            size_bytes=asset.size_bytes,
            created_at=asset.created_at,
            content_base64=content,
        )

    return BackupData(
        categories=[BackupCategory(slug=c.slug, name=c.name, sort_order=c.sort_order, created_at=c.created_at) for c in categories],
        tags=[BackupTag(slug=t.slug, name=t.name, color=t.color, created_at=t.created_at) for t in tags],
        works=[
            BackupWork(
                slug=w.slug,
                title=w.title,
                summary=w.summary,
                body_md=w.body_md,
                cover_url=w.cover_url,
                year=w.year,
                role=w.role,
                tech_stack=list(w.tech_stack or []),
                gallery=[WorkGalleryItem(**g) for g in (w.gallery or [])],
                period=w.period,
                external_url=w.external_url,
                status=w.status,  # type: ignore[arg-type]
                sort_order=w.sort_order,
                published_at=w.published_at,
                seo_title=w.seo_title,
                seo_description=w.seo_description,
                tags=[t.slug for t in w.tags],
                created_at=w.created_at,
                updated_at=w.updated_at,
            )
            for w in works
        ],
        post_series=[
            BackupPostSeries(
                slug=s.slug,
                title=s.title,
                summary=s.summary,
                cover_url=s.cover_url,
                status="completed" if s.status == "completed" else "ongoing",
                sort_order=s.sort_order,
                created_at=s.created_at,
                updated_at=s.updated_at,
            )
            for s in series_rows
        ],
        posts=[
            BackupPost(
                slug=p.slug,
                title=p.title,
                body_md=p.body_md,
                cover_url=p.cover_url,
                category=p.category.slug if p.category else None,
                series=p.series.slug if p.series else None,
                series_order=p.series_order,
                status=p.status,  # type: ignore[arg-type]
                published_at=p.published_at,
                seo_title=p.seo_title,
                seo_description=p.seo_description,
                tags=[t.slug for t in p.tags],
                created_at=p.created_at,
                updated_at=p.updated_at,
            )
            for p in posts
        ],
        resumes=[
            BackupResume(
                slug=r.slug,
                name=r.name,
                full_name=r.full_name,
                headline=r.headline,
                language=r.language,  # type: ignore[arg-type]
                email=r.email,
                location=r.location,
                summary=r.summary,
                content=dict(r.content or {}),
                pdf_url=r.pdf_url,
                is_default=r.is_default,
                created_at=r.created_at,
                updated_at=r.updated_at,
            )
            for r in resumes
        ],
        inquiries=[
            BackupInquiry(
                name=i.name,
                email=i.email,
                project_type=i.project_type,
                budget=i.budget,
                message=i.message,
                status=i.status,  # type: ignore[arg-type]
                created_at=i.created_at,
                updated_at=i.updated_at,
                notes=[BackupInquiryNote(body=n.body, created_at=n.created_at) for n in i.notes],
            )
            for i in inquiries
        ],
        permissions=[
            BackupPermission(code=p.code, name=p.name, group_code=p.group_code, group_name=p.group_name, sort_order=p.sort_order)
            for p in permissions
        ],
        roles=[
            BackupRole(
                code=r.code,
                name=r.name,
                description=r.description,
                is_system=r.is_system,
                status=r.status,  # type: ignore[arg-type]
                permissions=[p.code for p in r.permissions],
                updated_at=r.updated_at,
            )
            for r in roles
        ],
        menus=[
            BackupMenu(
                code=m.code,
                parent=menu_by_id.get(m.parent_id) if m.parent_id is not None else None,
                menu_type=m.menu_type,  # type: ignore[arg-type]
                label=m.label,
                path=m.path,
                icon=m.icon,
                sort_order=m.sort_order,
                permission_code=m.permission_code,
                hidden=m.hidden,
                updated_at=m.updated_at,
            )
            for m in menus
        ],
        dict_types=[
            BackupDictType(
                code=dt.code,
                name=dt.name,
                description=dt.description,
                is_system=dt.is_system,
                status=dt.status,  # type: ignore[arg-type]
                updated_at=dt.updated_at,
                items=[
                    BackupDictItem(
                        value=it.value,
                        label=it.label,
                        sort_order=it.sort_order,
                        is_default=it.is_default,
                        status=it.status,  # type: ignore[arg-type]
                        updated_at=it.updated_at,
                    )
                    for it in dt.items
                ],
            )
            for dt in dict_types
        ],
        system_variables=[
            BackupSystemVar(
                code=v.code,
                name=v.name,
                value=v.value,
                value_type=v.value_type,  # type: ignore[arg-type]
                group_code=v.group_code,
                description=v.description,
                is_public=v.is_public,
                is_system=v.is_system,
                status=v.status,  # type: ignore[arg-type]
                sort_order=v.sort_order,
                created_at=v.created_at,
                updated_at=v.updated_at,
            )
            for v in system_vars
        ],
        site_settings=(
            SiteBuilderSettingsInput(
                site_enabled=settings_row.site_enabled,
                schedule_enabled=settings_row.schedule_enabled,
                interval_minutes=settings_row.interval_minutes,
                skip_unchanged=settings_row.skip_unchanged,
                max_retries=settings_row.max_retries,
                build_timeout_minutes=settings_row.build_timeout_minutes,
                schedule_days=list(settings_row.schedule_days or []),
                schedule_start=settings_row.schedule_start,
                schedule_end=settings_row.schedule_end,
                timezone=settings_row.timezone,
            )
            if settings_row is not None
            else None
        ),
        media=[await media_out(m) for m in media_rows],
    )


async def export_backup(session: AsyncSession, settings: Settings) -> BackupFile:
    data = await _export_data(session, settings)
    return BackupFile(format="dxhub-backup", version=1, exported_at=utc_now(), app_version=settings.app_version, data=data)


# ---- restore -------------------------------------------------------------


def _counts() -> BackupCounts:
    zero = {name: 0 for name in BackupCounts.model_fields}
    return BackupCounts(**zero)


def _restore_updated_at(row: Any, value: datetime | None) -> None:
    """原样恢复 updated_at：赋值相等时 SQLAlchemy 不会把它视为变更，onupdate 会改成当前时间；显式标记修改确保写入备份里的时间。

    旧版备份（无 updated_at）导入时保留现有记录的更新时间，避免所有行被刷新成导入时刻；新建记录沿用数据库默认值。
    未修改的行不标脏，避免幂等导入时产生无意义的 UPDATE。
    """
    target = value if value is not None else row.updated_at
    if target is None:
        return
    if target == row.updated_at:
        has_other_changes = any(attr.history.has_changes() for key, attr in inspect(row).attrs.items() if key != "updated_at")
        if not has_other_changes:
            return
        flag_modified(row, "updated_at")
        return
    row.updated_at = target


async def _restore_permissions_and_roles(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    for perm_item in data.permissions:
        perm = await session.get(Permission, perm_item.code)
        if perm is None:
            session.add(
                Permission(
                    code=perm_item.code,
                    name=perm_item.name,
                    group_code=perm_item.group_code,
                    group_name=perm_item.group_name,
                    sort_order=perm_item.sort_order,
                )
            )
        else:
            perm.name = perm_item.name
            perm.group_code = perm_item.group_code
            perm.group_name = perm_item.group_name
            perm.sort_order = perm_item.sort_order
    await session.flush()

    existing_roles = {r.code: r for r in (await session.execute(select(Role))).scalars().all()}
    for role_item in data.roles:
        role = existing_roles.get(role_item.code)
        if role is None:
            role = Role(
                code=role_item.code,
                name=role_item.name,
                description=role_item.description,
                is_system=role_item.is_system,
                status=role_item.status,
            )
            session.add(role)
            existing_roles[role_item.code] = role
            created.roles += 1
        else:
            role.name = role_item.name
            role.description = role_item.description
            updated.roles += 1
        # 系统角色不可降级/停用
        if not role.is_system and role_item.code not in _SYSTEM_ROLE_CODES:
            role.status = role_item.status
        _restore_updated_at(role, role_item.updated_at)
        await session.flush()

        if role.is_system or role_item.code in _SYSTEM_ROLE_CODES:
            continue
        existing_perms = set(
            (await session.execute(select(RolePermission.permission_code).where(RolePermission.role_id == role.id))).scalars()
        )
        wanted = set(role_item.permissions)
        for code in wanted - existing_perms:
            if await session.get(Permission, code) is not None:
                session.add(RolePermission(role_id=role.id, permission_code=code))
        for code in existing_perms - wanted:
            row = await session.get(RolePermission, (role.id, code))
            if row is not None:
                await session.delete(row)
        await session.flush()


async def _restore_taxonomy(
    session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts
) -> tuple[dict[str, Category], dict[str, Tag]]:
    categories = {c.slug: c for c in (await session.execute(select(Category))).scalars().all()}
    for cat_item in data.categories:
        conflict = next((c for c in categories.values() if c.name == cat_item.name and c.slug != cat_item.slug), None)
        if conflict is not None:
            raise AppError(409, f"分类名称「{cat_item.name}」已被「{conflict.slug}」占用")
        category = categories.get(cat_item.slug)
        if category is None:
            category = Category(slug=cat_item.slug, name=cat_item.name, sort_order=cat_item.sort_order)
            if cat_item.created_at is not None:
                category.created_at = cat_item.created_at
            session.add(category)
            categories[cat_item.slug] = category
            created.categories += 1
        else:
            category.name = cat_item.name
            category.sort_order = cat_item.sort_order
            if cat_item.created_at is not None:
                category.created_at = cat_item.created_at
            updated.categories += 1

    tags = {t.slug: t for t in (await session.execute(select(Tag))).scalars().all()}
    for tag_item in data.tags:
        tag_conflict = next((t for t in tags.values() if t.name == tag_item.name and t.slug != tag_item.slug), None)
        if tag_conflict is not None:
            raise AppError(409, f"标签名称「{tag_item.name}」已被「{tag_conflict.slug}」占用")
        tag = tags.get(tag_item.slug)
        if tag is None:
            tag = Tag(slug=tag_item.slug, name=tag_item.name, color=tag_item.color)
            if tag_item.created_at is not None:
                tag.created_at = tag_item.created_at
            session.add(tag)
            tags[tag_item.slug] = tag
            created.tags += 1
        else:
            tag.name = tag_item.name
            tag.color = tag_item.color
            if tag_item.created_at is not None:
                tag.created_at = tag_item.created_at
            updated.tags += 1
    await session.flush()
    return categories, tags


def _apply_work_fields(work: Work, item: BackupWork, categories_ignored: None = None) -> None:
    work.title = item.title
    work.summary = item.summary
    work.body_md = item.body_md
    work.cover_url = item.cover_url
    work.year = item.year
    work.role = item.role
    work.tech_stack = list(item.tech_stack)
    work.gallery = [g.model_dump() for g in item.gallery]
    work.period = item.period
    work.external_url = item.external_url
    work.status = item.status
    work.sort_order = item.sort_order
    work.published_at = item.published_at
    work.seo_title = item.seo_title
    work.seo_description = item.seo_description
    if item.created_at is not None:
        work.created_at = item.created_at
    _restore_updated_at(work, item.updated_at)


async def _restore_works(
    session: AsyncSession, data: BackupData, tags: dict[str, Tag], created: BackupCounts, updated: BackupCounts
) -> None:
    existing = {w.slug: w for w in (await session.execute(select(Work))).scalars().all()}
    pairs: list[tuple[Work, BackupWork]] = []
    for item in data.works:
        missing = [slug for slug in item.tags if slug not in tags]
        if missing:
            raise AppError(422, f"作品「{item.slug}」引用了不存在的标签：{', '.join(missing)}")
        work = existing.get(item.slug)
        if work is None:
            work = Work(slug=item.slug, title=item.title)
            _apply_work_fields(work, item)
            session.add(work)
            created.works += 1
        else:
            _apply_work_fields(work, item)
            updated.works += 1
        pairs.append((work, item))
    await session.flush()
    # 直接同步关联表：新建对象 flush 后集合仍是未加载态，给 ORM relationship 赋值会触发同步懒加载（MissingGreenlet）。
    work_ids = [work.id for work, _ in pairs]
    if work_ids:
        await session.execute(delete(WorkTag).where(WorkTag.work_id.in_(work_ids)))
        links = [{"work_id": work.id, "tag_id": tags[slug].id} for work, item in pairs for slug in dict.fromkeys(item.tags)]
        if links:
            await session.execute(insert(WorkTag).values(links))


async def _restore_series(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> dict[str, PostSeries]:
    existing = {s.slug: s for s in (await session.execute(select(PostSeries))).scalars().all()}
    for item in data.post_series:
        row = existing.get(item.slug)
        if row is None:
            row = PostSeries(slug=item.slug, title=item.title)
            session.add(row)
            existing[item.slug] = row
            created.post_series += 1
        else:
            updated.post_series += 1
        row.title = item.title
        row.summary = item.summary
        row.cover_url = item.cover_url
        row.status = item.status
        row.sort_order = item.sort_order
        if item.created_at is not None:
            row.created_at = item.created_at
        _restore_updated_at(row, item.updated_at)
    await session.flush()
    return existing


async def _restore_posts(
    session: AsyncSession,
    data: BackupData,
    categories: dict[str, Category],
    tags: dict[str, Tag],
    series: dict[str, PostSeries],
    created: BackupCounts,
    updated: BackupCounts,
) -> None:
    existing = {p.slug: p for p in (await session.execute(select(Post))).scalars().all()}
    pairs: list[tuple[Post, BackupPost]] = []
    for item in data.posts:
        if item.category is not None and item.category not in categories:
            raise AppError(422, f"文章「{item.slug}」引用了不存在的分类：{item.category}")
        if item.series is not None and item.series not in series:
            raise AppError(422, f"文章「{item.slug}」引用了不存在的专栏：{item.series}")
        missing = [slug for slug in item.tags if slug not in tags]
        if missing:
            raise AppError(422, f"文章「{item.slug}」引用了不存在的标签：{', '.join(missing)}")
        post = existing.get(item.slug)
        if post is None:
            post = Post(slug=item.slug, title=item.title)
            session.add(post)
            created.posts += 1
        else:
            updated.posts += 1
        post.title = item.title
        post.body_md = item.body_md
        post.cover_url = item.cover_url
        post.category_id = categories[item.category].id if item.category is not None else None
        post.series_id = series[item.series].id if item.series is not None else None
        post.series_order = item.series_order
        post.status = item.status
        post.published_at = item.published_at
        post.seo_title = item.seo_title
        post.seo_description = item.seo_description
        if item.created_at is not None:
            post.created_at = item.created_at
        _restore_updated_at(post, item.updated_at)
        pairs.append((post, item))
    await session.flush()
    post_ids = [post.id for post, _ in pairs]
    if post_ids:
        await session.execute(delete(PostTag).where(PostTag.post_id.in_(post_ids)))
        links = [{"post_id": post.id, "tag_id": tags[slug].id} for post, item in pairs for slug in dict.fromkeys(item.tags)]
        if links:
            await session.execute(insert(PostTag).values(links))


async def _restore_resumes(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    existing = {r.slug: r for r in (await session.execute(select(Resume))).scalars().all()}
    default_item = next((r for r in data.resumes if r.is_default), None)
    if default_item is not None:
        # 先把现有默认取消，再按备份设置新默认（避免部分唯一索引冲突）；不触发 updated_at 刷新。
        await session.execute(
            update(Resume)
            .where(Resume.slug != default_item.slug, Resume.is_default.is_(True))
            .values(is_default=False, updated_at=Resume.updated_at)
        )
        await session.flush()
    for item in data.resumes:
        resume = existing.get(item.slug)
        if resume is None:
            resume = Resume(
                slug=item.slug, name=item.name, full_name=item.full_name, headline=item.headline, language=item.language, email=item.email
            )
            session.add(resume)
            created.resumes += 1
        else:
            updated.resumes += 1
        resume.name = item.name
        resume.full_name = item.full_name
        resume.headline = item.headline
        resume.language = item.language
        resume.email = item.email
        resume.location = item.location
        resume.summary = item.summary
        resume.content = dict(item.content)
        resume.pdf_url = item.pdf_url
        if item.created_at is not None:
            resume.created_at = item.created_at
        if default_item is None:
            resume.is_default = item.is_default
        elif item.slug == default_item.slug:
            resume.is_default = True
        else:
            resume.is_default = False
        _restore_updated_at(resume, item.updated_at)
    await session.flush()


async def _restore_dicts(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    types = {t.code: t for t in (await session.execute(select(DictType))).scalars().all()}
    for item in data.dict_types:
        dt = types.get(item.code)
        if dt is None:
            dt = DictType(code=item.code, name=item.name, description=item.description, is_system=item.is_system, status=item.status)
            session.add(dt)
            types[item.code] = dt
            created.dict_types += 1
        else:
            dt.name = item.name
            dt.description = item.description
            if not dt.is_system:
                dt.status = item.status
            updated.dict_types += 1
        _restore_updated_at(dt, item.updated_at)
        await session.flush()

        default_value = next((it.value for it in item.items if it.is_default), None)
        if default_value is not None:
            await session.execute(
                update(DictItem)
                .where(DictItem.type_id == dt.id, DictItem.value != default_value, DictItem.is_default.is_(True))
                .values(is_default=False, updated_at=DictItem.updated_at)
            )
            await session.flush()
        existing_items = {it.value: it for it in (await session.execute(select(DictItem).where(DictItem.type_id == dt.id))).scalars().all()}
        for it in item.items:
            row = existing_items.get(it.value)
            if row is None:
                row = DictItem(
                    type_id=dt.id, value=it.value, label=it.label, sort_order=it.sort_order, is_default=it.is_default, status=it.status
                )
                session.add(row)
                created.dict_items += 1
            else:
                row.label = it.label
                row.sort_order = it.sort_order
                row.is_default = it.is_default if default_value is not None else False
                row.status = it.status
                updated.dict_items += 1
            _restore_updated_at(row, it.updated_at)
        await session.flush()


async def _restore_inquiries(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    existing = list((await session.execute(select(Inquiry))).scalars().all())
    for item in data.inquiries:
        createdAt = item.created_at
        match = None
        for row in existing:
            if row.email == item.email and (
                (createdAt is not None and row.created_at == createdAt) or (createdAt is None and row.message == item.message)
            ):
                match = row
                break
        if match is None:
            match = Inquiry(
                name=item.name,
                email=item.email,
                project_type=item.project_type,
                budget=item.budget,
                message=item.message,
                status=item.status,
            )
            if createdAt is not None:
                match.created_at = createdAt
            session.add(match)
            existing.append(match)
            created.inquiries += 1
        else:
            match.name = item.name
            match.project_type = item.project_type
            match.budget = item.budget
            match.message = item.message
            match.status = item.status
            updated.inquiries += 1
        _restore_updated_at(match, item.updated_at)
        await session.flush()

        existing_notes: set[tuple[datetime | None, str]] = set(
            (await session.execute(select(InquiryNote.created_at, InquiryNote.body).where(InquiryNote.inquiry_id == match.id))).all()
        )
        for note in item.notes:
            if (note.created_at, note.body) in existing_notes:
                continue
            new_note = InquiryNote(inquiry_id=match.id, body=note.body)
            if note.created_at is not None:
                new_note.created_at = note.created_at
            session.add(new_note)
            existing_notes.add((note.created_at, note.body))
        await session.flush()


async def _restore_menus(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    menus = {m.code: m for m in (await session.execute(select(Menu))).scalars().all()}
    permission_codes = set((await session.execute(select(Permission.code))).scalars())
    for item in data.menus:
        if item.permission_code is not None and item.permission_code not in permission_codes:
            raise AppError(422, f"菜单「{item.code}」引用了不存在的权限码：{item.permission_code}")
        menu = menus.get(item.code)
        if menu is None:
            menu = Menu(code=item.code, menu_type=item.menu_type, label=item.label)
            session.add(menu)
            menus[item.code] = menu
            created.menus += 1
        else:
            updated.menus += 1
        menu.menu_type = item.menu_type
        menu.label = item.label
        menu.path = item.path
        menu.icon = item.icon
        menu.sort_order = item.sort_order
        menu.permission_code = item.permission_code
        menu.hidden = item.hidden
        await session.flush()
    # 第二遍设置父级，并检测环
    parent_of: dict[str, str | None] = {}
    for item in data.menus:
        if item.parent is None:
            parent_of[item.code] = None
            continue
        if item.parent not in menus:
            raise AppError(422, f"菜单「{item.code}」引用了不存在的上级菜单：{item.parent}")
        parent_of[item.code] = item.parent
    for code in parent_of:
        seen: set[str] = set()
        cur: str | None = code
        while cur is not None:
            if cur in seen:
                raise AppError(422, f"菜单层级存在循环：{code}")
            seen.add(cur)
            cur = parent_of.get(cur)
    for item in data.menus:
        menu = menus[item.code]
        menu.parent_id = menus[item.parent].id if item.parent is not None else None
        _restore_updated_at(menu, item.updated_at)
    await session.flush()


async def _restore_site_settings(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    if data.site_settings is None:
        return
    body = data.site_settings
    row = (await session.execute(select(SiteBuilderSettings).order_by(SiteBuilderSettings.id).limit(1))).scalar_one_or_none()
    if row is None:
        row = SiteBuilderSettings()
        session.add(row)
        created.site_settings += 1
    else:
        updated.site_settings += 1
    row.site_enabled = body.site_enabled
    row.schedule_enabled = body.schedule_enabled
    row.interval_minutes = body.interval_minutes
    row.skip_unchanged = body.skip_unchanged
    row.max_retries = body.max_retries
    row.build_timeout_minutes = body.build_timeout_minutes
    row.schedule_days = body.schedule_days
    row.schedule_start = body.schedule_start
    row.schedule_end = body.schedule_end
    row.timezone = body.timezone
    await session.flush()


async def _restore_system_vars(session: AsyncSession, data: BackupData, created: BackupCounts, updated: BackupCounts) -> None:
    existing = {v.code: v for v in (await session.execute(select(SystemVar))).scalars().all()}
    for item in data.system_variables:
        row = existing.get(item.code)
        if row is None:
            row = SystemVar(code=item.code, name=item.name)
            session.add(row)
            existing[item.code] = row
            created.system_variables += 1
        else:
            updated.system_variables += 1
        row.name = item.name
        row.value = item.value
        row.value_type = item.value_type
        row.group_code = item.group_code
        row.description = item.description
        row.is_public = item.is_public
        row.is_system = row.is_system or item.is_system
        row.status = item.status
        row.sort_order = item.sort_order
        if item.created_at is not None:
            row.created_at = item.created_at
        _restore_updated_at(row, item.updated_at)
    await session.flush()


async def _restore_media(session: AsyncSession, data: BackupData, settings: Settings, created: BackupCounts, updated: BackupCounts) -> None:
    storage_config = await resolve_storage_config(session, settings)
    storage = get_storage(storage_config)
    for item in data.media:
        asset = (await session.execute(select(Media).where(Media.stored_name == item.stored_name))).scalar_one_or_none()
        if asset is None:
            asset = Media(
                stored_name=item.stored_name,
                original_name=item.original_name,
                mime_type=item.mime_type,
                size_bytes=item.size_bytes,
                storage=storage_config.backend,
            )
            if item.created_at is not None:
                asset.created_at = item.created_at
            session.add(asset)
            created.media += 1
        else:
            asset.original_name = item.original_name
            asset.mime_type = item.mime_type
            asset.size_bytes = item.size_bytes
            if item.created_at is not None:
                asset.created_at = item.created_at
            updated.media += 1
        if item.content_base64:
            try:
                raw = base64.b64decode(item.content_base64, validate=True)
            except (binascii.Error, ValueError) as exc:
                raise AppError(422, f"媒体「{item.stored_name}」内容不是合法的 base64") from exc
            if len(raw) > storage_config.max_upload_mb * 1024 * 1024:
                raise AppError(422, f"媒体「{item.stored_name}」超过大小上限")
            if not await storage.exists(item.stored_name):
                await storage.put(item.stored_name, raw, item.mime_type)
                asset.storage = storage_config.backend
    await session.flush()


async def restore_backup(session: AsyncSession, settings: Settings, backup: BackupFile) -> BackupRestoreResult:
    data = backup.data
    created = _counts()
    updated = _counts()

    await session.execute(text("SELECT pg_advisory_xact_lock(hashtext(:key))"), {"key": _LOCK_KEY})

    await _restore_permissions_and_roles(session, data, created, updated)
    categories, tags = await _restore_taxonomy(session, data, created, updated)
    await _restore_works(session, data, tags, created, updated)
    series = await _restore_series(session, data, created, updated)
    await _restore_posts(session, data, categories, tags, series, created, updated)
    await _restore_resumes(session, data, created, updated)
    await _restore_dicts(session, data, created, updated)
    await _restore_inquiries(session, data, created, updated)
    await _restore_menus(session, data, created, updated)
    await _restore_site_settings(session, data, created, updated)
    await _restore_system_vars(session, data, created, updated)
    await _restore_media(session, data, settings, created, updated)

    return BackupRestoreResult(created=created, updated=updated)


async def after_restore(settings: Settings, *, triggered_by: str | None) -> None:
    """导入提交后重建公开站：恢复不刷新 updated_at，不能依赖「内容指纹」被动发现变化。"""
    if not site_builder.builder_enabled(settings):
        return
    try:
        await site_builder.request_rebuild(settings, triggered_by=triggered_by)
    except Exception:  # noqa: BLE001
        logger.warning("backup restore: site rebuild trigger failed")
    site_builder.wake_scheduler()
