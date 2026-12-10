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
  }

  if (RENDERERS[page]) RENDERERS[page]()
})()
