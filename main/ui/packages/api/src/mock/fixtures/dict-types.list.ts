// source: docs/design/mockups/data/admin/dict-types.list.json
import type { DictTypeListFixture } from '../../types'

export const dictTypesList = {
  items: [
    {
      id: 1,
      code: 'inquiry_project_type',
      name: '询盘项目类型',
      description: '联系表单的项目类型选项',
      is_system: true,
      status: 'enabled',
      item_count: 4,
      created_at: '2025-01-05T00:00:00Z',
      updated_at: '2025-01-05T00:00:00Z',
    },
    {
      id: 2,
      code: 'inquiry_budget',
      name: '询盘预算范围',
      description: '联系表单的预算选项',
      is_system: true,
      status: 'enabled',
      item_count: 4,
      created_at: '2025-01-05T00:00:00Z',
      updated_at: '2025-01-05T00:00:00Z',
    },
    {
      id: 3,
      code: 'content_tag_suggestion',
      name: '内容标签建议',
      description: '后台编辑时的标签候选',
      is_system: false,
      status: 'enabled',
      item_count: 3,
      created_at: '2026-06-01T08:00:00Z',
      updated_at: '2026-06-01T08:00:00Z',
    },
  ],
} satisfies DictTypeListFixture
