// source: docs/design/mockups/data/admin/inquiry.1.json
import type { InquiryDetail } from '../../types'

export const inquiry1 = {
  id: 1,
  name: '陈先生',
  email: 'chen@example.com',
  project_type: '内容站',
  budget: '2–5 万',
  status: 'new',
  created_at: '2026-12-10T09:12:00Z',
  updated_at: '2026-12-10T09:12:00Z',
  message: '我们是一个三人内容团队，目前用 Notion 写稿、手动复制到网站。希望做一个可以自己发布的博客系统，最好有草稿、预览和定时发布。现有站点是 WordPress，内容大约 120 篇。',
  notes: [
    {
      id: 1,
      body: '已回复报价区间，等待确认。',
      created_at: '2026-12-10T10:02:00Z',
    },
    {
      id: 2,
      body: '初步判断可以在 6 周内交付。',
      created_at: '2026-12-10T09:30:00Z',
    },
  ],
} satisfies InquiryDetail
