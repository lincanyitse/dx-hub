import { SkeletonText } from "@dx-hub/ui-kit";
import type { AdminCategory, AdminPost } from "@dx-hub/api-client";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { DeleteWithConfirm } from "~/components/confirm-button";
import { CoverField, type CoverValue } from "~/components/cover-field";
import { Feedback, useFeedback } from "~/components/feedback";
import { ConfirmDialog, Modal } from "~/components/modal";
import { fromLocalInput, parseTagSlugs, sendJson, toLocalInput } from "~/lib/api";
import { isDirty, snapshotOf } from "~/lib/form-dirty";
import { useRemote } from "~/lib/use-remote";

type Post = AdminPost;
type Category = AdminCategory;

function toBody(post: Post, patch: Partial<Record<string, unknown>> = {}) {
  return {
    slug: post.slug,
    title: post.title,
    summary: post.summary,
    metaDescription: post.metaDescription,
    bodyMd: post.bodyMd,
    coverMediaId: post.cover?.id ?? null,
    categoryId: post.category?.id ?? null,
    status: post.status,
    publishedAt: post.publishedAt,
    tagSlugs: post.tags.map((tag) => tag.slug),
    ...patch,
  };
}

const EMPTY = {
  slug: "",
  title: "",
  summary: "",
  metaDescription: "",
  bodyMd: "",
  categoryId: "",
  tags: "",
  status: "draft",
  publishedAt: "",
};

/** 预览用和公开站同一个渲染包；按需加载，不拖慢后台首屏。 */
function Preview({ markdown }: { markdown: string }) {
  const [html, setHtml] = useState("");

  useEffect(() => {
    let current = true;
    import("@dx-hub/markdown")
      .then(({ renderMarkdown }) => renderMarkdown(markdown))
      .then((result) => {
        if (current) {
          setHtml(result.html);
        }
      })
      .catch(() => {
        if (current) {
          setHtml("<p>预览失败</p>");
        }
      });
    return () => {
      current = false;
    };
  }, [markdown]);

  return <div className="preview prose" dangerouslySetInnerHTML={{ __html: html }} />;
}

