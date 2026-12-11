"""字典类型与条目。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require
from app.core.errors import AppError
from app.db.models import AdminUser, DictItem, DictType
from app.db.session import get_session
from app.schemas.system import DictItem as DictItemOut
from app.schemas.system import DictItemInput, DictItemList, DictTypeInput, DictTypeList
from app.schemas.system import DictType as DictTypeOut
from app.services import logs

router = APIRouter(prefix="/admin/dict-types", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


async def _type_row(session: AsyncSession, type_id: int) -> DictType:
    row = await session.get(DictType, type_id)
    if row is None:
        raise AppError(404, "字典类型不存在")
    return row


async def _item_row(session: AsyncSession, item_id: int) -> DictItem:
    row = await session.get(DictItem, item_id)
    if row is None:
        raise AppError(404, "字典条目不存在")
    return row


def _type_out(row: DictType, item_count: int) -> DictTypeOut:
    return DictTypeOut(
        id=row.id,
        code=row.code,
        name=row.name,
        description=row.description,
        is_system=row.is_system,
        status=row.status,
        item_count=item_count,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


def _item_out(row: DictItem) -> DictItemOut:
    return DictItemOut(
        id=row.id,
        type_id=row.type_id,
        value=row.value,
        label=row.label,
        sort_order=row.sort_order,
        is_default=row.is_default,
        status=row.status,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


@router.get("", operation_id="adminListDictTypes", response_model=DictTypeList)
async def list_types(session: Session, _user: AdminUser = Depends(require("dict:read"))) -> DictTypeList:
    rows = (await session.execute(select(DictType).order_by(DictType.id))).scalars().all()
    counts = dict((await session.execute(select(DictItem.type_id, func.count()).group_by(DictItem.type_id))).all())
    return DictTypeList(items=[_type_out(r, counts.get(r.id, 0)) for r in rows])


@router.post("", operation_id="adminCreateDictType", status_code=201, response_model=DictTypeOut)
async def create_type(
    body: DictTypeInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> DictTypeOut:
    if not body.code or not body.name:
        raise AppError(422, "code 与 name 必填")
    if (await session.execute(select(DictType.id).where(DictType.code == body.code).limit(1))).first():
        raise AppError(409, "字典类型 code 已存在")
    row = DictType(code=body.code, name=body.name, description=body.description, status=body.status or "enabled")
    session.add(row)
    await logs.record(
        session, user=user, user_email=user.email, action="dict_type.create", summary=f"新建字典类型 {row.name}", request=request
    )
    await session.commit()
    await session.refresh(row)
    return _type_out(row, 0)


@router.patch("/{id}", operation_id="adminUpdateDictType", response_model=DictTypeOut)
async def update_type(
    id: int,
    body: DictTypeInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> DictTypeOut:
    row = await _type_row(session, id)
    if body.code is not None and body.code != row.code:
        if row.is_system:
            raise AppError(409, "系统字典类型 code 不可修改")
        if (await session.execute(select(DictType.id).where(DictType.code == body.code, DictType.id != id).limit(1))).first():
            raise AppError(409, "字典类型 code 已存在")
        row.code = body.code
    if body.name is not None:
        row.name = body.name
    if body.description is not None:
        row.description = body.description
    if body.status is not None:
        row.status = body.status
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="dict_type.update",
        summary=f"更新字典类型 {row.name}",
        target_type="dict_type",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(row)
    count = (await session.execute(select(func.count()).select_from(DictItem).where(DictItem.type_id == id))).scalar_one()
    return _type_out(row, count)


@router.delete("/{id}", operation_id="adminDeleteDictType", status_code=204)
async def delete_type(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> Response:
    row = await _type_row(session, id)
    if row.is_system:
        raise AppError(409, "系统字典类型不能删除")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="dict_type.delete",
        summary=f"删除字典类型 {row.name}",
        target_type="dict_type",
        target_id=id,
        request=request,
    )
    await session.delete(row)
    await session.commit()
    return Response(status_code=204)


@router.get("/{id}/items", operation_id="adminListDictItems", response_model=DictItemList)
async def list_items(id: int, session: Session, _user: AdminUser = Depends(require("dict:read"))) -> DictItemList:
    await _type_row(session, id)
    rows = (
        (await session.execute(select(DictItem).where(DictItem.type_id == id).order_by(DictItem.sort_order, DictItem.id))).scalars().all()
    )
    return DictItemList(items=[_item_out(r) for r in rows])


async def _clear_other_defaults(session: AsyncSession, type_id: int, item_id: int | None) -> None:
    statement = update(DictItem).where(DictItem.type_id == type_id, DictItem.is_default.is_(True)).values(is_default=False)
    if item_id is not None:
        statement = statement.where(DictItem.id != item_id)
    await session.execute(statement)


@router.post("/{id}/items", operation_id="adminCreateDictItem", status_code=201, response_model=DictItemOut)
async def create_item(
    id: int,
    body: DictItemInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> DictItemOut:
    await _type_row(session, id)
    duplicate = (await session.execute(select(DictItem.id).where(DictItem.type_id == id, DictItem.value == body.value).limit(1))).first()
    if duplicate:
        raise AppError(409, "该类型下已存在相同 value")
    row = DictItem(
        type_id=id,
        value=body.value,
        label=body.label,
        sort_order=body.sort_order or 0,
        is_default=bool(body.is_default),
        status=body.status or "enabled",
    )
    if row.is_default:
        await _clear_other_defaults(session, id, None)
    session.add(row)
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="dict_item.create",
        summary=f"新建字典条目 {row.label}",
        target_type="dict_type",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(row)
    return _item_out(row)


@router.patch("/{id}/items/{item_id}", operation_id="adminUpdateDictItem", response_model=DictItemOut)
async def update_item(
    id: int,
    item_id: int,
    body: DictItemInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> DictItemOut:
    await _type_row(session, id)
    row = await _item_row(session, item_id)
    if row.type_id != id:
        raise AppError(404, "字典条目不存在")
    duplicate = (
        await session.execute(
            select(DictItem.id).where(DictItem.type_id == id, DictItem.value == body.value, DictItem.id != item_id).limit(1)
        )
    ).first()
    if duplicate:
        raise AppError(409, "该类型下已存在相同 value")
    row.value, row.label = body.value, body.label
    if body.sort_order is not None:
        row.sort_order = body.sort_order
    if body.status is not None:
        row.status = body.status
    if body.is_default is not None:
        if body.is_default:
            await _clear_other_defaults(session, id, item_id)
        row.is_default = body.is_default
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="dict_item.update",
        summary=f"更新字典条目 {row.label}",
        target_type="dict_item",
        target_id=item_id,
        request=request,
    )
    await session.commit()
    await session.refresh(row)
    return _item_out(row)


@router.delete("/{id}/items/{item_id}", operation_id="adminDeleteDictItem", status_code=204)
async def delete_item(
    id: int,
    item_id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("dict:manage")),
) -> Response:
    await _type_row(session, id)
    row = await _item_row(session, item_id)
    if row.type_id != id:
        raise AppError(404, "字典条目不存在")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="dict_item.delete",
        summary=f"删除字典条目 {row.label}",
        target_type="dict_item",
        target_id=item_id,
        request=request,
    )
    await session.delete(row)
    await session.commit()
    return Response(status_code=204)
