import { siteConfig } from "../site.config";

type MetaDescriptor =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { tagName: "link"; rel: "canonical"; href: string };

type MetaOptions = { noindex?: boolean; type?: "website" | "article" };

export function buildMeta(
  pageTitle: string,
  description: string,
  path: string,
  options: MetaOptions = {},
): MetaDescriptor[] {
  const title = pageTitle === siteConfig.name ? siteConfig.name : `${pageTitle} · ${siteConfig.name}`;
  const url = new URL(path, siteConfig.url).toString();
  const meta: MetaDescriptor[] = [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: url },
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: options.type ?? "website" },
    { property: "og:url", content: url },
    { property: "og:site_name", content: siteConfig.name },
  ];
  if (options.noindex) {
    meta.push({ name: "robots", content: "noindex" });
  }
  return meta;
}
