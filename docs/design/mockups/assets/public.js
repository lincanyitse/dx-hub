// public.js — mock interactions for the public site.
;(function () {
  function qs(name) {
    return new URLSearchParams(location.search).get(name)
  }

  // Theme toggle (multiple buttons allowed).
  document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var next = window.dxhTheme.toggle()
      btn.setAttribute('aria-label', next === 'dark' ? '切换到浅色主题' : '切换到深色主题')
      btn.textContent = next === 'dark' ? '☀' : '◐'
    })
  })

  // Mobile nav.
  var toggle = document.querySelector('[data-nav-toggle]')
  var mobileNav = document.querySelector('[data-mobile-nav]')
  if (toggle && mobileNav) {
    toggle.addEventListener('click', function () {
      var open = mobileNav.classList.toggle('is-open')
      toggle.setAttribute('aria-expanded', String(open))
      document.body.style.overflow = open ? 'hidden' : ''
      if (open) mobileNav.querySelector('a').focus()
    })
    mobileNav.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        mobileNav.classList.remove('is-open')
        toggle.setAttribute('aria-expanded', 'false')
        document.body.style.overflow = ''
        toggle.focus()
      }
    })
  }

  // Contact form states via ?state=success|error.
  var contactForm = document.querySelector('[data-contact-form]')
  if (contactForm) {
    var state = qs('state')
    if (state === 'error') {
      contactForm.querySelector('[data-form-error]').hidden = false
    }
    if (state === 'success') {
      contactForm.hidden = true
      document.querySelector('[data-form-success]').hidden = false
    }
    contactForm.addEventListener('submit', function (e) {
      e.preventDefault()
      contactForm.hidden = true
      document.querySelector('[data-form-success]').hidden = false
    })
  }
})()
