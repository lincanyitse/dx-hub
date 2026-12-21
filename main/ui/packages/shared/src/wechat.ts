import { renderMarkdown } from './markdown'

const BLOCK_STYLES: Record<string, string> = {
  h1: 'margin:28px 0 14px;font-size:22px;line-height:1.4;font-weight:700;color:#171512;',
  h2: 'margin:26px 0 12px;font-size:20px;line-height:1.4;font-weight:700;color:#171512;border-bottom:1px solid #e5e0d5;padding-bottom:6px;',
  h3: 'margin:22px 0 10px;font-size:18px;line-height:1.45;font-weight:600;color:#171512;',
  h4: 'margin:18px 0 8px;font-size:16px;line-height:1.5;font-weight:600;color:#171512;',
  p: 'margin:0 0 16px;font-size:16px;line-height:1.8;color:#262626;letter-spacing:0.02em;',
  blockquote: 'margin:20px 0;padding:12px 16px;border-left:3px solid #9c3a26;background:#f7f5f0;color:#5b564c;font-size:15px;line-height:1.8;',
  pre: 'margin:18px 0;padding:14px 16px;background:#1c1a17;color:#ece7dc;border-radius:4px;font-family:ui-monospace,Consolas,monospace;font-size:13px;line-height:1.7;overflow-x:auto;white-space:pre;',
  ul: 'margin:0 0 16px;padding-left:22px;color:#262626;',
  ol: 'margin:0 0 16px;padding-left:22px;color:#262626;',
  li: 'margin:6px 0;font-size:16px;line-height:1.8;',
  hr: 'border:none;border-top:1px solid #d9d3c5;margin:28px 0;',
  table: 'width:100%;border-collapse:collapse;margin:18px 0;font-size:14px;',
  th: 'border:1px solid #d9d3c5;background:#f4f1ea;padding:8px 10px;text-align:left;font-weight:600;',
  td: 'border:1px solid #d9d3c5;padding:8px 10px;',
}

/** Convert Markdown into WeChat Official Account friendly HTML with inline styles only. */
export function toWechatHtml(md: string): string {
  const { html } = renderMarkdown(md)
  if (typeof document === 'undefined') return html

  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.body.querySelectorAll<HTMLElement>('*').forEach((el) => {
    const tag = el.tagName.toLowerCase()
    let style = BLOCK_STYLES[tag] ?? ''
    if (tag === 'code') {
      style =
        el.parentElement?.tagName.toLowerCase() === 'pre'
          ? 'font-family:inherit;font-size:inherit;color:inherit;background:transparent;padding:0;'
          : 'font-family:ui-monospace,Consolas,monospace;font-size:14px;background:#f2efe8;color:#9c3a26;padding:2px 5px;border-radius:3px;'
    } else if (tag === 'a') {
      style = 'color:#9c3a26;text-decoration:underline;text-underline-offset:3px;'
    } else if (tag === 'img') {
      style = 'max-width:100%;height:auto;display:block;margin:16px auto;border-radius:4px;'
    } else if (tag === 'strong' || tag === 'b') {
      style = 'font-weight:700;color:#171512;'
    }
    el.removeAttribute('id')
    el.removeAttribute('class')
    if (style) el.setAttribute('style', style)
    else el.removeAttribute('style')
  })

  const section = document.createElement('section')
  section.setAttribute('style', "font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;font-size:16px;line-height:1.8;color:#262626;")
  section.append(...Array.from(doc.body.childNodes))
  return section.outerHTML
}
