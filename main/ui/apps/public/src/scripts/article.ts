// Article reading enhancements: image lightbox, code copy, reading progress, back-to-top.
// All overlays are built with DOM APIs (no innerHTML) to stay compatible with strict CSP.

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    let ok = false
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
    return ok
  }
}

function initCodeCopy() {
  document.querySelectorAll<HTMLElement>('.prose pre').forEach((pre) => {
    if (pre.parentElement?.classList.contains('code-block')) return
    const wrap = document.createElement('div')
    wrap.className = 'code-block'
    pre.parentNode?.insertBefore(wrap, pre)
    wrap.appendChild(pre)

    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy'
    btn.textContent = '复制'
    btn.setAttribute('aria-label', '复制代码')
    btn.addEventListener('click', async () => {
      const ok = await copyText(pre.innerText)
      btn.textContent = ok ? '已复制' : '复制失败'
      btn.classList.toggle('is-copied', ok)
      window.setTimeout(() => {
        btn.textContent = '复制'
        btn.classList.remove('is-copied')
      }, 2000)
    })
    wrap.appendChild(btn)
  })
}

function initLightbox() {
  const entries = [
    ...Array.from(document.querySelectorAll<HTMLImageElement>('.prose img'))
      .filter((img) => !img.closest('a'))
      .map((img) => ({ trigger: img as HTMLElement, img, nativeButton: false })),
    ...Array.from(document.querySelectorAll<HTMLButtonElement>('.work-gallery__item'))
      .map((btn) => ({ trigger: btn as HTMLElement, img: btn.querySelector('img'), nativeButton: true }))
      .filter((entry): entry is { trigger: HTMLElement; img: HTMLImageElement; nativeButton: boolean } => entry.img !== null),
  ]
  if (!entries.length) return

  entries.forEach(({ trigger, img, nativeButton }) => {
    if (nativeButton) return
    trigger.classList.add('prose-img-zoomable')
    trigger.tabIndex = 0
    trigger.setAttribute('role', 'button')
    trigger.setAttribute('aria-label', `放大图片：${img.alt || '正文图片'}`)
  })

  let overlay: HTMLDivElement | null = null
  let current = 0
  let lastFocused: HTMLElement | null = null

  const close = () => {
    if (!overlay) return
    overlay.remove()
    overlay = null
    document.body.style.overflow = ''
    document.removeEventListener('keydown', onKeydown)
    lastFocused?.focus()
  }

  const show = (index: number) => {
    if (!overlay) return
    current = (index + entries.length) % entries.length
    const source = entries[current].img
    const img = overlay.querySelector<HTMLImageElement>('.lightbox__img')!
    const caption = overlay.querySelector<HTMLParagraphElement>('.lightbox__caption')!
    const counter = overlay.querySelector<HTMLSpanElement>('.lightbox__counter')!
    img.src = source.currentSrc || source.src
    img.alt = source.alt
    caption.textContent = source.alt || ''
    caption.hidden = !source.alt
    counter.textContent = `${current + 1} / ${entries.length}`
    overlay.querySelectorAll<HTMLButtonElement>('.lightbox__nav').forEach((b) => {
      b.hidden = entries.length < 2
    })
  }

  const onKeydown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') close()
    else if (e.key === 'ArrowLeft') show(current - 1)
    else if (e.key === 'ArrowRight') show(current + 1)
    else if (e.key === 'Tab' && overlay) {
      const focusables = Array.from(overlay.querySelectorAll<HTMLButtonElement>('button:not([hidden])'))
      if (!focusables.length) return
      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  const open = (index: number) => {
    lastFocused = document.activeElement as HTMLElement | null
    overlay = document.createElement('div')
    overlay.className = 'lightbox'
    overlay.setAttribute('role', 'dialog')
    overlay.setAttribute('aria-modal', 'true')
    overlay.setAttribute('aria-label', '图片预览')

    const closeBtn = document.createElement('button')
    closeBtn.type = 'button'
    closeBtn.className = 'lightbox__close'
    closeBtn.textContent = '×'
    closeBtn.setAttribute('aria-label', '关闭预览')
    closeBtn.addEventListener('click', close)

    const prevBtn = document.createElement('button')
    prevBtn.type = 'button'
    prevBtn.className = 'lightbox__nav lightbox__nav--prev'
    prevBtn.textContent = '‹'
    prevBtn.setAttribute('aria-label', '上一张')
    prevBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      show(current - 1)
    })

    const nextBtn = document.createElement('button')
    nextBtn.type = 'button'
    nextBtn.className = 'lightbox__nav lightbox__nav--next'
    nextBtn.textContent = '›'
    nextBtn.setAttribute('aria-label', '下一张')
    nextBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      show(current + 1)
    })

    const stage = document.createElement('div')
    stage.className = 'lightbox__stage'
    const img = document.createElement('img')
    img.className = 'lightbox__img'
    const caption = document.createElement('p')
    caption.className = 'lightbox__caption'
    const counter = document.createElement('span')
    counter.className = 'lightbox__counter'
    stage.append(img, caption, counter)

    overlay.append(closeBtn, prevBtn, stage, nextBtn)
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target === stage) close()
    })

    document.body.appendChild(overlay)
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', onKeydown)
    show(index)
    closeBtn.focus()
  }

  entries.forEach(({ trigger, nativeButton }, index) => {
    trigger.addEventListener('click', () => open(index))
    if (nativeButton) return
    trigger.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        open(index)
      }
    })
  })
}

function initReadingProgress() {
  const article = document.querySelector<HTMLElement>('.prose')
  if (!article) return

  const bar = document.createElement('div')
  bar.className = 'reading-progress'
  bar.setAttribute('aria-hidden', 'true')
  const fill = document.createElement('div')
  fill.className = 'reading-progress__fill'
  bar.appendChild(fill)

  const topBtn = document.createElement('button')
  topBtn.type = 'button'
  topBtn.className = 'back-to-top'
  topBtn.textContent = '↑ 顶部'
  topBtn.setAttribute('aria-label', '回到顶部')
  topBtn.hidden = true
  topBtn.addEventListener('click', () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  })

  document.body.append(bar, topBtn)

  let ticking = false
  const update = () => {
    ticking = false
    const rect = article.getBoundingClientRect()
    const total = rect.height - window.innerHeight * 0.6
    const read = Math.min(Math.max(-rect.top + window.innerHeight * 0.2, 0), Math.max(total, 1))
    fill.style.transform = `scaleX(${total > 0 ? read / total : 1})`
    topBtn.hidden = window.scrollY < window.innerHeight * 1.5
  }

  const onScroll = () => {
    if (ticking) return
    ticking = true
    requestAnimationFrame(update)
  }
  window.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('resize', onScroll, { passive: true })
  update()
}

export function initArticle() {
  initCodeCopy()
  initLightbox()
  initReadingProgress()
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initArticle, { once: true })
  else initArticle()
}
