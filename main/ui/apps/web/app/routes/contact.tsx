import { useState, type FormEvent } from "react";

import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

export function meta() {
  return buildMeta("联系", "发起合作询盘。", "/contact");
}

export default function ContactPage() {
  const [state, setState] = useState<"idle" | "loading" | "ok" | "error">("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("loading");
    const form = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/public/inquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.get("name"),
        email: form.get("email"),
        projectType: form.get("projectType"),
        budget: form.get("budget"),
        message: form.get("message"),
        website: form.get("website"),
      }),
    });
    setState(response.ok ? "ok" : "error");
  }

  return (
    <main className={styles.page}>
      <h1>联系</h1>
      <form onSubmit={onSubmit}>
        <label>姓名<input name="name" required /></label>
        <label>邮箱<input name="email" type="email" required /></label>
        <label>项目类型
          <select name="projectType" defaultValue="website"><option value="website">网站</option><option value="content">内容</option><option value="consulting">咨询</option></select>
        </label>
        <label>预算
          <select name="budget" defaultValue="undetermined"><option value="undetermined">待定</option><option value="under_5k">5千以内</option><option value="over_5k">5千以上</option></select>
        </label>
        <label>需求<textarea name="message" required /></label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px" }} />
        <button type="submit" disabled={state === "loading"}>{state === "loading" ? "提交中" : "发送"}</button>
        {state === "ok" ? <p>已收到，我会尽快回复。</p> : null}
        {state === "error" ? <p>提交失败，请稍后再试。</p> : null}
      </form>
    </main>
  );
}
