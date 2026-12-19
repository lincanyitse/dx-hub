// Set the theme before first paint to avoid a flash.
;(function () {
  var read = function (k) {
    try {
      return localStorage.getItem(k)
    } catch (e) {
      return null
    }
  }
  var q = new URLSearchParams(location.search)
  var theme = q.get('theme')
  if (theme !== 'light' && theme !== 'dark') {
    var stored = read('dxh.ui.theme')
    theme = stored === 'light' || stored === 'dark' ? stored : null
  }
  if (!theme) theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.setAttribute('data-theme', theme)
})()
