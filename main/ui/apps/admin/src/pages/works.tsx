import { useState, type FormEvent } from "react";

import { Feedback, useFeedback } from "~/components/feedback";
import { fromLocalInput, parseTagSlugs, sendJson, toLocalInput } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

type Work = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  role: string;
  processMd: string;
  resultMd: string;
  links: { label: string; url: string }[];
  cover: { id: number } | null;
  featured: boolean;
  sortOrder: number;
  status: string;
  publishedAt: string | null;
  metaDescription: string;
  tags: { id: number; name: string; slug: string }[];
};

function toBody(work: Work, patch: Partial<Record<string, unknown>> = {}) {
  return {
    slug: work.slug,
    title: work.title,
    summary: work.summary,
    role: work.role,
    processMd: work.processMd,
    resultMd: work.resultMd,
    links: work.links,
    coverMediaId: work.cover?.id ?? null,
    featured: work.featured,
    sortOrder: work.sortOrder,
    status: work.status,
    publishedAt: work.publishedAt,
    metaDescription: work.metaDescription,
    tagSlugs: work.tags.map((tag) => tag.slug),
    ...patch,
  };
}

const EMPTY = {
  slug: "",
  title: "",
  summary: "",
  role: "",
  processMd: "",
  resultMd: "",
  metaDescription: "",
  tags: "",
  featured: false,
  status: "draft",
  publishedAt: "",
};

function WorkForm({ editing, onDone }: { editing: Work | null; onDone: () => void }) {
  const [form, setForm] = useState(
    editing
      ? {
          slug: editing.slug,
          title: editing.title,
          summary: editing.summary,
          role: editing.role,
          processMd: editing.processMd,
          resultMd: editing.resultMd,
          metaDescription: editing.metaDescription,
          tags: editing.tags.map((tag) => tag.slug).join(", "),
          featured: editing.featured,
          status: editing.status,
          publishedAt: toLocalInput(editing.publishedAt),
        }
      : EMPTY,
  );
  const { state, run } = useFeedback();

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = {
      slug: form.slug,
      title: form.title,
      summary: form.summary,
      role: form.role,
      processMd: form.processMd,
      resultMd: form.resultMd,
      links: editing?.links ?? [],
      coverMediaId: editing?.cover?.id ?? null,
      featured: form.featured,
      sortOrder: editing?.sortOrder ?? 0,
      status: form.status,
      publishedAt: fromLocalInput(form.publishedAt),
      metaDescription: form.metaDescription,
      tagSlugs: parseTagSlugs(form.tags),
    };
    const ok = await run(
      () =>
        editing
          ? sendJson("PUT", `/api/v1/admin/works/${editing.id}`, body)
          : sendJson("POST", "/api/v1/admin/works", body),
      editing ? "已更新" : "已创建",
    );
    if (ok) {
      if (!editing) {
        setForm(EMPTY);
      }
      onDone();
    }
  }

  return (
    <form className="panel form-grid" onSubmit={submit}>
      <h2 className="wide">{editing ? `编辑：${editing.title}` : "新建作品"}</h2>
      <label>
        标题
        <input value={form.title} onChange={(event) => set("title", event.target.value)} required />
      </label>
      <label>
        slug
        <input
          value={form.slug}
          onChange={(event) => set("slug", event.target.value)}
          placeholder="my-first-work"
          required
        />
      </label>
      <label className="wide">
        摘要
        <input value={form.summary} onChange={(event) => set("summary", event.target.value)} />
      </label>
      <label>
        我的角色
        <input value={form.role} onChange={(event) => set("role", event.target.value)} />
      </label>
      <label>
        标签（逗号分隔）
        <input value={form.tags} onChange={(event) => set("tags", event.target.value)} placeholder="web, api" />
      </label>
      <label className="wide">
        过程（Markdown）
        <textarea value={form.processMd} onChange={(event) => set("processMd", event.target.value)} rows={4} />
      </label>
      <label className="wide">
        成果（Markdown）
        <textarea value={form.resultMd} onChange={(event) => set("resultMd", event.target.value)} rows={3} />
      </label>
      <label className="wide">
        Meta 描述（发布必填）
        <input value={form.metaDescription} onChange={(event) => set("metaDescription", event.target.value)} />
      </label>
      <label>
        状态
        <select value={form.status} onChange={(event) => set("status", event.target.value)}>
          <option value="draft">草稿</option>
          <option value="published">发布</option>
        </select>
      </label>
      <label>
        发布时间（留空为立即）
        <input
          type="datetime-local"
          value={form.publishedAt}
          onChange={(event) => set("publishedAt", event.target.value)}
        />
      </label>
      <label className="check wide">
        <input
          type="checkbox"
          checked={form.featured}
          onChange={(event) => set("featured", event.target.checked)}
        />
        精选，显示在首页
      </label>
      <div className="row wide">
        <button type="submit" className="button" disabled={state.kind === "saving"}>
          {editing ? "保存修改" : "创建作品"}
        </button>
        {editing ? (
          <button type="button" className="button secondary" onClick={onDone}>
            取消编辑
          </button>
        ) : null}
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function WorksPage() {
  const { data, failed, reload } = useRemote<Work[]>("/api/v1/admin/works");
  const works = data ?? (failed ? [] : null);
  const [editing, setEditing] = useState<Work | null>(null);
  const [formKey, setFormKey] = useState(0);
  const { state, run } = useFeedback();

  async function change(work: Work, patch: Partial<Record<string, unknown>>, okText: string) {
    const ok = await run(() => sendJson("PUT", `/api/v1/admin/works/${work.id}`, toBody(work, patch)), okText);
    if (ok) {
      reload();
    }
  }

  async function remove(work: Work) {
    if (!window.confirm(`确定删除「${work.title}」？这个操作不能撤销。`)) {
      return;
    }
    const ok = await run(() => sendJson("DELETE", `/api/v1/admin/works/${work.id}`), "已删除");
    if (ok) {
      reload();
    }
  }

  function done() {
    setEditing(null);
    setFormKey((key) => key + 1);
    reload();
  }

  return (
    <section>
      <h1>作品</h1>
      <p className="muted">发布或修改后，公开站需要重新构建才会更新（见 README 的「发布公开站」）。</p>
      <Feedback state={state} />
      {works === null ? <p className="muted">加载中…</p> : null}
      {works !== null && works.length === 0 ? <p className="muted">还没有作品。</p> : null}
      {works !== null && works.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>标题</th>
              <th>slug</th>
              <th>状态</th>
              <th>精选</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {works.map((work) => (
              <tr key={work.id}>
                <td>{work.title}</td>
                <td className="muted">{work.slug}</td>
                <td>
                  <span className={`badge badge-${work.status}`}>{work.status === "published" ? "已发布" : "草稿"}</span>
                </td>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`精选 ${work.title}`}
                    checked={work.featured}
                    onChange={(event) =>
                      void change(work, { featured: event.target.checked }, event.target.checked ? "已设为精选" : "已取消精选")
                    }
                  />
                </td>
                <td className="actions">
                  <button type="button" className="link" onClick={() => setEditing(work)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className="link"
                    onClick={() =>
                      void change(
                        work,
                        work.status === "published" ? { status: "draft" } : { status: "published" },
                        work.status === "published" ? "已转为草稿" : "已发布",
                      )
                    }
                  >
                    {work.status === "published" ? "转草稿" : "发布"}
                  </button>
                  <button type="button" className="link danger" onClick={() => void remove(work)}>
                    删除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <WorkForm key={`${editing?.id ?? "new"}-${formKey}`} editing={editing} onDone={done} />
    </section>
  );
}
