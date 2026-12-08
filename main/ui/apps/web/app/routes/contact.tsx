import { useState, type FormEvent } from "react";

import { buildMeta } from "~/lib/seo";

export function meta() {
  return buildMeta("联系", "发起合作询盘。", "/contact");
}

type State = "idle" | "loading" | "ok" | "rate-limited" | "error";

const MESSAGES: Record<Exclude<State, "idle" | "loading">, string> = {
  ok: "已收到，我会尽快回复。",
  "rate-limited": "提交太频繁了，请稍后再试。",
  error: "提交失败，请检查填写内容后重试。",
};

export default function ContactPage() {
  const [state, setState] = useState<State>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setState("loading");
    try {
      const response = await fetch("/api/v1/public/inquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          projectType: data.get("projectType"),
          budget: data.get("budget"),
          message: data.get("message"),
          website: data.get("website"),
        }),
      });
      if (response.ok) {
        form.reset();
        setState("ok");
      } else {
        setState(response.status === 429 ? "rate-limited" : "error");
      }
    } catch {
      setState("error");
    }
  }

  return (
    <>
      <h1>联系</h1>
      <p className="lead">说说你的项目，我会在两个工作日内回复。</p>
      <form className="stack" onSubmit={onSubmit}>
        <label>
          姓名
          <input name="name" required maxLength={120} autoComplete="name" />
        </label>
        <label>
          邮箱
          <input name="email" type="email" required autoComplete="email" />
        </label>
        <label>
          项目类型
          <select name="projectType" defaultValue="website">
            <option value="website">网站开发</option>
            <option value="backend">后端 / API</option>
            <option value="consulting">技术咨询</option>
            <option value="other">其他</option>
          </select>
        </label>
        <label>
          预算
          <select name="budget" defaultValue="undetermined">
            <option value="undetermined">待沟通</option>
            <option value="under_5k">5 千以内</option>
            <option value="5k_20k">5 千到 2 万</option>
            <option value="over_20k">2 万以上</option>
          </select>
        </label>
        <label>
          需求
          <textarea name="message" required maxLength={4000} />
        </label>
        <div className="field-trap" aria-hidden="true">
          <label>
            网站
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
        </div>
        <div>
          <button className="button" type="submit" disabled={state === "loading"}>
            {state === "loading" ? "提交中…" : "发送"}
          </button>
        </div>
        {state !== "idle" && state !== "loading" ? (
          <p className={`notice${state === "ok" ? " ok" : ""}`} role="status">
            {MESSAGES[state]}
          </p>
        ) : null}
      </form>
    </>
  );
}
