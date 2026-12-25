"""菜单管理、导航树与布局偏好。"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import current_user, require
from app.core.errors import AppError
from app.db.models import AdminUser, LayoutPreference, Menu
from app.db.session import get_session
from app.schemas.system import LayoutPreference as LayoutOut
from app.schemas.system import MenuInput, MenuNode, MenuTree, NavigationTree
from app.services import logs
from app.services.authz import effective_permissions, has_permission
from app.services.repository import ensure_unique, load_or_404

router = APIRouter(prefix="/admin", tags=["System"])

Session = Annotated[AsyncSession, Depends(get_session)]


def _node(menu: Menu, children: list[MenuNode]) -> MenuNode:
    return MenuNode(
        id=menu.id,
        code=menu.code,
        menu_type=menu.menu_type,
        label=menu.label,
        parent_id=menu.parent_id,
        path=menu.path,
        icon=menu.icon,
        sort_order=menu.sort_order,
        permission_code=menu.permission_code,
        hidden=menu.hidden,
        children=children,
    )


def _tree(menus: list[Menu], visible_only: bool = False, permissions: set[str] | None = None) -> list[MenuNode]:
    allowed: list[Menu] = []
    for menu in menus:
        if visible_only:
            if menu.hidden:
                continue
            if menu.permission_code and permissions is not None and not has_permission(permissions, menu.permission_code):
                continue
        allowed.append(menu)

    by_parent: dict[int | None, list[Menu]] = {}
    for menu in sorted(allowed, key=lambda m: (m.sort_order, m.id)):
        by_parent.setdefault(menu.parent_id, []).append(menu)

    def build(parent_id: int | None) -> list[MenuNode]:
        nodes: list[MenuNode] = []
        for menu in by_parent.get(parent_id, []):
            children = build(menu.id)
            if visible_only and menu.menu_type in ("module", "group") and not children:
                continue
            nodes.append(_node(menu, children))
        return nodes

    return build(None)


_ALLOWED_CHILD_TYPES: dict[str, set[str]] = {
    "module": {"group"},
    "group": {"service"},
    "service": {"button"},
    "button": set(),
}
_TYPE_LABELS = {"module": "模块", "group": "分组", "service": "服务", "button": "按钮权限点"}
_EXPECTED_PARENT_TYPE = {"group": "module", "service": "group", "button": "service"}


async def _validate_menu_spec(session: AsyncSession, menu_type: str, parent_id: int | None, path: str | None) -> str | None:
    """校验模块/分组/服务/按钮的严格三层挂载规则，返回规整后的 path（非服务一律 None）。"""
    if menu_type == "module":
        if parent_id is not None:
            raise AppError(422, "模块必须是一级节点，不能指定上级")
        return None
    label = _TYPE_LABELS.get(menu_type, menu_type)
    if parent_id is None:
        raise AppError(422, f"{label}必须指定上级节点")
    parent = await session.get(Menu, parent_id)
    if parent is None:
        raise AppError(404, "上级菜单不存在")
    expected = _EXPECTED_PARENT_TYPE.get(menu_type)
    if parent.menu_type != expected:
        raise AppError(422, f"{label}的父节点必须是{_TYPE_LABELS.get(expected or '', '')}")
    if menu_type == "service":
        if not path or not path.strip():
            raise AppError(422, "服务类型必须提供 path")
        return path.strip()
    return None


async def _all_menus(session: AsyncSession) -> list[Menu]:
    return list((await session.execute(select(Menu).order_by(Menu.sort_order, Menu.id))).scalars().all())


async def _load(session: AsyncSession, menu_id: int) -> Menu:
    return await load_or_404(session, Menu, menu_id, "菜单")


@router.get("/menus", operation_id="adminListMenus", response_model=MenuTree)
async def list_menus(session: Session, _user: AdminUser = Depends(require("menu:read"))) -> MenuTree:
    return MenuTree(items=_tree(await _all_menus(session)))


@router.get("/navigation", operation_id="adminNavigation", response_model=NavigationTree)
async def navigation(session: Session, user: AdminUser = Depends(current_user)) -> NavigationTree:
    permissions = set(effective_permissions(user.roles))
    return NavigationTree(items=_tree(await _all_menus(session), visible_only=True, permissions=permissions))


def _descendants(menus: list[Menu], root_id: int) -> set[int]:
    children: dict[int | None, list[int]] = {}
    for menu in menus:
        children.setdefault(menu.parent_id, []).append(menu.id)
    result: set[int] = set()
    stack = [root_id]
    while stack:
        current = stack.pop()
        for child in children.get(current, []):
            result.add(child)
            stack.append(child)
    return result


@router.post("/menus", operation_id="adminCreateMenu", status_code=201, response_model=MenuNode)
async def create_menu(
    body: MenuInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("menu:manage")),
) -> MenuNode:
    if not body.code or not body.label or not body.menu_type:
        raise AppError(422, "code、label、menu_type 必填")
    clean_path = await _validate_menu_spec(session, body.menu_type, body.parent_id, body.path)
    await ensure_unique(session, Menu.code, body.code, message="菜单 code 已存在")
    menu = Menu(
        parent_id=body.parent_id,
        code=body.code,
        menu_type=body.menu_type,
        label=body.label,
        path=clean_path,
        icon=body.icon,
        sort_order=body.sort_order or 0,
        permission_code=body.permission_code,
        hidden=bool(body.hidden),
    )
    session.add(menu)
    await logs.record(session, user=user, user_email=user.email, action="menu.create", summary=f"新建菜单 {menu.label}", request=request)
    await session.commit()
    await session.refresh(menu)
    return _node(menu, [])


@router.patch("/menus/{id}", operation_id="adminUpdateMenu", response_model=MenuNode)
async def update_menu(
    id: int,
    body: MenuInput,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("menu:manage")),
) -> MenuNode:
    menu = await _load(session, id)
    if body.code is not None and body.code != menu.code:
        raise AppError(409, "菜单 code 不可修改")
    fields = body.model_fields_set
    new_type = body.menu_type if body.menu_type is not None else menu.menu_type
    new_parent_id = body.parent_id if "parent_id" in fields else menu.parent_id
    raw_path = body.path if "path" in fields else menu.path
    if new_parent_id is not None and new_parent_id != menu.parent_id:
        if new_parent_id == id or new_parent_id in _descendants(await _all_menus(session), id):
            raise AppError(409, "上级菜单不能是自身或后代")
    if new_type != menu.menu_type:
        child_types = set((await session.execute(select(Menu.menu_type).where(Menu.parent_id == id))).scalars().all())
        if not child_types <= _ALLOWED_CHILD_TYPES.get(new_type, set()):
            raise AppError(422, "存在与目标类型层级不兼容的子节点，请先调整子节点")
    clean_path = await _validate_menu_spec(session, new_type, new_parent_id, raw_path)
    menu.menu_type = new_type
    menu.parent_id = new_parent_id
    menu.path = clean_path
    if body.label is not None:
        menu.label = body.label
    if body.icon is not None:
        menu.icon = body.icon
    if body.sort_order is not None:
        menu.sort_order = body.sort_order
    if "permission_code" in fields:
        menu.permission_code = body.permission_code
    if body.hidden is not None:
        menu.hidden = body.hidden
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="menu.update",
        summary=f"更新菜单 {menu.label}",
        target_type="menu",
        target_id=id,
        request=request,
    )
    await session.commit()
    await session.refresh(menu)
    return _node(menu, [])


@router.delete("/menus/{id}", operation_id="adminDeleteMenu", status_code=204)
async def delete_menu(
    id: int,
    request: Request,
    session: Session,
    user: AdminUser = Depends(require("menu:manage")),
) -> Response:
    menu = await _load(session, id)
    has_child = (await session.execute(select(Menu.id).where(Menu.parent_id == id).limit(1))).first()
    if has_child:
        raise AppError(409, "存在子菜单，不能删除")
    await logs.record(
        session,
        user=user,
        user_email=user.email,
        action="menu.delete",
        summary=f"删除菜单 {menu.label}",
        target_type="menu",
        target_id=id,
        request=request,
    )
    await session.delete(menu)
    await session.commit()
    return Response(status_code=204)


@router.get("/preferences/layout", operation_id="adminGetLayoutPreference", response_model=LayoutOut)
async def get_layout(session: Session, user: AdminUser = Depends(current_user)) -> LayoutOut:
    pref = await session.get(LayoutPreference, user.id)
    if pref is None:
        raise AppError(404, "尚未设置布局偏好")
    return LayoutOut(layout=pref.layout)


@router.put("/preferences/layout", operation_id="adminSetLayoutPreference", response_model=LayoutOut)
async def set_layout(
    body: LayoutOut,
    session: Session,
    user: AdminUser = Depends(current_user),
) -> LayoutOut:
    pref = await session.get(LayoutPreference, user.id)
    if pref is None:
        session.add(LayoutPreference(user_id=user.id, layout=body.layout))
    else:
        pref.layout = body.layout
    await session.commit()
    return LayoutOut(layout=body.layout)
