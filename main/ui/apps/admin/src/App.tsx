import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Outlet, Route, Routes } from "react-router";
import { adminFetch, getAccessToken, setAccessToken } from "@dx-hub/api-client";
import { ToastProvider } from "@dx-hub/ui-kit/toast";

import { AccountPage } from "~/pages/account";
import { Dashboard } from "~/pages/dashboard";
import { InquiriesPage } from "~/pages/inquiries";
import { LoginPage } from "~/pages/login";
import { NotFound } from "~/pages/not-found";
import { PostsPage } from "~/pages/posts";
import { ResumePage } from "~/pages/resume";
import { TagsPage } from "~/pages/tags";
import { WorksPage } from "~/pages/works";

const NAV = [
  { to: "/", label: "仪表盘", end: true },
  { to: "/resume", label: "简历" },
  { to: "/works", label: "作品" },
  { to: "/posts", label: "博客" },
  { to: "/inquiries", label: "询盘" },
  { to: "/tags", label: "标签" },
  { to: "/account", label: "账号" },
];

function Layout({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="admin">
      <header className="admin-header">
        <span className="brand">独阋 · 后台</span>
        <nav aria-label="后台导航">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <button type="button" className="link" onClick={onLogout}>
          登出
        </button>
      </header>
      <main className="admin-main">
        <Outlet />
      </main>
    </div>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    adminFetch("/api/v1/admin/auth/me")
      .then((response) => setAuthed(response.ok))
      .catch(() => setAuthed(false))
      .finally(() => setReady(true));
  }, []);

  async function logout() {
    await adminFetch("/api/v1/admin/auth/logout", { method: "POST" }).catch(() => undefined);
    setAccessToken(null);
    setAuthed(false);
  }

  if (!ready) {
    return <p className="boot">加载中…</p>;
  }
  if (!authed || !getAccessToken()) {
    return (
      <ToastProvider>
        <LoginPage onSuccess={() => setAuthed(true)} />
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <BrowserRouter basename="/admin">
        <Routes>
          <Route element={<Layout onLogout={() => void logout()} />}>
            <Route index element={<Dashboard />} />
            <Route path="resume" element={<ResumePage />} />
            <Route path="works" element={<WorksPage />} />
            <Route path="posts" element={<PostsPage />} />
            <Route path="inquiries" element={<InquiriesPage />} />
            <Route path="tags" element={<TagsPage />} />
            <Route path="account" element={<AccountPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </ToastProvider>
  );
}
