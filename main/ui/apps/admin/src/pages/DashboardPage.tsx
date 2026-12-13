import { Link } from 'react-router'

import { useAuth } from '@/auth/useAuth'
import { SiteBuildCard } from '@/components/SiteBuildCard'
import { InquiryPill } from '@/components/table'
import { fmtDateTime } from '@/lib/format'
import { useAsync } from '@/lib/useAsync'

export function DashboardPage() {
  const { client } = useAuth()
  const { data, error, loading } = useAsync(() => (client ? client.dashboard() : Promise.resolve(null)), [client])

  if (loading) return <p className="muted">加载中…</p>
  if (error) return <p className="error">{error}</p>
  if (!data) return null

  const cards = [
    { label: '作品', value: data.counts.works, to: '/works' },
    { label: '文章', value: data.counts.posts, to: '/posts' },
    { label: '简历', value: data.counts.resumes, to: '/resumes' },
    { label: '询盘', value: data.counts.inquiries, to: '/inquiries' },
  ]

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">Overview</p>
          <h1>概览</h1>
        </div>
      </header>

      <div className="grid gap-4" style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
        {cards.map((card) => (
          <Link className="card" key={card.label} style={{ display: 'block', padding: 20, textDecoration: 'none' }} to={card.to}>
            <span className="muted" style={{ fontSize: 13 }}>
              {card.label}
            </span>
            <strong style={{ display: 'block', fontSize: 32, marginTop: 4 }}>{card.value}</strong>
          </Link>
        ))}
      </div>

      <SiteBuildCard />

      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', marginTop: 24 }}>
        <section className="card">
          <div className="card__head">
            <h2>最近询盘</h2>
            <Link to="/inquiries">全部 →</Link>
          </div>
          <div className="card__body">
            {data.recent_inquiries.length === 0 ? <p className="muted">还没有询盘。</p> : null}
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.recent_inquiries.map((item) => (
                <li key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                  <Link style={{ flex: 1 }} to={`/inquiries/${item.id}`}>
                    {item.name}
                  </Link>
                  <InquiryPill status={item.status} />
                  <span className="muted" style={{ fontSize: 12 }}>
                    {fmtDateTime(item.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="card">
          <div className="card__head">
            <h2>最近操作</h2>
            <Link to="/system/logs">全部 →</Link>
          </div>
          <div className="card__body">
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.recent_logs.map((log) => (
                <li key={log.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
                  <span style={{ flex: 1 }}>{log.summary}</span>
                  <span className="muted" style={{ fontSize: 12 }}>
                    {fmtDateTime(log.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  )
}
