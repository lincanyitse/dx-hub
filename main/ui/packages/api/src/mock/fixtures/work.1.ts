// source: docs/design/mockups/data/admin/work.1.json
import type { WorkDetail } from '../../types'

export const work1 = {
  id: 1,
  slug: 'self-serve-publisher',
  title: '内容团队的自助发布台',
  summary: '让三位编辑不用再排队找技术，自己完成从草稿到发布的全流程。',
  year: 2026,
  status: 'published',
  sort_order: 1,
  published_at: '2026-05-20T10:00:00Z',
  tags: [
    {
      id: 1,
      slug: 'web-app',
      name: 'Web 应用',
      color: '#2563eb',
    },
    {
      id: 4,
      slug: 'react',
      name: 'React',
      color: '#0ea5e9',
    },
    {
      id: 6,
      slug: 'fastapi',
      name: 'FastAPI',
      color: '#059669',
    },
  ],
  created_at: '2026-04-02T09:12:00Z',
  updated_at: '2026-12-08T14:20:00Z',
  body_md:
    '## 背景\n\n团队每周要发布 15–20 篇内容，但发布流程依赖一位兼职工程师改配置、跑脚本。交接一断，内容就会积压。\n\n## 过程\n\n先用两周把现有流程画成状态机，确认编辑真正需要的是「保存、预览、提交审核、发布」四步。随后以 Markdown 编辑器为中心重做后台，公开站改成静态生成，发布动作落到一次构建上。\n\n## 成果\n\n- 发布周期由 2 天缩短到 20 分钟，无需工程师介入。\n- 公开站首屏 LCP 从 3.8s 降到 1.2s。\n- 交付后 6 个月无阻塞性问题。',
  cover_url: null,
  gallery: [
    {
      url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='500' viewBox='0 0 800 500'%3E%3Crect width='800' height='500' fill='%23f8fafc'/%3E%3Crect width='800' height='56' fill='%231e293b'/%3E%3Crect x='32' y='88' width='736' height='380' rx='8' fill='%23ffffff' stroke='%23cbd5e1'/%3E%3Crect x='56' y='116' width='220' height='20' rx='4' fill='%232563eb'/%3E%3Crect x='56' y='164' width='688' height='48' rx='4' fill='%23eff6ff'/%3E%3Crect x='56' y='228' width='688' height='48' rx='4' fill='%23f1f5f9'/%3E%3Crect x='56' y='292' width='688' height='48' rx='4' fill='%23f1f5f9'/%3E%3C/svg%3E",
      alt: '内容列表：草稿、审核与发布状态一目了然',
    },
    {
      url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='500' viewBox='0 0 800 500'%3E%3Crect width='800' height='500' fill='%23f8fafc'/%3E%3Crect width='800' height='56' fill='%231e293b'/%3E%3Crect x='32' y='88' width='440' height='380' rx='8' fill='%23ffffff' stroke='%23cbd5e1'/%3E%3Crect x='496' y='88' width='272' height='380' rx='8' fill='%23ffffff' stroke='%23cbd5e1'/%3E%3Crect x='56' y='116' width='180' height='16' rx='4' fill='%2394a3b8'/%3E%3Crect x='56' y='152' width='392' height='12' rx='4' fill='%23e2e8f0'/%3E%3Crect x='56' y='176' width='340' height='12' rx='4' fill='%23e2e8f0'/%3E%3Crect x='620' y='412' width='124' height='32' rx='6' fill='%232563eb'/%3E%3C/svg%3E",
      alt: 'Markdown 编辑器与实时发布预览',
    },
  ],
  role: '独立开发：前端、接口、部署',
  tech_stack: ['React', 'TypeScript', 'FastAPI', 'PostgreSQL', 'Docker'],
  period: '2026 年 3 月 – 5 月，约 10 周',
  external_url: null,
  seo_title: '内容团队的自助发布台 — dx-hub',
  seo_description: '一个让编辑独立完成内容发布的后台案例。',
} satisfies WorkDetail