function PostForm({
  editing,
  categories,
  onSaved,
  onDirtyChange,
  onCategoryCreated,
  requestClose,
}: {
  editing: Post | null;
  categories: Category[];
  onSaved: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
  onCategoryCreated: () => void;
  requestClose: () => void;
}) {
  // 只在挂载时计算一次初值，后续按键不重复 map/Date 解析。
  const [initial] = useState(() =>
    editing
    ? {
        slug: editing.slug,
        title: editing.title,
        summary: editing.summary,
        metaDescription: editing.metaDescription,
        bodyMd: editing.bodyMd,
        categoryId: editing.category ? String(editing.category.id) : "",
        tags: editing.tags.map((tag) => tag.slug).join(", "),
        status: editing.status,
        publishedAt: toLocalInput(editing.publishedAt),
      }
    : EMPTY,
  );
  const [form, setForm] = useState(initial);
  const [cover, setCover] = useState<CoverValue>(editing?.cover ?? null);
  const [initialSnapshot] = useState(() => snapshotOf(initial));
  const dirty = isDirty(initialSnapshot, form);
  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);
  const [preview, setPreview] = useState(false);
  const submitFeedback = useFeedback();
  const [newCategory, setNewCategory] = useState({ name: "", slug: "" });
  const categoryFeedback = useFeedback();

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // 新建只提交表单字段；编辑先铺 toBody(原对象) 保住接口返回但没进表单的字段，再用表单值覆盖。
    const body = {
      ...(editing ? toBody(editing) : {}),
      slug: form.slug,
      title: form.title,
      summary: form.summary,
      metaDescription: form.metaDescription,
      bodyMd: form.bodyMd,
      coverMediaId: cover?.id ?? null,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      status: form.status,
      publishedAt: fromLocalInput(form.publishedAt),
      tagSlugs: parseTagSlugs(form.tags),
    };
    const ok = await submitFeedback.run(
      () =>
        editing
          ? sendJson("PUT", `/api/v1/admin/posts/${editing.id}`, body)
          : sendJson("POST", "/api/v1/admin/posts", body),
      editing ? "已更新" : "已创建",
    );
    if (ok) {
      onSaved(editing ? "已更新" : "已创建");
    }
  }

  async function addCategory() {
    const ok = await categoryFeedback.run(() => sendJson("POST", "/api/v1/admin/categories", newCategory), "分类已添加");
    if (ok) {
      setNewCategory({ name: "", slug: "" });
      onCategoryCreated();
    }
  }

  const scheduled = form.status === "published" && form.publishedAt !== "" && new Date(form.publishedAt) > new Date();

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
          placeholder="my-first-post"
          required
        />
      </label>
      <label className="wide">
        摘要（列表里显示）
        <input value={form.summary} onChange={(event) => set("summary", event.target.value)} />
      </label>
      <label className="wide">
        Meta 描述（发布必填，用于搜索结果摘要）
        <input value={form.metaDescription} onChange={(event) => set("metaDescription", event.target.value)} />
      </label>
      <div className="wide">
        <CoverField value={cover} onChange={setCover} />
      </div>
      <label>
        分类
        <select value={form.categoryId} onChange={(event) => set("categoryId", event.target.value)}>
          <option value="">未分类</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        标签（逗号分隔）
        <input value={form.tags} onChange={(event) => set("tags", event.target.value)} placeholder="web, 笔记" />
      </label>

      <div className="wide">
        <div className="row between">
          <label htmlFor="post-body">正文（Markdown，代码高亮语言：ts js tsx jsx python go bash json yaml sql md css html）</label>
          <button type="button" className="button secondary" onClick={() => setPreview((open) => !open)}>
            {preview ? "关闭预览" : "预览"}
          </button>
        </div>
        <div className={preview ? "split" : undefined}>
          <textarea
            id="post-body"
            value={form.bodyMd}
            onChange={(event) => set("bodyMd", event.target.value)}
            rows={14}
          />
          {preview ? <Preview markdown={form.bodyMd} /> : null}
        </div>
      </div>

      <label>
        状态
        <select value={form.status} onChange={(event) => set("status", event.target.value)}>
          <option value="draft">草稿</option>
          <option value="published">发布</option>
        </select>
      </label>
      <label>
        发布时间（填将来的时间即为定时发布）
        <input
          type="datetime-local"
          value={form.publishedAt}
          onChange={(event) => set("publishedAt", event.target.value)}
        />
      </label>
      {scheduled ? (
        <p className="notice wide">
          这是定时发布。到点后文章才满足公开条件，要等下一次重建公开站才会出现在页面里。
        </p>
      ) : null}
      <div className="row wide">
        <button type="submit" className="button" disabled={submitFeedback.state.kind === "saving"}>
          {submitFeedback.state.kind === "saving" ? "保存中…" : editing ? "保存修改" : "创建文章"}
        </button>
        <button type="button" className="button secondary" onClick={requestClose}>
          取消
        </button>
        <Feedback state={submitFeedback.state} />
      </div>

      <fieldset className="wide inline-fieldset">
        <legend>新增分类</legend>
        <input
          aria-label="分类名称"
          placeholder="名称"
          value={newCategory.name}
          onChange={(event) => setNewCategory((current) => ({ ...current, name: event.target.value }))}
        />
        <input
          aria-label="分类 slug"
          placeholder="slug"
          value={newCategory.slug}
          onChange={(event) => setNewCategory((current) => ({ ...current, slug: event.target.value }))}
        />
        <button type="button" className="button secondary" onClick={() => void addCategory()}>
          添加
        </button>
        <Feedback state={categoryFeedback.state} />
      </fieldset>
    </form>
  );
}

