import { useEffect, useState, type FormEvent } from "react";

import { Feedback, useFeedback } from "~/components/feedback";
import { fromLocalInput, parseTagSlugs, sendJson, toLocalInput } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

type Post = {
  id: number;
  slug: string;
  title: string;
  summary: string;
  metaDescription: string;
  bodyMd: string;
  cover: { id: number } | null;
  category: { id: number; name: string; slug: string } | null;
  status: string;
  publishedAt: string | null;
  tags: { id: number; name: string; slug: string }[];
};

type Category = { id: number; name: string; slug: string };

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
  onDone,
  onCategoryCreated,
}: {
  editing: Post | null;
  categories: Category[];
  onDone: () => void;
  onCategoryCreated: () => void;
}) {
  const [form, setForm] = useState(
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
  const [preview, setPreview] = useState(false);
  const [newCategory, setNewCategory] = useState({ name: "", slug: "" });
  const { state, run } = useFeedback();
  const categoryFeedback = useFeedback();

  function set<K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = {
      slug: form.slug,
      title: form.title,
      summary: form.summary,
      metaDescription: form.metaDescription,
      bodyMd: form.bodyMd,
      coverMediaId: editing?.cover?.id ?? null,
      categoryId: form.categoryId ? Number(form.categoryId) : null,
      status: form.status,
      publishedAt: fromLocalInput(form.publishedAt),
      tagSlugs: parseTagSlugs(form.tags),
    };
    const ok = await run(
      () =>
        editing ? sendJson("PUT", `/api/v1/admin/posts/${editing.id}`, body) : sendJson("POST", "/api/v1/admin/posts", body),
      editing ? "已更新" : "已创建",
    );
    if (ok) {
      if (!editing) {
        setForm(EMPTY);
      }
      onDone();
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
    <form className="panel form-grid" onSubmit={submit}>
      <h2 className="wide">{editing ? `编辑：${editing.title}` : "写文章"}</h2>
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
        <button type="submit" className="button" disabled={state.kind === "saving"}>
          {editing ? "保存修改" : "创建文章"}
        </button>
        {editing ? (
          <button type="button" className="button secondary" onClick={onDone}>
            取消编辑
          </button>
        ) : null}
        <Feedback state={state} />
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

export function PostsPage() {
  const postList = useRemote<Post[]>("/api/v1/admin/posts");
  const categoryList = useRemote<Category[]>("/api/v1/admin/categories");
  const posts = postList.data ?? (postList.failed ? [] : null);
  const categories = categoryList.data ?? [];
  const [editing, setEditing] = useState<Post | null>(null);
  const [formKey, setFormKey] = useState(0);
  const { state, run } = useFeedback();

  const reloadPosts = postList.reload;
  const reloadCategories = categoryList.reload;

  async function change(post: Post, patch: Partial<Record<string, unknown>>, okText: string) {
    const ok = await run(() => sendJson("PUT", `/api/v1/admin/posts/${post.id}`, toBody(post, patch)), okText);
    if (ok) {
      reloadPosts();
    }
  }

  async function remove(post: Post) {
    if (!window.confirm(`确定删除「${post.title}」？这个操作不能撤销。`)) {
      return;
    }
    const ok = await run(() => sendJson("DELETE", `/api/v1/admin/posts/${post.id}`), "已删除");
    if (ok) {
      reloadPosts();
    }
  }

  function done() {
    setEditing(null);
    setFormKey((key) => key + 1);
    reloadPosts();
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
      <h1>博客</h1>
      <p className="muted">发布或修改后，公开站需要重新构建才会更新；定时发布最晚在下一次重建时生效。</p>
      <Feedback state={state} />
      {posts === null ? <p className="muted">加载中…</p> : null}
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
              return (
                <tr key={post.id}>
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
                    <button type="button" className="link" onClick={() => setEditing(post)}>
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
                    <button type="button" className="link danger" onClick={() => void remove(post)}>
                      删除
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      <PostForm
        key={`${editing?.id ?? "new"}-${formKey}`}
        editing={editing}
        categories={categories}
        onDone={done}
        onCategoryCreated={reloadCategories}
      />
    </section>
  );
}
