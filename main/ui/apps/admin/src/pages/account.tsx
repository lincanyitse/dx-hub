import { useState, type FormEvent } from "react";

import { Feedback, useFeedback } from "~/components/feedback";
import { sendJson } from "~/lib/api";

export function AccountPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const { state, run } = useFeedback();

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = await run(
      () => sendJson("POST", "/api/v1/admin/auth/password", { currentPassword: current, newPassword: next }),
      "密码已修改，其他设备上的登录已失效",
    );
    if (ok) {
      setCurrent("");
      setNext("");
    }
  }

  return (
    <section>
      <h1>账号</h1>
      <form className="panel form-grid" onSubmit={submit}>
        <h2 className="wide">修改密码</h2>
        <label>
          当前密码
          <input
            type="password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            autoComplete="current-password"
            required
          />
        </label>
        <label>
          新密码（至少 8 位）
          <input
            type="password"
            value={next}
            onChange={(event) => setNext(event.target.value)}
            autoComplete="new-password"
            minLength={8}
            required
          />
        </label>
        <div className="row wide">
          <button type="submit" className="button" disabled={state.kind === "saving"}>
            修改密码
          </button>
          <Feedback state={state} />
        </div>
      </form>
    </section>
  );
}
