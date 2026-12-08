import { useState, type FormEvent } from "react";
import { adminFetch, readJson, setAccessToken } from "@dx-hub/api-client";

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const response = await adminFetch("/api/v1/admin/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
    }, false);
    if (!response.ok) {
      setError("邮箱或密码不正确");
      return;
    }
    const body = await readJson<{ accessToken: string }>(response);
    setAccessToken(body.accessToken);
    onSuccess();
  }

  return (
    <form onSubmit={onSubmit}>
      <h1>登录</h1>
      <label>邮箱<input name="email" type="email" required /></label>
      <label>密码<input name="password" type="password" required minLength={8} /></label>
      <button type="submit">进入后台</button>
      {error ? <p>{error}</p> : null}
    </form>
  );
}
