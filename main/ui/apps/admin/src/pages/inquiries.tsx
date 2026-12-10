import { useState } from "react";

import { Pagination, SkeletonText } from "@dx-hub/ui-kit";
import type { AdminInquiry } from "@dx-hub/api-client";

import { Feedback, useFeedback } from "~/components/feedback";
import { sendJson } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

type Inquiry = AdminInquiry;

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
  const dirty = status !== item.status || note !== item.note;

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
        <button type="button" className="button" onClick={save} disabled={!dirty || state.kind === "saving"}>
          保存
        </button>
        <Feedback state={state} />
      </div>
    </li>
  );
}

export function InquiriesPage() {
  const [page, setPage] = useState(1);
  const { data, failed: loadError, reload } = useRemote<{ items: Inquiry[]; total: number; page: number; pageSize: number }>(
    `/api/v1/admin/inquiries?page=${page}&pageSize=20`,
  );
  const [filter, setFilter] = useState("");
  const items = data?.items ?? null;
  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const visible = (items ?? []).filter((item) => !filter || item.status === filter);

  return (
    <section>
      <div className="row between">
        <h1>询盘</h1>
        <div className="filter-tabs" role="group" aria-label="按状态筛选">
          <button type="button" className="chip" aria-pressed={filter === ""} onClick={() => setFilter("")}>
            全部
          </button>
          {Object.entries(STATUSES).map(([value, label]) => (
            <button key={value} type="button" className="chip" aria-pressed={filter === value} onClick={() => setFilter(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>
      {loadError ? <p className="feedback error">加载失败，请刷新重试。</p> : null}
      {items === null && !loadError ? <SkeletonText lines={3} /> : null}
      {items !== null && visible.length === 0 ? <p className="muted">没有符合条件的询盘。</p> : null}
      <ul className="stack-list">
        {visible.map((item) => (
          <InquiryCard key={item.id} item={item} onSaved={reload} />
        ))}
      </ul>
      <Pagination page={page} pageCount={pageCount} onChange={setPage} label="询盘分页" />
    </section>
  );
}
