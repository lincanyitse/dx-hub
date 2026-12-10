import type { InquiryStatus, Paginated, Tag } from '@dx-hub/api'

export function Pagination({ data, onPage }: { data: Paginated<unknown>; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(data.total / Math.max(1, data.size)))
  if (pages <= 1)
    return (
      <div className="pager">
        <span>共 {data.total} 条</span>
      </div>
    )
  return (
    <div className="pager">
      <span>共 {data.total} 条</span>
      <div className="pager__pages">
        {Array.from({ length: pages }, (_, i) => i + 1).map((p) => (
          <button className={p === data.page ? 'is-on' : ''} key={p} onClick={() => onPage(p)} type="button">
            {p}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Post/Work state: published + future date reads as scheduled. */
export function contentState(status: 'draft' | 'published', publishedAt: string | null | undefined): 'draft' | 'published' | 'scheduled' {
  if (status !== 'published') return 'draft'
  if (publishedAt && new Date(publishedAt) > new Date()) return 'scheduled'
  return 'published'
}

const CONTENT_LABEL = { draft: '草稿', published: '已发布', scheduled: '定时发布' }
const CONTENT_CLASS = { draft: 'pill--draft', published: 'pill--published', scheduled: '' }

export function ContentPill({ status, publishedAt }: { status: 'draft' | 'published'; publishedAt?: string | null }) {
  const state = contentState(status, publishedAt)
  return <span className={'pill ' + CONTENT_CLASS[state]}>{CONTENT_LABEL[state]}</span>
}

const INQUIRY_LABEL: Record<InquiryStatus, string> = {
  new: '新',
  following: '跟进',
  won: '成交',
  closed: '关闭',
}
const INQUIRY_CLASS: Record<InquiryStatus, string> = {
  new: 'pill--new',
  following: '',
  won: 'pill--published',
  closed: 'pill--closed',
}

export function InquiryPill({ status }: { status: InquiryStatus }) {
  return <span className={'pill ' + INQUIRY_CLASS[status]}>{INQUIRY_LABEL[status]}</span>
}

export function TagNames({ tags }: { tags: Tag[] }) {
  if (!tags.length) return <>—</>
  return <>{tags.map((t) => t.name).join('、')}</>
}

export function EnabledPill({ status }: { status: 'enabled' | 'disabled' }) {
  return <span className={'pill ' + (status === 'enabled' ? 'pill--published' : '')}>{status === 'enabled' ? '启用' : '禁用'}</span>
}
