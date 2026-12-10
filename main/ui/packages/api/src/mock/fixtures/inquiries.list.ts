// source: docs/design/mockups/data/admin/inquiries.list.json
import type { InquiryList } from '../../types'

export const inquiriesList = {
  total: 4,
  page: 1,
  size: 20,
  items: [
    {
      id: 1,
      name: '陈先生',
      email: 'chen@example.com',
      project_type: '内容站',
      budget: '2–5 万',
      status: 'new',
      created_at: '2026-12-10T09:12:00Z',
      updated_at: '2026-12-10T09:12:00Z',
    },
    {
      id: 2,
      name: 'L. Wang',
      email: 'l.wang@example.com',
      project_type: '管理后台',
      budget: '5–10 万',
      status: 'new',
      created_at: '2026-12-10T07:40:00Z',
      updated_at: '2026-12-10T07:40:00Z',
    },
    {
      id: 3,
      name: '周女士',
      email: 'zhou@example.com',
      project_type: '前后端一体',
      budget: '2 万以内',
      status: 'following',
      created_at: '2026-12-09T16:05:00Z',
      updated_at: '2026-12-09T17:10:00Z',
    },
    {
      id: 4,
      name: '赵先生',
      email: 'zhao@example.com',
      project_type: '内容站',
      budget: '2 万以内',
      status: 'closed',
      created_at: '2026-11-28T11:22:00Z',
      updated_at: '2026-12-02T08:00:00Z',
    },
  ],
  counts: {
    all: 24,
    new: 3,
    following: 6,
    won: 11,
    closed: 4,
  },
} satisfies InquiryList