/** 包住 Modal 与放弃修改确认：Esc/背景/取消都先经过脏检查，再决定是否关闭。 */
function PostEditor({
  target,
  categories,
  onSaved,
  onCategoryCreated,
  onClosed,
}: {
  target: Post | "new" | null;
  categories: Category[];
  onSaved: (message: string) => void;
  onCategoryCreated: () => void;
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
        title={target === null || target === "new" ? "写文章" : `编辑：${target.title}`}
        size="lg"
        onClose={requestClose}
      >
        {target === null ? null : (
          <PostForm
            editing={target === "new" ? null : target}
            categories={categories}
            onSaved={onSaved}
            onDirtyChange={(dirty) => {
              dirtyRef.current = dirty;
            }}
            onCategoryCreated={onCategoryCreated}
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

export function PostsPage() {
  const postList = useRemote<Post[]>("/api/v1/admin/posts");
  const categoryList = useRemote<Category[]>("/api/v1/admin/categories");
  const [target, setTarget] = useState<Post | "new" | null>(null);
  const newButtonRef = useRef<HTMLButtonElement>(null);
  const { state, run, notify } = useFeedback();

  const posts = postList.data;
  const categories = categoryList.data ?? [];

  async function change(post: Post, patch: Partial<Record<string, unknown>>, okText: string) {
    const ok = await run(() => sendJson("PUT", `/api/v1/admin/posts/${post.id}`, toBody(post, patch)), okText);
    if (ok) {
      postList.reload();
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
    postList.reload();
    closeEditor();
    notify(message);
  }

  function label(post: Post): { text: string; className: string } {
    if (post.status !== "published") {
      return { text: "草稿", className: "badge-draft" };
    }
    if (post.publishedAt && new Date(post.publishedAt) > new Date()) {
      return { text: "定时", className: "badge-following" };
    }
    return { text: "已发布", className: "badge-published" };
  }

  return (
    <section>
      <div className="row between">
        <h1>博客</h1>
        <button type="button" className="button" ref={newButtonRef} onClick={() => setTarget("new")}>
          写文章
        </button>
      </div>
      <p className="muted">发布或修改后，公开站需要重新构建才会更新；定时发布最晚在下一次重建时生效。</p>
      <Feedback state={state} />
      {postList.failed ? (
        <p className="feedback error" role="alert">
          文章列表加载失败。
          <button type="button" className="link" onClick={postList.reload}>
            重试
          </button>
        </p>
      ) : null}
      {posts === null && !postList.failed ? <SkeletonText lines={6} /> : null}
      {posts !== null && posts.length === 0 ? <p className="muted">还没有文章。</p> : null}
      {posts !== null && posts.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>标题</th>
              <th>分类</th>
              <th>状态</th>
              <th>发布时间</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {posts.map((post) => {
              const badge = label(post);
              const active = target !== null && target !== "new" && target.id === post.id;
              return (
                <tr key={post.id} className={active ? "row-active" : undefined}>
                  <td>
                    {post.title}
                    <div className="muted">{post.slug}</div>
                  </td>
                  <td>{post.category?.name ?? "—"}</td>
                  <td>
                    <span className={`badge ${badge.className}`}>{badge.text}</span>
                  </td>
                  <td className="muted">{post.publishedAt ? new Date(post.publishedAt).toLocaleString("zh-CN") : "—"}</td>
                  <td className="actions">
                    <button type="button" className="link" onClick={() => setTarget(post)}>
                      编辑
                    </button>
                    <button
                      type="button"
                      className="link"
                      onClick={() =>
                        void change(
                          post,
                          post.status === "published" ? { status: "draft" } : { status: "published" },
                          post.status === "published" ? "已转为草稿" : "已发布",
                        )
                      }
                    >
                      {post.status === "published" ? "转草稿" : "发布"}
                    </button>
                    <DeleteWithConfirm
                      name={post.title}
                      onConfirm={async () => {
                        await sendJson("DELETE", `/api/v1/admin/posts/${post.id}`);
                        postList.reload();
                      }}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <PostEditor
        target={target}
        categories={categories}
        onSaved={handleSaved}
        onCategoryCreated={categoryList.reload}
        onClosed={closeEditor}
      />
    </section>
  );
}
