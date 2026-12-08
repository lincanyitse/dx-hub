export const adminSite = {
  name: "独阋",
  title: "独阋 管理后台",
};

export function adminDocumentTitle(page: string): string {
  return `${page} · ${adminSite.title}`;
}
