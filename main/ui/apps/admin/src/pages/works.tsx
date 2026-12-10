import { SkeletonText } from "@dx-hub/ui-kit";
import type { AdminWork } from "@dx-hub/api-client";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { DeleteWithConfirm } from "~/components/confirm-button";
import { CoverField, type CoverValue } from "~/components/cover-field";
import { cleanLinks, LinksEditor } from "~/components/links-editor";
import { Feedback, useFeedback } from "~/components/feedback";
import { ConfirmDialog, Modal } from "~/components/modal";
import { fromLocalInput, parseTagSlugs, sendJson, toLocalInput } from "~/lib/api";
import { isDirty, snapshotOf } from "~/lib/form-dirty";
import { useRemote } from "~/lib/use-remote";

type Work = AdminWork;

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

function WorkForm({
  editing,
  onSaved,
  onDirtyChange,
  requestClose,
}: {
  editing: Work | null;
  onSaved: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  requestClose: () => void;
}) {
  // 只在挂载时计算一次初值，后续按键不重复 map/Date 解析。
  const [initial] = useState(() =>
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
        links: editing.links,
      }
    : { ...EMPTY, links: [] },
  );
  const [form, setForm] = useState(initial);
  const [cover, setCover] = useState<CoverValue>(editing?.cover ?? null);
  const [initialSnapshot] = useState(() => snapshotOf(initial));
  const dirty = isDirty(initialSnapshot, form);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  const submitFeedback = useFeedback();

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // 新建只提交表单字段；编辑先铺 toBody(原对象) 保住 links/sortOrder 等不在表单里的字段，再用表单值覆盖。
    const body = {
      ...(editing ? toBody(editing) : {}),
      slug: form.slug,
      title: form.title,
      summary: form.summary,
      role: form.role,
      processMd: form.processMd,
      resultMd: form.resultMd,
      coverMediaId: cover?.id ?? null,
      featured: form.featured,
      status: form.status,
      publishedAt: fromLocalInput(form.publishedAt),
      metaDescription: form.metaDescription,
      tagSlugs: parseTagSlugs(form.tags),
      links: cleanLinks(form.links),
    };
    const ok = await submitFeedback.run(
      () =>
        editing
          ? sendJson("PUT", `/api/v1/admin/works/${editing.id}`, body)
          : sendJson("POST", "/api/v1/admin/works", body),
      editing ? "已更新" : "已创建",
    );
    if (ok) {
      onSaved(editing ? "已更新" : "已创建");
    }
  }

  return (
    <form
      className="form-grid"
      onSubmit={(event) => {
        void submit(event);
      }}
    >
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
      <div className="wide">
        <CoverField value={cover} onChange={setCover} />
      </div>
      <div className="wide">
        <LinksEditor value={form.links} onChange={(links) => setForm((current) => ({ ...current, links }))} />
      </div>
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
        <button type="submit" className="button" disabled={submitFeedback.state.kind === "saving"}>
          {submitFeedback.state.kind === "saving" ? "保存中…" : editing ? "保存修改" : "创建作品"}
        </button>
        <button type="button" className="button secondary" onClick={requestClose}>
          取消
        </button>
        <Feedback state={submitFeedback.state} />
      </div>
    </form>
  );
}

/** 包住 Modal 与放弃修改确认：Esc/背景/取消都先经过脏检查，再决定是否关闭。 */
function WorkEditor({
  target,
  onSaved,
  onClosed,
}: {
  target: Work | "new" | null;
  onSaved: (message: string) => void;
  onClosed: () => void;
}) {
  const dirtyRef = useRef(false);
  const [confirming, setConfirming] = useState(false);

  function requestClose() {
    if (dirtyRef.current) {
      setConfirming(true);
      return;
    }
    onClosed();
  }

  return (
    <>
      <Modal
        open={target !== null}
        title={target === null || target === "new" ? "新建作品" : `编辑：${target.title}`}
        size="lg"
        onClose={requestClose}
      >
        {target === null ? null : (
          <WorkForm
            editing={target === "new" ? null : target}
            onSaved={onSaved}
            onDirtyChange={(dirty) => {
              dirtyRef.current = dirty;
            }}
            requestClose={requestClose}
          />
        )}
      </Modal>
      <ConfirmDialog
        open={confirming}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onClosed();
        }}
      />
    </>
  );
}

export function WorksPage() {
  const { data, failed, reload } = useRemote<Work[]>("/api/v1/admin/works");
  const [target, setTarget] = useState<Work | "new" | null>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const { state, run, notify } = useFeedback();

  async function change(work: Work, patch: Partial<Record<string, unknown>>, okText: string) {
    const ok = await run(() => sendJson("PUT", `/api/v1/admin/works/${work.id}`, toBody(work, patch)), okText);
    if (ok) {
      reload();
    }
  }

  function closeEditor() {
    setTarget(null);
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        newButtonRef.current?.focus();
      }
    });
  }

  function handleSaved(message: string) {
    reload();
    closeEditor();
    notify(message);
  }

  return (
    <section>
      <div className="row between">
        <h1>作品</h1>
        <button type="button" className="button" ref={newButtonRef} onClick={() => setTarget("new")}>
          新建作品
        </button>
      </div>
      <p className="muted">发布或修改后，公开站需要重新构建才会更新（见 README 的「发布公开站」）。</p>
      <Feedback state={state} />
      {failed ? (
        <p className="feedback error" role="alert">
          作品列表加载失败。
          <button type="button" className="link" onClick={reload}>
            重试
          </button>
        </p>
      ) : null}
      {data === null && !failed ? <SkeletonText lines={6} /> : null}
      {data !== null && data.length === 0 ? <p className="muted">还没有作品。</p> : null}
      {data !== null && data.length > 0 ? (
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
            {data.map((work) => {
              const active = target !== null && target !== "new" && target.id === work.id;
              return (
                <tr key={work.id} className={active ? "row-active" : undefined}>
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
                    <button type="button" className="link" onClick={() => setTarget(work)}>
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
                    <DeleteWithConfirm
                      name={work.title}
                      onConfirm={async () => {
                        await sendJson("DELETE", `/api/v1/admin/works/${work.id}`);
                        reload();
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <WorkEditor target={target} onSaved={handleSaved} onClosed={closeEditor} />
    </section>
  );
}
