import { Link } from 'react-router'

import type { PermissionCode } from '@dx-hub/api'

export function ForbiddenPage({ missing }: { missing: PermissionCode[] }) {
  return (
    <div className="card">
      <div className="card__body" style={{ padding: '48px 24px', textAlign: 'center' }}>
        <h2 className="page-title" style={{ marginBottom: 8 }}>
          没有访问权限
        </h2>
        <p className="page-sub">
          当前账号缺少：
          {missing.map((c) => (
            <code key={c} style={{ marginInline: 4 }}>
              {c}
            </code>
          ))}
        </p>
        <p style={{ marginTop: 20 }}>
          <Link className="btn" to="/">
            返回首页
          </Link>
        </p>
      </div>
    </div>
  )
}
