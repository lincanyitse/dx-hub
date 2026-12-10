import { EmptyState, ThemeToggle } from "@dx-hub/ui-kit";
import type { ReactNode } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  NavLink,
  Outlet,
  Scripts,
  ScrollRestoration,
} from "react-router";

import { siteConfig } from "~/site.config";

import type { Route } from "./+types/root";

import "./styles/global.css";

// 在首屏绘制前恢复手动选择的主题，避免闪烁。以后加 CSP 时需要给这段脚本加 nonce 或 hash。
const THEME_SCRIPT = `try{var t=localStorage.getItem("dxhub-theme");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t}}catch(e){}`;

const NAV_ITEMS = [
  { to: "/", label: "首页", end: true },
  { to: "/resume", label: "简历" },
  { to: "/works", label: "作品" },
  { to: "/blog", label: "博客" },
  { to: "/contact", label: "联系" },
];

export function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        <Meta />
        <Links />
      </head>
      <body>
        <noscript>
          <p className="noscript-note">本站的大部分内容无需 JavaScript 即可阅读；联系表单与标签筛选需要开启 JavaScript。</p>
        </noscript>
        <a className="skip-link" href="#main">
          跳到正文
        </a>
        <header className="site-header">
          <div className="inner">
            <NavLink to="/" className="brand">
              {siteConfig.name}
            </NavLink>
            {/* 窄屏用原生 details 折叠，无 JS 也能展开。 */}
            <details className="nav-disclosure">
              <summary aria-label="展开导航">
                <span className="nav-icon" aria-hidden="true">
                  ☰
                </span>
                导航
              </summary>
              <nav className="nav" aria-label="主导航">
                {NAV_ITEMS.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end}>
                    {item.label}
                  </NavLink>
                ))}
              </nav>
            </details>
            <nav className="nav nav-desktop" aria-label="主导航">
              {NAV_ITEMS.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </header>
        <main id="main" className="container">
          {children}
        </main>
        <footer className="site-footer">
          <div className="inner">
            <span>© 2026 {siteConfig.name}</span>
            <NavLink to="/contact">发起合作</NavLink>
          </div>
        </footer>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export function HydrateFallback() {
  return <p>加载中…</p>;
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "出错了";
  let details = "页面暂时无法显示。";
  let stack: string | undefined;

  if (isRouteErrorResponse(error)) {
    title = error.status === 404 ? "页面不存在" : "出错了";
    details = error.status === 404 ? "这个地址没有对应的页面。" : error.statusText || details;
  } else if (import.meta.env.DEV && error instanceof Error) {
    details = error.message;
    stack = error.stack;
  }

  return (
    <>
      <EmptyState
        title={title}
        description={details}
        action={
          <NavLink className="button" to="/">
            返回首页
          </NavLink>
        }
      />
      {stack ? (
        <pre>
          <code>{stack}</code>
        </pre>
      ) : null}
    </>
  );
}
