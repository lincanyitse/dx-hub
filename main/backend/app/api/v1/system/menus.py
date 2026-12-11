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
        if menu.menu_type == "button":
            continue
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
            if visible_only and menu.menu_type == "directory" and not children:
                continue
            nodes.append(_node(menu, children))
        return nodes

    return build(None)


async def _all_menus(session: AsyncSession) -> list[Menu]:
    return list((await session.execute(select(Menu).order_by(Menu.sort_order, Menu.id))).scalars().all())


async def _load(session: AsyncSession, menu_id: int) -> Menu:
    menu = await session.get(Menu, menu_id)
    if menu is None:
        raise AppError(404, "菜单不存在")
    return menu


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
    if body.menu_type == "menu" and not body.path:
        raise AppError(422, "menu 类型必须提供 path")
    if (await session.execute(select(Menu.id).where(Menu.code == body.code).limit(1))).first():
        raise AppError(409, "菜单 code 已存在")
    if body.parent_id is not None and await session.get(Menu, body.parent_id) is None:
        raise AppError(422, "上级菜单不存在")
    menu = Menu(
        parent_id=body.parent_id,
        code=body.code,
        menu_type=body.menu_type,
        label=body.label,
        path=body.path,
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
    if body.parent_id is not None:
        if body.parent_id == id or body.parent_id in _descendants(await _all_menus(session), id):
            raise AppError(409, "上级菜单不能是自身或后代")
        if await session.get(Menu, body.parent_id) is None:
            raise AppError(422, "上级菜单不存在")
        menu.parent_id = body.parent_id
    if body.menu_type is not None:
        menu.menu_type = body.menu_type
    if body.label is not None:
        menu.label = body.label
    if body.path is not None:
        menu.path = body.path
    if body.icon is not None:
        menu.icon = body.icon
    if body.sort_order is not None:
        menu.sort_order = body.sort_order
    if body.permission_code is not None:
        menu.permission_code = body.permission_code
    if body.hidden is not None:
        menu.hidden = body.hidden
    if menu.menu_type == "menu" and not menu.path:
        raise AppError(422, "menu 类型必须提供 path")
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
