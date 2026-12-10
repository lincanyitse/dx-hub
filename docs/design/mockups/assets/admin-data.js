// admin-data.js — render admin list/editor pages from mock fixtures.
// Keeps the static HTML as fallback: only replaces DOM when a fixture loads.
;(function () {
  var D = window.DXH_DATA
  if (!D) return
  var page = document.body.getAttribute('data-page') || ''

  function setRows(html) {
    var tbody = document.querySelector('[data-table-body]')
    if (tbody) tbody.innerHTML = html
  }

  function setTotal(total) {
    var el = document.querySelector('[data-total]')
    if (el && total != null) el.textContent = '共 ' + total + ' 条'
  }

  function setVal(sel, v) {
    var el = document.querySelector(sel)
    if (el && v != null) el.value = v
  }

  function statusPill(status) {
    return D.pill(D.STATUS_LABEL, D.STATUS_CLASS, status)
  }

  function inquiryPill(status) {
    return D.pill(D.INQUIRY_LABEL, D.INQUIRY_CLASS, status)
  }

  function actionCell(editHref, extra) {
    return (
      '<td><div class="row-actions"><a href="' +
      editHref +
      '">编辑</a>' +
      (extra ||
        '<button type="button" data-placeholder>预览</button>' +
          '<button type="button" class="danger" data-placeholder>删除</button>') +
      '</div></td>'
    )
  }

  var RENDERERS = {
    works: function () {
      D.load('admin/works.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (w) {
              return (
                '<tr><td><input type="checkbox" aria-label="选择" /></td>' +
                '<td class="cell-title"><a href="work-editor.html">' + D.esc(w.title) + '</a></td>' +
                '<td>' + D.tagNames(w.tags) + '</td>' +
                '<td>' + statusPill(w.status) + '</td>' +
                '<td class="num">' + w.sort_order + '</td>' +
                '<td class="num">' + D.fmtDateTime(w.updated_at) + '</td>' +
                actionCell('work-editor.html') +
                '</tr>'
              )
            })
            .join(''),
        )
        setTotal(data.total)
      })
    },

    blog: function () {
      D.load('admin/posts.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (p) {
              return (
                '<tr><td><input type="checkbox" aria-label="选择" /></td>' +
                '<td class="cell-title"><a href="post-editor.html">' + D.esc(p.title) + '</a></td>' +
                '<td>' + (p.category ? D.esc(p.category.name) : '—') + '</td>' +
                '<td>' + statusPill(D.postState(p)) + '</td>' +
                '<td class="num">' + (p.reading_minutes == null ? '—' : p.reading_minutes + ' 分钟') + '</td>' +
                '<td class="num">' + D.fmtDateTime(p.published_at) + '</td>' +
                actionCell('post-editor.html') +
                '</tr>'
              )
            })
            .join(''),
        )
        setTotal(data.total)
      })
    },

    inquiries: function () {
      D.load('admin/inquiries.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (q) {
              return (
                '<tr><td><a href="inquiry-detail.html">' + D.esc(q.name) + '</a></td>' +
                '<td>' + D.esc(q.email) + '</td>' +
                '<td>' + D.esc(q.project_type) + '</td>' +
                '<td>' + D.esc(q.budget) + '</td>' +
                '<td>' + inquiryPill(q.status) + '</td>' +
                '<td class="num">' + D.fmtDateTime(q.created_at) + '</td>' +
                '<td><div class="row-actions"><a href="inquiry-detail.html">查看</a></div></td>' +
                '</tr>'
              )
            })
            .join(''),
        )
        setTotal(data.total)
        Object.keys(data.counts || {}).forEach(function (k) {
          var chip = document.querySelector('[data-count="' + k + '"]')
          if (chip) chip.textContent = data.counts[k]
        })
      })
    },

    'resume-list': function () {
      D.load('admin/resumes.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (r) {
              return (
                '<tr' + (r.is_default ? ' class="is-highlight"' : '') + '>' +
                '<td class="cell-title"><a href="resume-editor.html">' + D.esc(r.name) + '</a></td>' +
                '<td>' + D.esc(r.language) + ' · ' + D.esc(r.headline) + '</td>' +
                '<td>' + (r.is_default ? '<span class="pill pill--default">默认</span>' : '—') + '</td>' +
                '<td class="num">' + D.fmtDateTime(r.updated_at) + '</td>' +
                actionCell(
                  'resume-editor.html',
                  r.is_default ? '' : '<button type="button" data-placeholder>设为默认</button>',
                ) +
                '</tr>'
              )
            })
            .join(''),
        )
      })
    },

    'work-editor': function () {
      D.load('admin/work.1').then(function (w) {
        if (!w) return
        setVal('#title', w.title)
        setVal('#slug', w.slug)
        setVal('#year', w.year)
        setVal('#summary', w.summary)
        setVal('#body', w.body_md)
        setVal('#tags', D.tagNames(w.tags, ', '))
        setVal('#link', w.external_url)
        setVal('#status', D.STATUS_LABEL[w.status])
        setVal('#sort', w.sort_order)
        setVal('#date', w.published_at ? D.fmtDate(w.published_at) : '')
      })
    },

    'post-editor': function () {
      D.load('admin/post.1').then(function (p) {
        if (!p) return
        setVal('#post-title', p.title)
        setVal('#post-slug', p.slug)
        setVal('#post-date', p.published_at ? D.fmtDate(p.published_at) : '')
        var body = document.querySelector('.editor-pane textarea')
        if (body) body.value = p.body_md || ''
        setVal('#post-status', D.STATUS_LABEL[D.postState(p)])
        setVal('#post-cat', p.category ? p.category.name : '')
        setVal('#post-tags', D.tagNames(p.tags, ', '))
        setVal('#post-meta-title', p.seo_title)
        setVal('#post-meta-desc', p.seo_description)
      })
    },

    'inquiry-detail': function () {
      D.load('admin/inquiry.1').then(function (q) {
        if (!q) return
        var title = document.querySelector('.page-title')
        if (title) title.textContent = q.name + ' 的询盘'
        var sub = document.querySelector('.page-sub a')
        if (sub) {
          sub.parentElement.innerHTML =
            '<a href="inquiries.html">← 返回询盘列表</a> · 提交于 ' + D.fmtDateTime(q.created_at)
        }
        var select = document.querySelector('[aria-label="询盘状态"]')
        if (select) select.value = D.INQUIRY_LABEL[q.status]
        var info = document.querySelectorAll('.card .data tbody tr td')
        if (info.length >= 3) {
          info[0].textContent = q.email
          info[1].textContent = q.project_type
          info[2].textContent = q.budget
        }
        var msg = document.querySelector('.message-block')
        if (msg) msg.textContent = q.message
        var tl = document.querySelector('.timeline')
        if (tl) {
          tl.innerHTML = (q.notes || [])
            .map(function (n) {
              return '<li><span class="when">' + D.fmtDateTime(n.created_at) + '</span><p>' + D.esc(n.body) + '</p></li>'
            })
            .join('')
        }
      })
    },

    'resume-editor': function () {
      D.load('admin/resume.1').then(function (r) {
        if (!r) return
        setVal('#r-name', r.full_name)
        setVal('#r-title', r.headline)
        setVal('#r-lang', r.language === 'en' ? 'English' : '中文')
        setVal('#r-slug', r.slug)
        setVal('#r-intro', r.summary)
        var experiences = (r.content && r.content.experiences) || []
        document.querySelectorAll('.section-item').forEach(function (item, i) {
          var e = experiences[i]
          if (!e) return
          var inputs = item.querySelectorAll('input')
          if (inputs[0]) inputs[0].value = e.period
          if (inputs[1]) inputs[1].value = e.role
          var ta = item.querySelector('textarea')
          if (ta) ta.value = (e.highlights || []).join('\n')
        })
      })
    },

    users: function () {
      D.load('admin/users.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (u) {
              var roleNames = u.roles.map(function (r) { return r.name }).join('、') || '—'
              return (
                '<tr><td class="cell-title"><a href="user-editor.html">' + D.esc(u.display_name) + '</a></td>' +
                '<td>' + D.esc(u.email) + '</td>' +
                '<td>' + D.esc(roleNames) + '</td>' +
                '<td>' + D.pill({ enabled: '启用', disabled: '禁用' }, { enabled: 'pill--published', disabled: '' }, u.status) + '</td>' +
                '<td class="num">' + D.fmtDateTime(u.last_login_at) + '</td>' +
                '<td><div class="row-actions"><a href="user-editor.html">编辑</a>' +
                '<button type="button" data-placeholder>重置密码</button></div></td></tr>'
              )
            })
            .join(''),
        )
        setTotal(data.total)
      })
      D.load('admin/roles.list').then(function (data) {
        if (!data) return
        var sel = document.querySelector('[data-role-filter]')
        if (sel) {
          data.items.forEach(function (r) {
            var o = document.createElement('option')
            o.value = String(r.id)
            o.textContent = r.name
            sel.appendChild(o)
          })
        }
      })
    },

    'user-editor': function () {
      D.load('admin/user.1').then(function (u) {
        if (!u) return
        setVal('#u-name', u.display_name)
        setVal('#u-email', u.email)
        setVal('#u-status', u.status)
      })
      D.load('admin/roles.list').then(function (data) {
        if (!data) return
        var box = document.querySelector('[data-role-checks]')
        if (!box) return
        box.innerHTML = data.items
          .map(function (r) {
            return (
              '<label style="display:flex;gap:8px;align-items:center;margin:8px 0">' +
              '<input type="checkbox" value="' + r.id + '"' + (r.is_system ? ' checked' : '') + ' />' +
              D.esc(r.name) + ' <span class="hint">' + D.esc(r.code) + '</span></label>'
            )
          })
          .join('')
      })
    },

    roles: function () {
      D.load('admin/roles.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (r) {
              return (
                '<tr><td><code>' + D.esc(r.code) + '</code></td>' +
                '<td class="cell-title"><a href="role-editor.html">' + D.esc(r.name) + '</a></td>' +
                '<td>' + (r.is_system ? '<span class="pill pill--default">系统</span>' : '—') + '</td>' +
                '<td>' + D.pill({ enabled: '启用', disabled: '禁用' }, { enabled: 'pill--published', disabled: '' }, r.status) + '</td>' +
                '<td class="num">' + r.user_count + '</td>' +
                '<td class="num">' + r.permission_count + '</td>' +
                '<td><div class="row-actions"><a href="role-editor.html">编辑权限</a></div></td></tr>'
              )
            })
            .join(''),
        )
      })
    },

    'role-editor': function () {
      D.load('admin/role.2').then(function (role) {
        var perms = window.DXH_PERM ? window.DXH_PERM.perms : []
        var granted = role ? role.permission_codes : perms
        if (role) {
          setVal('#r-code', role.code)
          setVal('#r-rname', role.name)
          setVal('#r-desc', role.description)
          var nameEl = document.querySelector('[data-role-name]')
          if (nameEl) nameEl.textContent = role.name
          var locked = document.querySelector('[data-locked]')
          if (locked && role.is_system) locked.hidden = false
        }
        // Permission matrix comes from the permissions fixture grouped by group_code.
        D.load('admin/permissions.list').then(function (data) {
          if (!data) return
          var host = document.querySelector('[data-perm-matrix]')
          if (!host) return
          var groups = {}
          data.items.forEach(function (p) {
            ;(groups[p.group_code] = groups[p.group_code] || { name: p.group_name, items: [] }).items.push(p)
          })
          host.innerHTML = Object.keys(groups)
            .map(function (g) {
              var grp = groups[g]
              var boxes = grp.items
                .map(function (p) {
                  return (
                    '<label class="perm-item"><input type="checkbox" value="' + p.code + '"' +
                    (granted.indexOf(p.code) !== -1 ? ' checked' : '') + ' />' +
                    '<span>' + D.esc(p.name) + '<code>' + p.code + '</code></span></label>'
                  )
                })
                .join('')
              return '<section class="card perm-group"><div class="card__head">' + D.esc(grp.name) + '</div>' +
                '<div class="card__body perm-grid">' + boxes + '</div></section>'
            })
            .join('')
        })
      })
    },

    menus: function () {
      D.load('admin/menus.list').then(function (data) {
        if (!data) return
        var roots = data.items
        var current = null // null = whole tree
        var open = {} // menu code -> expanded; collapsed by default

        var TYPE_LABEL = { directory: '目录', menu: '菜单', button: '按钮' }
        var TYPE_CLASS = { directory: 'pill--draft', menu: 'pill--published', button: '' }

        function row(n) {
          return (
            '<tr><td class="cell-title">' + D.esc(n.label) + '</td>' +
            '<td>' + D.pill(TYPE_LABEL, TYPE_CLASS, n.menu_type) + '</td>' +
            '<td><code>' + D.esc(n.code) + '</code></td>' +
            '<td>' + (n.path ? '<code>' + D.esc(n.path) + '</code>' : '—') + '</td>' +
            '<td>' + (n.permission_code ? '<code>' + n.permission_code + '</code>' : '—') + '</td>' +
            '<td class="num">' + n.sort_order + '</td>' +
            '<td>' + (n.hidden ? '是' : '否') + '</td>' +
            '<td><div class="row-actions"><button type="button" data-placeholder>编辑</button>' +
            '<button type="button" class="danger" data-placeholder>删除</button></div></td></tr>'
          )
        }

        // Table shows one level only: top-level directories by default,
        // or the direct children of the selected node. Grandchildren are
        // reachable by drilling down in the tree.
        function renderTable() {
          var list = current ? current.children || [] : roots
          setRows(
            list.length
              ? list
                  .map(function (n) {
                    return row(n)
                  })
                  .join('')
              : '<tr><td colspan="8" class="muted" style="text-align:center;padding:32px">' +
                '没有子级，可直接编辑或删除此项。</td></tr>',
          )
          var label = document.querySelector('[data-menu-current]')
          if (label) {
            label.textContent = current ? current.label + ' · 子级' : '全部菜单 · 顶级'
          }
          var count = document.querySelector('[data-menu-count]')
          if (count) count.textContent = list.length + ' 项'
        }

        function renderTree() {
          var host = document.querySelector('[data-menu-tree]')
          if (!host) return
          host.innerHTML = ''
          var all = document.createElement('div')
          all.className = 'tree__row'
          var allBtn = document.createElement('button')
          allBtn.type = 'button'
          allBtn.className = 'tree__node tree__node--all' + (current ? '' : ' is-active')
          allBtn.innerHTML = '<span class="tree__label">全部菜单</span>'
          allBtn.addEventListener('click', function () {
            current = null
            renderTree()
            renderTable()
          })
          all.appendChild(allBtn)
          host.appendChild(all)

          // Directories are collapsed by default; expanded codes live in `open`.
          // Tree stops at menu level — buttons only appear in the table.
          ;(function walk(nodes, depth) {
            nodes.forEach(function (n) {
              if (n.menu_type === 'button') return
              var hasChildren = (n.children || []).some(function (c) {
                return c.menu_type !== 'button'
              })
              // Single source of fold state: selecting a node merely sets open.
              var expanded = open[n.code] === true

              var row = document.createElement('div')
              row.className = 'tree__row'
              row.style.paddingLeft = depth * 14 + 'px'

              var twisty = document.createElement('button')
              twisty.type = 'button'
              twisty.className = 'tree__twisty'
              twisty.setAttribute('aria-label', expanded ? '收起' : '展开')
              twisty.textContent = hasChildren ? (expanded ? '▾' : '▸') : '·'
              if (!hasChildren) twisty.disabled = true
              twisty.addEventListener('click', function (e) {
                e.stopPropagation()
                open[n.code] = !expanded
                renderTree()
              })
              row.appendChild(twisty)

              var btn = document.createElement('button')
              btn.type = 'button'
              btn.className =
                'tree__node tree__node--' + n.menu_type + (current && current.id === n.id ? ' is-active' : '')
              btn.innerHTML = '<span class="tree__label">' + D.esc(n.label) + '</span>'
              btn.addEventListener('click', function () {
                current = n
                open[n.code] = true
                renderTree()
                renderTable()
              })
              row.appendChild(btn)
              host.appendChild(row)

              if (expanded) walk(n.children || [], depth + 1)
            })
          })(roots, 0)
        }

        renderTree()
        renderTable()
      })
    },

    'dict-types': function () {
      D.load('admin/dict-types.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (t) {
              return (
                '<tr><td><code>' + D.esc(t.code) + '</code></td>' +
                '<td class="cell-title"><a href="dict-items.html">' + D.esc(t.name) + '</a></td>' +
                '<td>' + (t.is_system ? '<span class="pill pill--default">系统</span>' : '—') + '</td>' +
                '<td class="num">' + t.item_count + '</td>' +
                '<td>' + D.pill({ enabled: '启用', disabled: '禁用' }, { enabled: 'pill--published', disabled: '' }, t.status) + '</td>' +
                '<td><div class="row-actions"><a href="dict-items.html">条目</a>' +
                '<button type="button" data-placeholder>编辑</button>' +
                (t.is_system ? '' : '<button type="button" class="danger" data-placeholder>删除</button>') +
                '</div></td></tr>'
              )
            })
            .join(''),
        )
      })
    },

    'dict-items': function () {
      D.load('admin/dict-types.list').then(function (types) {
        if (types && types.items[0]) {
          var nameEl = document.querySelector('[data-dict-name]')
          if (nameEl) nameEl.textContent = types.items[0].name
        }
      })
      D.load('admin/dict-items.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (i) {
              return (
                '<tr><td><code>' + D.esc(i.value) + '</code></td>' +
                '<td class="cell-title">' + D.esc(i.label) + '</td>' +
                '<td class="num">' + i.sort_order + '</td>' +
                '<td>' + (i.is_default ? '<span class="pill pill--default">默认</span>' : '—') + '</td>' +
                '<td>' + D.pill({ enabled: '启用', disabled: '禁用' }, { enabled: 'pill--published', disabled: '' }, i.status) + '</td>' +
                '<td><div class="row-actions"><button type="button" data-placeholder>编辑</button>' +
                '<button type="button" class="danger" data-placeholder>删除</button></div></td></tr>'
              )
            })
            .join(''),
        )
      })
    },

    logs: function () {
      D.load('admin/logs.list').then(function (data) {
        if (!data) return
        setRows(
          data.items
            .map(function (l) {
              return (
                '<tr><td class="num">' + D.fmtDateTime(l.created_at) + '</td>' +
                '<td>' + D.esc(l.user_email) + '</td>' +
                '<td><code>' + D.esc(l.action) + '</code></td>' +
                '<td>' + (l.target_type ? D.esc(l.target_type) + ' #' + D.esc(l.target_id) : '—') + '</td>' +
                '<td class="cell-title">' + D.esc(l.summary) + '</td>' +
                '<td class="num">' + D.esc(l.ip) + '</td>' +
                '<td><div class="row-actions"><button type="button" data-log-open="' + l.id + '">详情</button></div></td></tr>'
              )
            })
            .join(''),
        )
        setTotal(data.total)
        var userSel = document.querySelector('[data-log-user]')
        if (userSel) {
          var seen = {}
          data.items.forEach(function (l) {
            if (seen[l.user_email]) return
            seen[l.user_email] = 1
            var o = document.createElement('option')
            o.textContent = l.user_email
            userSel.appendChild(o)
          })
        }
        var actSel = document.querySelector('[data-log-action]')
        if (actSel) {
          var seenA = {}
          data.items.forEach(function (l) {
            if (seenA[l.action]) return
            seenA[l.action] = 1
            var o = document.createElement('option')
            o.textContent = l.action
            actSel.appendChild(o)
          })
        }
        var byId = {}
        data.items.forEach(function (l) { byId[l.id] = l })
        document.querySelectorAll('[data-log-open]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var l = byId[btn.getAttribute('data-log-open')]
            var host = document.querySelector('[data-log-detail]')
            if (!l || !host) return
            host.innerHTML =
              '<h2>' + D.esc(l.action) + '</h2>' +
              '<p><strong>时间</strong> ' + D.fmtDateTime(l.created_at) + '</p>' +
              '<p><strong>用户</strong> ' + D.esc(l.user_email) + '</p>' +
              '<p><strong>对象</strong> ' + (l.target_type ? D.esc(l.target_type) + ' #' + D.esc(l.target_id) : '—') + '</p>' +
              '<p><strong>摘要</strong> ' + D.esc(l.summary) + '</p>' +
              '<p><strong>IP</strong> ' + D.esc(l.ip) + '</p>' +
              '<p><strong>User-Agent</strong> ' + D.esc(l.user_agent) + '</p>'
            var dlg = document.querySelector('#log-detail')
            if (dlg && dlg.showModal) dlg.showModal()
          })
        })
        var close = document.querySelector('[data-close-log]')
        if (close) {
          close.addEventListener('click', function () {
            document.querySelector('#log-detail').close()
          })
        }
      })
    },
  }

  // Hide controls the current role cannot use.
  if (window.DXH_PERM) {
    document.querySelectorAll('[data-needs]').forEach(function (el) {
      if (!window.DXH_PERM.can(el.getAttribute('data-needs'))) el.hidden = true
    })
  }

  if (RENDERERS[page]) RENDERERS[page]()
})()
