import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/home.tsx"),
  route("resume", "routes/resume.tsx"),
  route("works", "routes/works.tsx"),
  route("works/:slug", "routes/work.tsx"),
  route("blog", "routes/blog.tsx"),
  route("blog/page/:page", "routes/blog-page.tsx"),
  route("blog/:slug", "routes/post.tsx"),
  route("blog/category/:slug", "routes/blog-group.tsx"),
  route("blog/tag/:slug", "routes/blog-tag.tsx"),
  route("contact", "routes/contact.tsx"),
  route("404", "routes/not-found.tsx"),
  route("*", "routes/splat.tsx"),
] satisfies RouteConfig;
