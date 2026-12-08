import { useEffect, useState, type FormEvent } from "react";
import { adminFetch, readJson } from "@dx-hub/api-client";

async function load<T>(path: string): Promise<T> {
  return readJson<T>(await adminFetch(path));
}

export function ResumeAdmin() {
  const [name, setName] = useState("");

  useEffect(() => {
    load<{ name: string }>("/api/v1/admin/profile").then((profile) => setName(profile.name)).catch(() => undefined);
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    await adminFetch("/api/v1/admin/profile", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, headline: "", bio: "", location: "", email: "" }),
    });
  }

  return (
    <section>
      <h1>简历</h1>
      <form onSubmit={save}>
        <label>姓名<input value={name} onChange={(event) => setName(event.target.value)} /></label>
        <button type="submit">保存资料</button>
      </form>
    </section>
  );
}

export function WorksAdmin() {
  const [items, setItems] = useState<{ id: number; title: string; status: string }[]>([]);

  useEffect(() => {
    load<typeof items>("/api/v1/admin/works").then(setItems).catch(() => undefined);
  }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    await adminFetch("/api/v1/admin/works", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug: form.get("slug"),
        title: form.get("title"),
        metaDescription: form.get("meta"),
        status: "published",
      }),
    });
    setItems(await load("/api/v1/admin/works"));
  }

  return (
    <section>
      <h1>作品</h1>
      <ul>{items.map((item) => <li key={item.id}>{item.title}（{item.status}）</li>)}</ul>
      <form onSubmit={create}>
        <input name="slug" placeholder="slug" required />
        <input name="title" placeholder="标题" required />
        <input name="meta" placeholder="Meta 描述" required />
        <button type="submit">发布作品</button>
      </form>
    </section>
  );
}

export function PostsAdmin() {
  const [items, setItems] = useState<{ id: number; title: string }[]>([]);

  useEffect(() => {
    load<typeof items>("/api/v1/admin/posts").then(setItems).catch(() => undefined);
  }, []);

  return (
    <section>
      <h1>博客</h1>
      <ul>{items.map((item) => <li key={item.id}>{item.title}</li>)}</ul>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          await adminFetch("/api/v1/admin/posts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slug: form.get("slug"),
              title: form.get("title"),
              metaDescription: form.get("meta"),
              bodyMd: String(form.get("body") ?? ""),
              status: "draft",
            }),
          });
          setItems(await load("/api/v1/admin/posts"));
        }}
      >
        <input name="slug" placeholder="slug" required />
        <input name="title" placeholder="标题" required />
        <input name="meta" placeholder="Meta 描述" required />
        <textarea name="body" placeholder="Markdown" />
        <button type="submit">保存草稿</button>
      </form>
    </section>
  );
}

export function InquiriesAdmin() {
  const [items, setItems] = useState<{ id: number; name: string; status: string; message: string }[]>([]);

  useEffect(() => {
    load<{ items: typeof items }>("/api/v1/admin/inquiries").then((data) => setItems(data.items)).catch(() => undefined);
  }, []);

  return (
    <section>
      <h1>询盘</h1>
      <ul>
        {items.map((item) => (
          <li key={item.id}>
            {item.name}：{item.message}
            <button
              type="button"
              onClick={async () => {
                await adminFetch(`/api/v1/admin/inquiries/${item.id}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ status: "following", note: "" }),
                });
                const data = await load<{ items: typeof items }>("/api/v1/admin/inquiries");
                setItems(data.items);
              }}
            >
              标为跟进
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
