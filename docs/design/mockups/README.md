# dx-hub 视觉稿

公开站与管理后台的可点击静态布局稿。无依赖、无构建步骤，纯 HTML / CSS / JS。

## 启动

在仓库根执行：

```bash
python -m http.server 8788 --directory docs/design/mockups
```

打开 <http://localhost:8788/>。用 HTTP 而非 `file://`，localStorage 行为稳定。

需要真实 404 行为时（可选）：`python docs/design/mockups/dev_server.py`。

## 范围

| 区域 | 页面 |
| --- | --- |
| public | 首页、简历（默认）、简历（非默认）、作品列表、作品详情、博客列表、文章详情、联系、404 |
| admin 业务 | 登录、概览、作品列表/编辑、博客列表/编辑、询盘列表/详情、简历列表/编辑 |
| admin 系统 | 用户列表/编辑、角色列表/权限编辑、菜单、字典类型、字典条目、操作日志 |

admin 共 18 页，其中 login 无外壳，**17 个有外壳页面**支持 `sidebar` / `topnav` 两种摆放方式。

## 可交互清单

| 功能 | 入口 | 说明 |
| --- | --- | --- |
| 明暗主题 | public 导航/页脚、admin 顶栏、login 右上角 | 共用 `localStorage['dxh.ui.theme']`，跨页保持 |
| 布局切换 | admin 顶栏分段控件 | `sidebar` / `topnav` 即时切换并持久化 |
| 侧栏分组折叠 | sidebar 外壳的分组头 | 默认只展开当前页所属分组；其它分组可手动展开/收起，不记忆 |
| 布局接口模拟 | 右下角浮动条 RECON 下拉 | `ok` / `unset` / `fail` / `off`，复现契约分支 |
| 交互态 | `?state=error\|empty\|success` | 登录错误、空表格、表单成功 |
| 简历版本 | `resume.html` / `resume-alt.html` | 非默认版本带提示条 |
| 移动端菜单 | public 汉堡按钮、admin 侧栏抽屉 | Esc 关闭 |
| 导航与权限 | admin 导航来自 `data/admin/menus.list.json` | 按权限过滤、剔除 hidden；`?as=editor` 切换为编辑视角 |
| 页面鉴权 | 任意 admin 页面加 `?as=editor` | 无权限页面显示提示；`data-needs` 控件自动隐藏 |
| 操作日志详情 | `logs.html` 行内「详情」 | 打开 `<dialog>` 展示动作、对象、IP、UA |

## 占位 / 不可用

预览、PDF 生成、文件上传、导出、分页第 2 页之后、设为默认等按钮只演示样式，点击提示「视觉稿：该操作在实现阶段接入」。

## 断点

| 断点 | 行为 |
| --- | --- |
| < 640 | public 导航抽屉；入口卡单列；admin 表格横向滚动、标题列 sticky |
| 640–1023 | public TOC 折叠；admin sidebar 抽屉、topnav 二级折为页签条、编辑器单栏 |
| ≥ 1024 | 完整布局 |

## 数据

页面默认渲染 `data/` 下的 mock fixture，文件名与形状对齐 `contracts/openapi.yaml`：

```text
data/admin/*.json    对应 /api/admin/*
data/public/*.json   对应 /api/public/*
```

- 列表文件带 `{ items, total, page, size }`，单资源为裸对象。
- `assets/data.js` 提供 `DXH_DATA.load(name)`；`assets/admin-data.js` 与 `assets/public-data.js` 负责把数据渲染进现有 DOM。
- **降级**：HTML 里的静态行始终保留。`file://` 打开或 fixture 缺失时 fetch 失败，页面仍显示静态稿；`http.server` 下才由 JSON 覆盖。
- 修改数据或契约后跑 `python scripts/validate-mock-data.py`（需 `pyyaml`、`jsonschema`）。

## 文档

- [布局偏好契约](contracts/layout-preference.md)
- [后台权限模型](contracts/admin-rbac.md)
- [数据模型](../api/data-model.md) · [OpenAPI 契约](../../../contracts/openapi.yaml)
- 本目录不参与 Prettier 格式化（位于 `main/ui` 之外），排版手工维护。

## 待补（backlog）

服务与定价（A5/P1）、关于/动态（A7/P2）、站内搜索、RSS、评论、媒体库、站点配置、数据统计、操作日志，等业务优先级确定后再出稿。
