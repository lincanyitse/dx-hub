import { useEffect, useState } from "react";
import { BrowserRouter, NavLink, Route, Routes } from "react-router";
import { adminFetch, getAccessToken, setAccessToken } from "@dx-hub/api-client";

import { Dashboard } from "~/pages/dashboard";
import { InquiriesAdmin, PostsAdmin, ResumeAdmin, WorksAdmin } from "~/pages/content";
import { LoginPage } from "~/pages/login";
import { NotFound } from "~/pages/not-found";

function Account() {
  return (
    <section>
      <h1>账号</h1>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await adminFetch("/api/v1/admin/auth/password", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              currentPassword: form.get("current"),
              newPassword: form.get("next"),
            }),
          });
        }}
      >
        <label>当前密码<input name="current" type="password" required /></label>
        <label>新密码<input name="next" type="password" required minLength={8} /></label>
        <button type="submit">修改密码</button>
      </form>
    </section>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    adminFetch("/api/v1/admin/auth/me")
      .then((response) => setAuthed(response.ok))
      .finally(() => setReady(true));
  }, []);

  if (!ready) return <p>加载中</p>;
  if (!authed || !getAccessToken()) {
    return <LoginPage onSuccess={() => setAuthed(true)} />;
  }

  return (
    <BrowserRouter basename="/admin">
      <header>
        <NavLink to="/">仪表盘</NavLink>
        <NavLink to="/resume">简历</NavLink>
        <NavLink to="/works">作品</NavLink>
        <NavLink to="/posts">博客</NavLink>
        <NavLink to="/inquiries">询盘</NavLink>
        <NavLink to="/account">账号</NavLink>
        <button
          type="button"
          onClick={async () => {
            await adminFetch("/api/v1/admin/auth/logout", { method: "POST" });
            setAccessToken(null);
            setAuthed(false);
          }}
        >
          登出
        </button>
      </header>
      <Routes>
        <Route index element={<Dashboard />} />
        <Route path="resume" element={<ResumeAdmin />} />
        <Route path="works" element={<WorksAdmin />} />
        <Route path="posts" element={<PostsAdmin />} />
        <Route path="inquiries" element={<InquiriesAdmin />} />
        <Route path="account" element={<Account />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  );
}
