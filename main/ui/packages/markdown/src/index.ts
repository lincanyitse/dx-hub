import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

export const CODE_LANGUAGES = [
  "ts",
  "js",
  "tsx",
  "jsx",
  "python",
  "go",
  "bash",
  "json",
  "yaml",
  "sql",
  "md",
  "css",
  "html",
] as const;

const schema = {
  ...defaultSchema,
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
  },
};

export type TocItem = { depth: number; text: string; id: string };

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g;

const NAMED_ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  amp: "&",
};

/** 还原 stringify 输出里的实体：命名的（&amp;）和数字的（&#x26; / &#38;）。 */
function decodeEntities(text: string): string {
  return text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (match, hex, dec, name) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (dec) return String.fromCodePoint(Number.parseInt(dec, 10));
    return NAMED_ENTITIES[String(name).toLowerCase()] ?? match;
  });
}

/** 目录从最终的 HTML 里取，标题 id 与锚点永远一致（sanitize 会给 id 加前缀）。 */
export function extractToc(html: string): TocItem[] {
  const toc: TocItem[] = [];
  for (const match of html.matchAll(/<h([1-3]) id="([^"]+)">([\s\S]*?)<\/h\1>/g)) {
    const text = decodeEntities(match[3].replace(/<[^>]+>/g, "")).trim();
    toc.push({ depth: Number(match[1]), id: match[2], text });
  }
  return toc;
}

/** 中日韩文字约 400 字/分钟，其他文字约 220 词/分钟。 */
export function estimateReadingMinutes(markdown: string): number {
  const cjkCount = (markdown.match(CJK) ?? []).length;
  const words = (markdown.replace(CJK, " ").match(/[A-Za-z0-9_]+/g) ?? []).length;
  return Math.max(1, Math.ceil(cjkCount / 400 + words / 220));
}

export async function renderMarkdown(markdown: string) {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(rehypeSanitize, schema)
    .use(rehypeStringify)
    .process(markdown);
  const html = String(file).replace(/<pre><code class="language-([^"]+)">/g, (_match, lang: string) => {
    const safe = CODE_LANGUAGES.includes(lang as (typeof CODE_LANGUAGES)[number]) ? lang : "text";
    return `<pre><code class="language-${safe}">`;
  });
  return { html, toc: extractToc(html), readingMinutes: estimateReadingMinutes(markdown) };
}
