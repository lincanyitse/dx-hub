// data.js — load mock fixtures shaped exactly like API responses.
// Contract: ../../../contracts/openapi.yaml, ../../../docs/api/data-model.md
// Fetch fails on file:// or when the file is missing; callers keep their
// static HTML fallback in that case.
;(function () {
  // Lists shared by the admin and public fixtures.
  var SHARED = {
    'admin/categories.list': 'shared/categories.list',
    'public/categories.list': 'shared/categories.list',
    'admin/tags.list': 'shared/tags.list',
    'public/tags.list': 'shared/tags.list',
  }

  function url(name) {
    return new URL('../data/' + (SHARED[name] || name) + '.json', location.href).href
  }

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    })
  }

  function pad(n) {
    return n < 10 ? '0' + n : String(n)
  }

  function fmtDate(iso) {
    if (!iso) return '—'
    var d = new Date(iso)
    if (isNaN(d)) return '—'
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
  }

  function fmtDateTime(iso) {
    if (!iso) return '—'
    var d = new Date(iso)
    if (isNaN(d)) return '—'
    return fmtDate(iso) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes())
  }

  // Derived schedule state: published with a future published_at.
  function postState(post) {
    if (post.status !== 'published') return 'draft'
    if (post.published_at && new Date(post.published_at) > new Date()) return 'scheduled'
    return 'published'
  }

  function tagNames(tags, sep) {
    if (!tags || !tags.length) return '—'
    return tags
      .map(function (t) {
        return esc(t.name)
      })
      .join(sep || '、')
  }

  var STATUS_LABEL = { draft: '草稿', published: '已发布', scheduled: '定时发布' }
  var STATUS_CLASS = { draft: 'pill--draft', published: 'pill--published', scheduled: '' }
  var INQUIRY_LABEL = { new: '新', following: '跟进', won: '成交', closed: '关闭' }
  var INQUIRY_CLASS = { new: 'pill--new', following: '', won: 'pill--published', closed: 'pill--closed' }

  function pill(label, cls, value) {
    return '<span class="pill ' + (cls[value] || '') + '">' + esc(label[value] || value) + '</span>'
  }

  // Delegated so rows injected after load are covered too.
  function bindPlaceholders() {
    if (document.documentElement.dataset.placeholderBound) return
    document.documentElement.dataset.placeholderBound = '1'
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-placeholder]')
      if (!el) return
      e.preventDefault()
      var hint = document.querySelector('[data-mock-hint]')
      if (!hint) return
      hint.textContent = '视觉稿：该操作在实现阶段接入'
      hint.classList.add('is-visible')
      clearTimeout(hint._t)
      hint._t = setTimeout(function () {
        hint.classList.remove('is-visible')
      }, 1600)
    })
  }

  // Same fixture requested twice on one page (e.g. menus.list for shell + page)
  // shares one in-flight request. no-store keeps edits visible on reload.
  var inflight = {}

  window.DXH_DATA = {
    load: function (name) {
      if (inflight[name]) return inflight[name]
      inflight[name] = fetch(url(name), { cache: 'no-store' })
        .then(function (r) {
          return r.ok ? r.json() : null
        })
        .catch(function () {
          return null
        })
      return inflight[name]
    },
    esc: esc,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    postState: postState,
    tagNames: tagNames,
    pill: pill,
    STATUS_LABEL: STATUS_LABEL,
    STATUS_CLASS: STATUS_CLASS,
    INQUIRY_LABEL: INQUIRY_LABEL,
    INQUIRY_CLASS: INQUIRY_CLASS,
    bindPlaceholders: bindPlaceholders,
  }

  bindPlaceholders()
})()
