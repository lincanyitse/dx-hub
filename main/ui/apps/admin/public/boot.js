// Paint theme and layout before CSS applies, avoiding a flash.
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
    var storedTheme = read('dxh.ui.theme')
    theme = storedTheme === 'light' || storedTheme === 'dark' ? storedTheme : null
  }
  if (!theme) {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  document.documentElement.setAttribute('data-theme', theme)

  var layout = q.get('layout')
  if (layout !== 'sidebar' && layout !== 'topnav') {
    var storedLayout = read('dxh.ui.layout.guest')
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i)
      if (k && k.indexOf('dxh.ui.layout.') === 0) {
        var v = read(k)
        if (v === 'sidebar' || v === 'topnav') {
          storedLayout = v
          break
        }
      }
    }
    layout = storedLayout === 'sidebar' || storedLayout === 'topnav' ? storedLayout : null
  }
  var defaultLayout = document.documentElement.getAttribute('data-default-layout')
  if (defaultLayout !== 'sidebar' && defaultLayout !== 'topnav') defaultLayout = 'sidebar'
  document.documentElement.setAttribute('data-layout', layout || defaultLayout)
})()
