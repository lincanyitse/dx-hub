export const siteConfig = {
  name: "独阋",
  description: "个人简历、博客与自由职业作品展示。",
  // 构建时由 VITE_SITE_URL 提供，用于 canonical 与 Open Graph。
  url: import.meta.env.VITE_SITE_URL ?? "http://127.0.0.1:5173",
  /** 首页「能提供什么」区块。静态维护，等 V1 的服务页再考虑进后台。 */
  services: [
    { title: "产品开发", description: "从想法到上线的全栈实现，含前端界面与后端接口。" },
    { title: "前后端协作", description: "接口契约先行，前后端并行开发，减少返工。" },
    { title: "技术咨询", description: "架构选型、代码审查与性能排查，按次或按阶段交付。" },
  ],
};
