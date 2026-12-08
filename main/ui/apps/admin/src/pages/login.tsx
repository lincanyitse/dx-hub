import { useState, type FormEvent } from "react";
import { adminFetch, readJson, setAccessToken } from "@dx-hub/api-client";

import { errorMessage } from "~/lib/api";

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await adminFetch(
        "/api/v1/admin/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
        },
        false,
      );
      const body = await readJson<{ accessToken: string }>(response);
      setAccessToken(body.accessToken);
      onSuccess();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form className="panel login-card" onSubmit={onSubmit}>
        <h1>独阋 · 后台登录</h1>
        <label>
          邮箱
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          密码
          <input name="password" type="password" autoComplete="current-password" required minLength={8} />
        </label>
        <button type="submit" className="button" disabled={busy}>
          {busy ? "登录中…" : "进入后台"}
        </button>
        {error ? (
          <p className="feedback error" role="alert">
            {error}
          </p>
        ) : null}
      </form>
    </main>
  );
}
