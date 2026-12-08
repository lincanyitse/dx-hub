import type { Config } from "@react-router/dev/config";

export default {
  ssr: false,
  // 静态托管没有运行时服务器，不能响应 /__manifest。
  // 主题切换的内联脚本如果以后加 CSP，需要 nonce 或 hash。
  routeDiscovery: { mode: "initial" },
  async prerender({ getStaticPaths }) {
    const base = process.env.API_INTERNAL_URL;
    const contentPaths = ["/resume", "/works", "/blog", "/contact", "/404"];
    if (!base) {
      return [...getStaticPaths(), ...contentPaths];
    }
    const works = (await (await fetch(`${base}/api/v1/public/works`)).json()) as {
      items?: { slug: string }[];
    };
    const posts = (await (await fetch(`${base}/api/v1/public/posts`)).json()) as {
      items?: { slug: string }[];
    };
    const categories = (await (await fetch(`${base}/api/v1/public/categories`)).json()) as {
      slug: string;
    }[];
    const tags = (await (await fetch(`${base}/api/v1/public/tags`)).json()) as { slug: string }[];
    return [
      ...getStaticPaths(),
      ...contentPaths,
      ...(works.items ?? []).map((item) => `/works/${item.slug}`),
      ...(posts.items ?? []).map((item) => `/blog/${item.slug}`),
      ...categories.map((item) => `/blog/category/${item.slug}`),
      ...tags.map((item) => `/blog/tag/${item.slug}`),
    ];
  },
} satisfies Config;
