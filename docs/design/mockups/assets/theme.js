// theme.js — must be loaded inline in <head> before stylesheets to avoid FOUC.
// Contract: localStorage['dxh.ui.theme'] = 'light' | 'dark'; ?theme overrides without persisting.
;(function () {
  var params = new URLSearchParams(location.search)
  var fromUrl = params.get('theme')
  var stored = null
  try {
    stored = localStorage.getItem('dxh.ui.theme')
  } catch (e) {}
  var theme =
    fromUrl === 'light' || fromUrl === 'dark'
      ? fromUrl
      : stored === 'light' || stored === 'dark'
        ? stored
        : window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
  document.documentElement.setAttribute('data-theme', theme)

  window.dxhTheme = {
    current: function () {
      return document.documentElement.getAttribute('data-theme') || 'light'
    },
    toggle: function () {
      var next = this.current() === 'dark' ? 'light' : 'dark'
      document.documentElement.setAttribute('data-theme', next)
      try {
        localStorage.setItem('dxh.ui.theme', next)
      } catch (e) {}
      return next
    },
  }
})()
