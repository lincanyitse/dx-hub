// layout.js — PAINT / RECON / TOGGLE contract, mock implementation.
// Contract summary (see ../contracts/layout-preference.md):
//   PAINT  : ?layout > localStorage['dxh.ui.layout.<userId>'] > build default
//   RECON  : after auth, GET 200 overrides (unless ?layout); 404/401/failure keep local
//   TOGGLE : apply + persist immediately; PUT debounced; failure keeps local + dirty flag
;(function () {
  var cfg = window.DXH_ADMIN || {}
  var params = new URLSearchParams(location.search)
  var urlLayout = params.get('layout')
  var urlOverride = urlLayout === 'sidebar' || urlLayout === 'topnav'

  var userId = 'guest'
  var key = 'dxh.ui.layout.' + userId

  function readLocal() {
    try {
      var v = localStorage.getItem(key)
      return v === 'sidebar' || v === 'topnav' ? v : null
    } catch (e) {
      return null
    }
  }

  function writeLocal(v) {
    try {
      localStorage.setItem(key, v)
    } catch (e) {}
  }

  function normalize(v) {
    return v === 'topnav' ? 'topnav' : 'sidebar'
  }

  function apply(v) {
    document.documentElement.setAttribute('data-layout', v)
  }

  var paint =
    urlOverride ? urlLayout : readLocal() || normalize(cfg.DEFAULT_LAYOUT)
  apply(paint)

  window.dxhLayout = {
    get: function () {
      return document.documentElement.getAttribute('data-layout') || 'sidebar'
    },
    set: function (v) {
      v = normalize(v)
      apply(v)
      if (!urlOverride) writeLocal(v)
    },
    mockRecon: function (status) {
      // status mirrors GET: 'ok' | 'unset' | 'fail' | 'off'
      if (urlOverride || status === 'off') return this.get()
      if (status === 'fail') return this.get()
      if (status === 'ok') {
        var remote = normalize(cfg.MOCK_REMOTE_LAYOUT)
        apply(remote)
        writeLocal(remote)
        return remote
      }
      return this.get() // 'unset' -> GET 404 -> keep local
    },
  }
})()
