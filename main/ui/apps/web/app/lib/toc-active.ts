export type Heading = { id: string; top: number };

/**
 * 根据各标题相对视口顶部的位置，选出当前阅读位置对应的标题。
 * 取最后一个已经滚过阅读线（顶部偏移 + header 高度）的标题；都没滚过时返回第一个。
 */
export function pickActiveHeading(headings: Heading[], readingLine: number): string | null {
  if (headings.length === 0) {
    return null;
  }
  let active = headings[0].id;
  for (const heading of headings) {
    if (heading.top <= readingLine) {
      active = heading.id;
    } else {
      break;
    }
  }
  return active;
}
