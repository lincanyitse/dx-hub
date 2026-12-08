import { useState } from "react";

import { Feedback, useFeedback } from "~/components/feedback";
import { sendJson } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

type Inquiry = {
  id: number;
  name: string;
  email: string;
  projectType: string;
  budget: string;
  message: string;
  status: string;
  note: string;
  createdAt: string;
};

const STATUSES: Record<string, string> = {
  new: "新",
  following: "跟进中",
  won: "成交",
  closed: "关闭",
};
const PROJECT_TYPES: Record<string, string> = {
  website: "网站开发",
  backend: "后端 / API",
  consulting: "技术咨询",
  other: "其他",
};
const BUDGETS: Record<string, string> = {
  undetermined: "待沟通",
  under_5k: "5 千以内",
  "5k_20k": "5 千到 2 万",
  over_20k: "2 万以上",
};

function InquiryCard({ item, onSaved }: { item: Inquiry; onSaved: () => void }) {
  const [status, setStatus] = useState(item.status);
  const [note, setNote] = useState(item.note);
  const { state, run } = useFeedback();

  async function save() {
    const ok = await run(() => sendJson("PATCH", `/api/v1/admin/inquiries/${item.id}`, { status, note }));
    if (ok) {
      onSaved();
    }
  }

  return (
    <li className="card">
      <div className="row between">
        <strong>{item.name}</strong>
        <span className={`badge badge-${item.status}`}>{STATUSES[item.status] ?? item.status}</span>
      </div>
      <p className="muted">
        <a href={`mailto:${item.email}`}>{item.email}</a> · {PROJECT_TYPES[item.projectType] ?? item.projectType} ·{" "}
        {BUDGETS[item.budget] ?? item.budget} · {new Date(item.createdAt).toLocaleString("zh-CN")}
      </p>
      <p className="message">{item.message}</p>
      <div className="form-grid">
        <label>
          状态
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="wide">
          备注
          <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} />
        </label>
      </div>
      <div className="row">
        <button type="button" className="button" onClick={save} disabled={state.kind === "saving"}>
          保存
        </button>
        <Feedback state={state} />
      </div>
    </li>
  );
}

export function InquiriesPage() {
  const { data, failed: loadError, reload } = useRemote<{ items: Inquiry[] }>("/api/v1/admin/inquiries");
  const [filter, setFilter] = useState("");
  const items = data?.items ?? null;

  const visible = (items ?? []).filter((item) => !filter || item.status === filter);

  return (
    <section>
      <div className="row between">
        <h1>询盘</h1>
        <label className="inline">
          状态
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">全部</option>
            {Object.entries(STATUSES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {loadError ? <p className="feedback error">加载失败，请刷新重试。</p> : null}
      {items === null && !loadError ? <p className="muted">加载中…</p> : null}
      {items !== null && visible.length === 0 ? <p className="muted">没有符合条件的询盘。</p> : null}
      <ul className="stack-list">
        {visible.map((item) => (
          <InquiryCard key={item.id} item={item} onSaved={reload} />
        ))}
      </ul>
    </section>
  );
}
