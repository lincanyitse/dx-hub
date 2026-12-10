import type { Paginated, Tag, WorkList, WorkSummary } from '@dx-hub/api'

export function Pagination({ data, onPage }: { data: Paginated<unknown> | WorkList; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(data.total / Math.max(1, data.size)))
  if (pages <= 1) {
    return (
      <div className="pager">
        <span>共 {data.total} 条</span>
      </div>
    )
  }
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

export function StatusPill({ status }: { status: WorkSummary['status'] }) {
  const label = status === 'published' ? '已发布' : '草稿'
  return <span className={'pill ' + (status === 'published' ? 'pill--published' : 'pill--draft')}>{label}</span>
}

export function TagNames({ tags }: { tags: Tag[] }) {
  if (!tags.length) return <>—</>
  return <>{tags.map((t) => t.name).join('、')}</>
}
