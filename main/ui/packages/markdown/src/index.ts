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
  const toc: TocItem[] = [];
  for (const match of markdown.matchAll(/^(#{1,3})\s+(.+)$/gm)) {
    const text = match[2].trim();
    toc.push({
      depth: match[1].length,
      text,
      id: text
        .toLowerCase()
        .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
        .replace(/^-|-$/g, ""),
    });
  }
  const readingMinutes = Math.max(1, Math.ceil(markdown.replace(/\s/g, "").length / 400));
  return { html, toc, readingMinutes };
}
