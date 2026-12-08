import { siteConfig } from "../site.config";

type MetaDescriptor =
  | { title: string }
  | { name: string; content: string }
  | { tagName: "link"; rel: "canonical"; href: string };

export function buildMeta(pageTitle: string, description: string, path: string): MetaDescriptor[] {
  const title = pageTitle === siteConfig.name ? siteConfig.name : `${pageTitle} · ${siteConfig.name}`;
  return [
    { title },
    { name: "description", content: description },
    { tagName: "link", rel: "canonical", href: new URL(path, siteConfig.url).toString() },
  ];
}
