// source: docs/design/mockups/data/admin/resume.1.json
import type { ResumeDetail } from '../../types'

export const resume1 = {
  id: 1,
  slug: 'main',
  name: '主简历 · 中文',
  full_name: '林澈',
  headline: '前端 / 全栈工程师',
  language: 'zh-CN',
  is_default: true,
  updated_at: '2026-12-08T14:20:00Z',
  email: 'hi@example.com',
  location: '上海',
  summary: '八年 Web 开发经验，做过内容平台、数据工具与设计系统。擅长把模糊的需求收敛成可交付的界面与接口，也愿意在早期产品里直接写后端和部署脚本。',
  content: {
    experiences: [
      {
        period: '2022 — 现在',
        role: '独立开发者',
        org: '自由职业 · 远程',
        highlights: ['为三家内容团队搭建前台站点与后台，交付周期 6–12 周。', '维护一套内部组件库与接口层，减少重复交付约 40%。'],
      },
      {
        period: '2019 — 2022',
        role: '高级前端工程师',
        org: '某内容平台 · 上海',
        highlights: ['负责编辑器与发布链路，首屏性能提升 35%。', '推动设计系统落地，覆盖 12 条业务线。'],
      },
      {
        period: '2017 — 2019',
        role: '前端工程师',
        org: '某数据服务公司 · 杭州',
        highlights: [],
      },
    ],
    education: [
      {
        period: '2013 — 2017',
        degree: '计算机科学 学士',
        school: '某大学',
      },
    ],
    skills: ['TypeScript', 'React', 'Vue', 'Astro', 'Vite', 'UnoCSS', 'Python / FastAPI', 'PostgreSQL', 'Docker', 'CI / CD'],
  },
  pdf_url: null,
  created_at: '2025-01-05T00:00:00Z',
} satisfies ResumeDetail
