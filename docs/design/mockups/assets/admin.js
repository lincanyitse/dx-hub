// admin.js — renders both shells from the menu fixture (permission-filtered)
// and wires mock interactions. Falls back to SHELL_NAV when the fixture is
// unreachable (file://).
;(function () {
  var cfg = window.DXH_ADMIN || {}
  var nav = window.SHELL_NAV || []
  var body = document.body
  var page = body.getAttribute('data-page') || ''
  var moduleId = body.getAttribute('data-module') || ''
  var activeNav = body.getAttribute('data-nav') || ''

  // ---------- Permissions (mock) ----------
  var params = new URLSearchParams(location.search)
  var role = params.get('as') === 'editor' ? 'editor' : cfg.MOCK_ROLE || 'admin'
  var ALL_PERMS = [
    'dashboard:read', 'work:read', 'work:write', 'post:read', 'post:write', 'post:publish',
    'taxonomy:read', 'taxonomy:write', 'resume:read', 'resume:write', 'inquiry:read', 'inquiry:update',
    'user:read', 'user:manage', 'role:read', 'role:manage', 'menu:read', 'menu:manage',
    'dict:read', 'dict:manage', 'log:read',
  ]
  var MY_PERMS = role === 'editor' ? ALL_PERMS.filter(function (c) {
    return !/^(user|role|menu|dict|log):/.test(c)
  }) : ALL_PERMS

  function can(code) {
    if (!code) return true
    if (MY_PERMS.indexOf(code) !== -1) return true
    // manage implies read
    var manage = code.replace(/:read$/, ':manage')
    return manage !== code && MY_PERMS.indexOf(manage) !== -1
  }
  window.DXH_PERM = { can: can, perms: MY_PERMS, role: role }

  // ---------- Shell rendering ----------
  function el(tag, attrs, children) {
    var node = document.createElement(tag)
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'class') node.className = attrs[k]
      else node.setAttribute(k, attrs[k])
    })
    ;(children || []).forEach(function (c) {
      node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c)
    })
    return node
  }

  function link(item, cls) {
    var a = el(
      'a',
      { href: item.href || '#', class: cls + (item.id === activeNav || (!activeNav && item.id === moduleId) ? ' is-active' : '') },
      [item.label],
    )
    return a
  }

  function renderSidebar() {
    var wrap = document.querySelector('[data-shell="sidebar"]')
    if (!wrap) return
    wrap.appendChild(
      el('a', { href: 'dashboard.html', class: 'shell-sidebar__brand' }, [
        el('span', { class: 'shell-sidebar__mark' }, ['D']),
        'dx-hub',
      ]),
    )
    var navEl = el('nav', { 'aria-label': '后台导航' }, [])
    nav.forEach(function (m) {
      var group = el('div', { class: 'nav-group', 'data-group': m.id }, [])

      // No sub-pages, or only one stable sub-page: a plain link, nothing to collapse.
      if (m.items.length < 2) {
        var target = m.items.length === 1 ? m.items[0] : null
        var isHere = target ? target.id === activeNav || m.id === moduleId : m.id === moduleId
        group.appendChild(
          el(
            'a',
            {
              href: target ? target.href : m.href,
              class: 'nav-item' + (isHere ? ' is-active' : ''),
            },
            [m.label],
          ),
        )
        navEl.appendChild(group)
        return
      }

      // Module with sub-pages: collapsible group, expanded only for the current module.
      var isCurrent = m.id === moduleId
      var subId = 'nav-sub-' + m.id
      var toggle = el(
        'button',
        {
          type: 'button',
          class: 'nav-group__toggle' + (isCurrent ? ' is-active' : ''),
          'aria-expanded': isCurrent ? 'true' : 'false',
          'aria-controls': subId,
        },
        [
          el('span', { class: 'nav-group__label' }, [m.label]),
          el('span', { class: 'nav-group__chevron', 'aria-hidden': 'true' }, ['▸']),
        ],
      )
      var sub = el('div', { class: 'nav-sub', id: subId }, [])
      if (!isCurrent) sub.setAttribute('hidden', 'hidden')
      m.items.forEach(function (it) {
        sub.appendChild(link(it, 'nav-subitem'))
      })

      toggle.addEventListener('click', function () {
        var expanded = toggle.getAttribute('aria-expanded') === 'true'
        toggle.setAttribute('aria-expanded', expanded ? 'false' : 'true')
        if (expanded) sub.setAttribute('hidden', 'hidden')
        else sub.removeAttribute('hidden')
      })

      group.appendChild(toggle)
      group.appendChild(sub)
      navEl.appendChild(group)
    })
    wrap.appendChild(navEl)
    wrap.appendChild(el('div', { class: 'shell-sidebar__foot' }, ['视觉稿 · dx-hub admin']))
  }

  function renderTopnav() {
    var wrap = document.querySelector('[data-shell="topnav"]')
    if (!wrap) return
    wrap.appendChild(
      el('a', { href: 'dashboard.html', class: 'shell-topnav__brand' }, [
        el('span', { class: 'shell-sidebar__mark' }, ['D']),
        'dx-hub',
      ]),
    )
    var links = el('nav', { class: 'shell-topnav__links', 'aria-label': '一级导航' }, [])
    nav.forEach(function (m) {
      var href = m.items.length ? m.items[0].href : m.href
      var a = el('a', { href: href }, [m.label])
      if (m.id === moduleId) a.className = 'is-active'
      links.appendChild(a)
    })
    wrap.appendChild(links)
    wrap.appendChild(headerActions())
  }

  function renderSubnav() {
    var wrap = document.querySelector('[data-shell="subnav"]')
    var module = nav.filter(function (m) { return m.id === moduleId })[0]
    if (!wrap || !module || module.items.length < 2) {
      body.classList.remove('has-subnav')
      return
    }
    body.classList.add('has-subnav')
    module.items.forEach(function (it) {
      wrap.appendChild(link(it, ''))
    })
  }

  function headerActions() {
    var actions = el('div', { class: 'header-actions' }, [])
    var seg = el('div', { class: 'seg', role: 'group', 'aria-label': '切换布局' }, [])
    ;['sidebar', 'topnav'].forEach(function (v) {
      var b = el('button', { type: 'button', 'data-layout-btn': v }, [v === 'sidebar' ? '侧栏' : '顶栏'])
      if (window.dxhLayout.get() === v) b.className = 'is-on'
      b.addEventListener('click', function () {
        window.dxhLayout.set(v)
        syncLayoutUi()
      })
      seg.appendChild(b)
    })
    actions.appendChild(seg)

    var themeBtn = el('button', { type: 'button', class: 'icon-btn', 'data-theme-toggle': '', 'aria-label': '切换主题' }, ['◐'])
    actions.appendChild(themeBtn)

    actions.appendChild(el('div', { class: 'user-menu' }, [el('span', { class: 'avatar' }, ['L']), el('span', { class: 'name' }, ['林澈'])]))
    return actions
  }

  function renderHeader() {
    var wrap = document.querySelector('[data-shell="header"]')
    if (!wrap) return
    var burger = el('button', { type: 'button', class: 'icon-btn shell-mobile-toggle', 'data-drawer-toggle': '', 'aria-label': '打开导航' }, ['☰'])
    wrap.appendChild(burger)
    var crumb = el('div', { class: 'breadcrumb' }, [])
    var module = nav.filter(function (m) { return m.id === moduleId })[0]
    if (module) {
      var label = body.getAttribute('data-crumb') || module.label
      if (module.items.length) {
        crumb.appendChild(el('a', { href: module.items[0].href }, [module.label]))
        crumb.appendChild(el('span', { class: 'sep' }, ['/']))
      }
      crumb.appendChild(el('span', { class: 'current' }, [label]))
    }
    wrap.appendChild(crumb)
    var actions = headerActions()
    var search = el('label', { class: 'search' }, [])
    search.appendChild(el('span', {}, ['⌕']))
    search.appendChild(el('input', { type: 'search', placeholder: '搜索', 'aria-label': '搜索' }))
    actions.insertBefore(search, actions.firstChild)
    wrap.appendChild(actions)
  }

  // Menu fixture is the source; SHELL_NAV is the offline fallback.
  // Filter by permission, drop hidden, and drop groups with no visible child.
  function toNav(nodes) {
    return nodes
      .filter(function (n) {
        return !n.hidden && can(n.permission_code)
      })
      .sort(function (a, b) {
        return (a.sort_order || 0) - (b.sort_order || 0)
      })
      .map(function (n) {
        var items = toNav(n.children || []).map(function (c) {
          return { id: c.code, label: c.label, href: c.path, perm: c.permission_code }
        })
        // Keys are menu codes so data-module / data-nav keep matching.
        return { id: n.code, label: n.label, href: n.path, perm: n.permission_code, items: items }
      })
      .filter(function (n) {
        return n.href || n.items.length
      })
  }

  function renderAll() {
    document.querySelectorAll('[data-shell]').forEach(function (n) {
      n.innerHTML = ''
    })
    renderSidebar()
    renderTopnav()
    renderHeader()
    renderSubnav()
  }

  // Group ids used by pages/data-module must match menu codes; fallback first.
  renderAll()

  if (window.DXH_DATA) {
    window.DXH_DATA.load('admin/menus.list').then(function (data) {
      if (!data || !data.items) return
      var next = toNav(data.items)
      if (!next.length) return
      nav = next
      renderAll()
      bindThemeButtons()
      syncLayoutUi()
    })
  }

  // ---------- Drawer (sidebar shell, <1024) ----------
  var sidebar = document.querySelector('.shell-sidebar')
  var backdrop = el('div', { class: 'drawer-backdrop', 'data-drawer-backdrop': '' }, [])
  body.appendChild(backdrop)
  function closeDrawer() {
    if (!sidebar) return
    sidebar.classList.remove('is-drawer')
    backdrop.classList.remove('is-open')
  }
  body.addEventListener('click', function (e) {
    if (e.target.closest('[data-drawer-toggle]')) {
      sidebar.classList.add('is-drawer')
      backdrop.classList.add('is-open')
    }
    if (e.target === backdrop) closeDrawer()
  })
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDrawer()
  })

  // ---------- Theme ----------
  function bindThemeButtons() {
    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
      if (btn.dataset.bound) return
      btn.dataset.bound = '1'
      btn.addEventListener('click', function () {
        window.dxhTheme.toggle()
      })
    })
  }
  bindThemeButtons()

  // ---------- Layout UI sync ----------
  function syncLayoutUi() {
    var current = window.dxhLayout.get()
    document.querySelectorAll('[data-layout-btn]').forEach(function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-layout-btn') === current)
    })
  }
  syncLayoutUi()

  // ---------- Mock-only bar: layout state dropdown + contract dialog ----------
  var bar = document.querySelector('[data-mock-bar]')
  if (bar) {
    var select = el('select', { 'aria-label': '模拟布局接口状态' }, [])
    ;[
      ['unset', 'GET 404 未设置'],
      ['ok', 'GET 200 返回 ' + (cfg.MOCK_REMOTE_LAYOUT || 'topnav')],
      ['fail', 'GET 网络失败'],
      ['off', '跳过 RECON'],
    ].forEach(function (pair) {
      var o = el('option', { value: pair[0] }, [pair[1]])
      if (cfg.MOCK_LAYOUT_API === pair[0]) o.setAttribute('selected', 'selected')
      select.appendChild(o)
    })
    select.addEventListener('change', function () {
      var status = select.value
      var before = window.dxhLayout.get()
      var after = window.dxhLayout.mockRecon(status)
      syncLayoutUi()
      hint('RECON: ' + status + '，布局 ' + before + ' → ' + after)
    })
    bar.appendChild(el('span', { class: 'mock-bar__label' }, ['RECON']))
    bar.appendChild(select)
    var contractBtn = el('button', { type: 'button' }, ['契约'])
    contractBtn.addEventListener('click', function () {
      var dlg = document.querySelector('#layout-contract')
      if (dlg && dlg.showModal) dlg.showModal()
    })
    bar.appendChild(contractBtn)
  }

  // ---------- Hint toast (placeholder buttons are bound in data.js) ----------
  var hintEl = document.querySelector('[data-mock-hint]')
  var hintTimer
  function hint(text) {
    if (!hintEl) return
    hintEl.textContent = text
    hintEl.classList.add('is-visible')
    clearTimeout(hintTimer)
    hintTimer = setTimeout(function () {
      hintEl.classList.remove('is-visible')
    }, 1800)
  }

  // ---------- Page-level permission guard ----------
  var PAGE_PERMS = {
    dashboard: ['dashboard:read'],
    works: ['work:read'],
    'work-editor': ['work:write'],
    blog: ['post:read'],
    'post-editor': ['post:write'],
    inquiries: ['inquiry:read'],
    'inquiry-detail': ['inquiry:update'],
    'resume-list': ['resume:read'],
    'resume-editor': ['resume:write'],
    users: ['user:read', 'role:read'],
    'user-editor': ['user:manage', 'role:read'],
    roles: ['role:read'],
    'role-editor': ['role:read'],
    menus: ['menu:read'],
    'dict-types': ['dict:read'],
    'dict-items': ['dict:read'],
    logs: ['log:read'],
  }
  var needed = PAGE_PERMS[page] || []
  var denied = needed.filter(function (c) {
    return !can(c)
  })
  if (denied.length) {
    var main = document.querySelector('.shell-main')
    if (main) {
      main.innerHTML =
        '<div class="card"><div class="card__body" style="padding:48px 24px;text-align:center">' +
        '<h2 class="page-title" style="margin-bottom:8px">没有访问权限</h2>' +
        '<p class="page-sub">当前角色（' + (role === 'editor' ? '内容编辑' : '超级管理员') + '）缺少：' +
        denied.map(function (c) { return '<code>' + c + '</code>' }).join('、') +
        '</p></div></div>'
      document.querySelectorAll('[data-table-body]').forEach(function (el) {
        el.innerHTML = ''
      })
    }
  }

  // ---------- Query states ----------
  var state = new URLSearchParams(location.search).get('state')
  if (state === 'empty') {
    var rows = document.querySelector('[data-table-body]')
    var empty = document.querySelector('[data-empty]')
    if (rows) rows.hidden = true
    if (empty) empty.hidden = false
  }

  // Prefill mock RECON on load (simulates the post-auth GET).
  if (cfg.MOCK_LAYOUT_API && cfg.MOCK_LAYOUT_API !== 'unset') {
    var res = window.dxhLayout.mockRecon(cfg.MOCK_LAYOUT_API)
    syncLayoutUi()
    if (cfg.MOCK_LAYOUT_API === 'ok') hint('RECON 已按服务端偏好应用：' + res)
  }
})()
