// public-data.js — render public pages from mock fixtures, keeping static fallback.
;(function () {
  var D = window.DXH_DATA
  if (!D) return
  var path = location.pathname
  var page = document.body.getAttribute('data-page') || ''

  function isDetail() {
    return /work-detail|blog-post/.test(path)
  }

  // Minimal markdown (##, paragraphs, - lists, > quotes). Mock only; the real
  // implementation renders markdown in Astro.
  function renderMd(md) {
    if (!md) return ''
    var out = []
    var para = []
    var list = []
    function flushPara() {
      if (para.length) {
        out.push('<p>' + para.join(' ') + '</p>')
        para = []
      }
    }
    function flushList() {
      if (list.length) {
        out.push('<ul>' + list.map(function (i) { return '<li>' + i + '</li>' }).join('') + '</ul>')
        list = []
      }
    }
    md.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim()
      if (!line) {
        flushPara()
        flushList()
        return
      }
      var h = /^#{2,3}\s+(.*)$/.exec(line)
      if (h) {
        flushPara()
        flushList()
        out.push('<h2>' + D.esc(h[1]) + '</h2>')
      } else if (/^-\s+/.test(line)) {
        flushPara()
        list.push(D.esc(line.replace(/^-\s+/, '')))
      } else if (/^>\s?/.test(line)) {
        flushPara()
        flushList()
        out.push('<blockquote>' + D.esc(line.replace(/^>\s?/, '')) + '</blockquote>')
      } else {
        flushList()
        para.push(D.esc(line))
      }
    })
    flushPara()
    flushList()
    return out.join('')
  }

  function setPager(p) {
    var links = document.querySelectorAll('.pager a')
    if (links[0] && p.prev) links[0].textContent = '← ' + p.prev.title
    if (links[1] && p.next) links[1].textContent = p.next.title + ' →'
  }

  var RENDERERS = {
    works: function () {
      if (isDetail()) return renderWorkDetail()
      D.load('public/works.list').then(function (data) {
        if (!data) return
        var grid = document.querySelector('.work-grid')
        if (!grid) return
        grid.innerHTML = data.items
          .map(function (w) {
            return (
              '<a class="work-card" href="work-detail.html">' +
              '<div class="work-card__cover">Cover · 16:10</div>' +
              '<h2 class="work-card__title">' + D.esc(w.title) + '</h2>' +
              '<p class="work-card__meta">' + (w.year || '—') + ' · ' + D.tagNames(w.tags, ' · ') + '</p>' +
              '</a>'
            )
          })
          .join('')
      })
    },

    blog: function () {
      if (isDetail()) return renderPostDetail()
      D.load('public/posts.list').then(function (data) {
        if (!data) return
        var list = document.querySelector('.post-list')
        if (!list) return
        var byYear = {}
        data.items
          .filter(function (p) {
            return D.postState(p) === 'published'
          })
          .forEach(function (p) {
            var y = new Date(p.published_at).getFullYear()
            ;(byYear[y] = byYear[y] || []).push(p)
          })
        list.innerHTML = Object.keys(byYear)
          .sort(function (a, b) {
            return b - a
          })
          .map(function (y) {
            var rows = byYear[y]
              .map(function (p) {
                var d = new Date(p.published_at)
                return (
                  '<a class="post-row" href="blog-post.html">' +
                  '<span class="post-row__date">' + d.getMonth() + 1 + ' 月 ' + d.getDate() + ' 日</span>' +
                  '<span class="post-row__title">' + D.esc(p.title) + '</span>' +
                  '<span class="post-row__time">' +
                  (p.reading_minutes == null ? '—' : p.reading_minutes + ' 分钟') +
                  '</span></a>'
                )
              })
              .join('')
            return '<li class="post-group"><span class="post-group__year">' + y + '</span><div>' + rows + '</div></li>'
          })
          .join('')
      })
    },

    resume: function () {
      var isAlt = /resume-alt/.test(path)
      D.load(isAlt ? 'public/resume.en' : 'public/resume').then(function (r) {
        if (!r) return
        var title = document.querySelector('.page-head__title')
        if (title) title.textContent = r.full_name
        var sub = document.querySelector('.page-head__sub')
        if (sub) sub.textContent = r.headline + ' · ' + (r.location || '') + ' · ' + r.email
        var eyebrow = document.querySelector('.page-head .eyebrow')
        if (eyebrow) {
          eyebrow.textContent =
            (r.is_site_default ? '默认版本' : '非默认版本') + ' · ' + (r.language === 'en' ? 'English' : '中文')
        }
        var resume = document.querySelector('.resume')
        if (!resume) return
        var intro = resume.querySelectorAll('p')
        if (intro[0]) intro[0].textContent = r.summary || ''
        if (intro[1] && r.is_site_default) intro[1].hidden = true

        var content = r.content || {}
        var timelines = resume.querySelectorAll('.timeline')
        if (timelines[0]) {
          timelines[0].innerHTML = (content.experiences || [])
            .map(function (e) {
              var bullets = (e.highlights || []).map(function (h) {
                return '<li>' + D.esc(h) + '</li>'
              })
              return (
                '<li><span class="when">' + D.esc(e.period) + '</span><div>' +
                '<div class="role">' + D.esc(e.role) + '</div>' +
                (e.org ? '<div class="where">' + D.esc(e.org) + '</div>' : '') +
                (bullets.length ? '<ul>' + bullets.join('') + '</ul>' : '') +
                '</div></li>'
              )
            })
            .join('')
        }
        if (timelines[1]) {
          timelines[1].innerHTML = (content.education || [])
            .map(function (e) {
              return (
                '<li><span class="when">' + D.esc(e.period) + '</span><div>' +
                '<div class="role">' + D.esc(e.degree) + '</div>' +
                (e.school ? '<div class="where">' + D.esc(e.school) + '</div>' : '') +
                '</div></li>'
              )
            })
            .join('')
        }
        var tags = resume.querySelector('.tags')
        if (tags) {
          tags.innerHTML = (content.skills || [])
            .map(function (s) {
              return '<li class="tag">' + D.esc(s) + '</li>'
            })
            .join('')
        }
      })
    },
  }

  function renderWorkDetail() {
    D.load('public/work.self-serve-publisher').then(function (w) {
      if (!w) return
      var title = document.querySelector('.page-head__title')
      if (title) title.textContent = w.title
      var sub = document.querySelector('.page-head__sub')
      if (sub) sub.textContent = w.summary || ''
      var eyebrow = document.querySelector('.page-head .eyebrow')
      if (eyebrow) eyebrow.textContent = D.tagNames(w.tags, ' · ') + ' · ' + (w.year || '')
      var meta = document.querySelectorAll('.meta-table td')
      if (meta.length >= 4) {
        meta[0].textContent = w.role || '—'
        meta[1].textContent = (w.tech_stack || []).join(' · ') || '—'
        meta[2].textContent = w.period || '—'
        meta[3].innerHTML = w.external_url
          ? '<a href="' + D.esc(w.external_url) + '">' + D.esc(w.external_url) + ' →</a>'
          : '—'
      }
      var prose = document.querySelector('.prose')
      if (prose && w.body_md) prose.innerHTML = renderMd(w.body_md)
      setPager(w)
    })
  }

  function renderPostDetail() {
    D.load('public/post.why-astro').then(function (p) {
      if (!p) return
      var title = document.querySelector('.page-head__title')
      if (title) title.textContent = p.title
      var meta = document.querySelectorAll('.post-meta span')
      if (meta.length >= 3) {
        meta[0].textContent = D.fmtDate(p.published_at)
        meta[1].textContent = p.reading_minutes == null ? '—' : p.reading_minutes + ' 分钟阅读'
        meta[2].textContent = p.category ? p.category.name : '—'
      }
      var prose = document.querySelector('.prose')
      if (prose && p.body_md) {
        prose.innerHTML = renderMd(p.body_md)
        var toc = document.querySelector('.toc ol')
        if (toc) {
          toc.innerHTML = Array.prototype.map
            .call(prose.querySelectorAll('h2'), function (h, i) {
              h.id = 'sec-' + (i + 1)
              return '<li><a href="#sec-' + (i + 1) + '">' + D.esc(h.textContent) + '</a></li>'
            })
            .join('')
        }
      }
      setPager(p)
    })
  }

  if (RENDERERS[page]) RENDERERS[page]()
})()
