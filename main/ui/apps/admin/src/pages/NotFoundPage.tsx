import { Link } from 'react-router'

export function NotFoundPage() {
  return (
    <div className="card">
      <div className="card__body" style={{ padding: '48px 24px', textAlign: 'center' }}>
        <h2 className="page-title">页面不存在</h2>
        <p className="page-sub">这个地址没有对应的后台页面。</p>
        <p style={{ marginTop: 20 }}>
          <Link className="btn" to="/works">
            返回作品列表
          </Link>
        </p>
      </div>
    </div>
  )
}
