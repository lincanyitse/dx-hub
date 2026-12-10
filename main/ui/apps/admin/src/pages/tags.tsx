import { Badge, Button, EmptyState, Field, SkeletonText } from "@dx-hub/ui-kit";
import { useState } from "react";

import { DeleteWithConfirm } from "~/components/confirm-button";
import { Feedback, useFeedback } from "~/components/feedback";
import { sendJson } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

type Tag = { id: number; name: string; slug: string };

export function TagsPage() {
  const { data, failed, reload } = useRemote<Tag[]>("/api/v1/admin/tags");
  const [editing, setEditing] = useState<Tag | null>(null);
  const { state, run } = useFeedback();

  async function submit(values: { name: string; slug: string }) {
    const ok = await run(
      () =>
        editing
          ? sendJson("PUT", `/api/v1/admin/tags/${editing.id}`, values)
          : sendJson("POST", "/api/v1/admin/tags", values),
      editing ? "标签已更新" : "标签已创建",
    );
    if (ok) {
      setEditing(null);
      reload();
    }
  }

  return (
    <section>
      <div className="row between">
        <h1>标签</h1>
      </div>
      <p className="muted">删除标签会自动解除作品与文章的关联；改名会同步 slug，旧链接会 404。</p>
      <Feedback state={state} />

      {failed ? (
        <p className="feedback error" role="alert">
          标签加载失败。
          <button type="button" className="link" onClick={reload}>
            重试
          </button>
        </p>
      ) : null}
      {data === null && !failed ? <SkeletonText lines={4} /> : null}
      {data !== null && data.length === 0 ? <EmptyState title="还没有标签" description="在作品或文章里输入标签即可创建。" compact /> : null}

      {data !== null && data.length > 0 ? (
        <table className="table">
          <thead>
            <tr>
              <th>名称</th>
              <th>slug</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {data.map((tag) => (
              <tr key={tag.id} className={editing?.id === tag.id ? "row-active" : undefined}>
                <td>{tag.name}</td>
                <td className="muted">{tag.slug}</td>
                <td className="actions">
                  <button type="button" className="link" onClick={() => setEditing(tag)}>
                    编辑
                  </button>
                  <DeleteWithConfirm
                    name={tag.name}
                    onConfirm={async () => {
                      await sendJson("DELETE", `/api/v1/admin/tags/${tag.id}`);
                      if (editing?.id === tag.id) {
                        setEditing(null);
                      }
                      reload();
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}

      <TagForm
        key={editing?.id ?? "new"}
        editing={editing}
        onSubmit={submit}
        onCancel={() => setEditing(null)}
        saving={state.kind === "saving"}
      />
    </section>
  );
}

function TagForm({
  editing,
  onSubmit,
  onCancel,
  saving,
}: {
  editing: Tag | null;
  onSubmit: (values: { name: string; slug: string }) => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const [form, setForm] = useState({ name: editing?.name ?? "", slug: editing?.slug ?? "" });
  return (
    <form
      className="panel form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(form);
      }}
    >
      <h2 className="wide">{editing ? `编辑：${editing.name}` : "新增标签"}</h2>
      <Field label="名称" htmlFor="tag-name" required>
        <input
          id="tag-name"
          value={form.name}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          required
        />
      </Field>
      <Field label="slug" htmlFor="tag-slug" hint="小写字母、数字和连字符" required>
        <input
          id="tag-slug"
          value={form.slug}
          onChange={(event) => setForm((current) => ({ ...current, slug: event.target.value }))}
          required
        />
      </Field>
      <div className="row wide">
        <Button type="submit" loading={saving}>
          {editing ? "保存修改" : "创建标签"}
        </Button>
        {editing ? (
          <Button variant="secondary" onClick={onCancel}>
            取消
          </Button>
        ) : null}
        {editing ? <Badge tone="info">正在编辑</Badge> : null}
      </div>
    </form>
  );
}
