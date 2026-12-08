import { useState, type FormEvent } from "react";

import { Feedback, useFeedback } from "~/components/feedback";
import { sendForm, sendJson } from "~/lib/api";
import { useRemote } from "~/lib/use-remote";

function useList<T>(path: string) {
  const { data, failed, reload } = useRemote<T[]>(path);
  return { items: data ?? (failed ? [] : null), reload };
}

// ---------- 资料 ----------

type Profile = {
  name: string;
  headline: string;
  bio: string;
  location: string;
  email: string;
  avatarMediaId: number | null;
};

function ProfileSection() {
  const { data, failed } = useRemote<Profile>("/api/v1/admin/profile");
  if (failed) {
    return <p className="feedback error">个人资料加载失败，请刷新重试。</p>;
  }
  if (!data) {
    return <p className="muted">加载中…</p>;
  }
  return <ProfileForm initial={data} />;
}

function ProfileForm({ initial }: { initial: Profile }) {
  const [profile, setProfile] = useState(initial);
  const { state, run } = useFeedback();

  function set<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    await run(() => sendJson("PUT", "/api/v1/admin/profile", profile), "资料已保存");
  }

  return (
    <form className="panel form-grid" onSubmit={save}>
      <h2 className="wide">个人资料</h2>
      <label>
        姓名
        <input value={profile.name} onChange={(event) => set("name", event.target.value)} />
      </label>
      <label>
        一句话定位
        <input value={profile.headline} onChange={(event) => set("headline", event.target.value)} />
      </label>
      <label>
        所在地
        <input value={profile.location} onChange={(event) => set("location", event.target.value)} />
      </label>
      <label>
        公开邮箱
        <input type="email" value={profile.email} onChange={(event) => set("email", event.target.value)} />
      </label>
      <label className="wide">
        简介
        <textarea value={profile.bio} onChange={(event) => set("bio", event.target.value)} rows={3} />
      </label>
      <div className="row wide">
        <button type="submit" className="button" disabled={state.kind === "saving"}>
          保存资料
        </button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

// ---------- 技能 ----------

type Skill = { id: number; name: string; groupName: string; featured: boolean; sortOrder: number };

function SkillsSection() {
  const { items, reload } = useList<Skill>("/api/v1/admin/skills");
  const [form, setForm] = useState({ name: "", groupName: "", featured: false });
  const { state, run } = useFeedback();

  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await run(() => sendJson("POST", "/api/v1/admin/skills", { ...form, sortOrder: items?.length ?? 0 }), "已添加");
    if (ok) {
      setForm({ name: "", groupName: "", featured: false });
      reload();
    }
  }

  async function toggle(skill: Skill) {
    const ok = await run(
      () => sendJson("PUT", `/api/v1/admin/skills/${skill.id}`, { ...skill, featured: !skill.featured }),
      skill.featured ? "已取消核心" : "已设为核心",
    );
    if (ok) {
      reload();
    }
  }

  async function remove(skill: Skill) {
    const ok = await run(() => sendJson("DELETE", `/api/v1/admin/skills/${skill.id}`), "已删除");
    if (ok) {
      reload();
    }
  }

  return (
    <div className="panel">
      <h2>技能</h2>
      <p className="muted">勾选「核心」的技能会显示在首页。</p>
      {items === null ? <p className="muted">加载中…</p> : null}
      <ul className="chip-list">
        {(items ?? []).map((skill) => (
          <li key={skill.id} className="chip-item">
            <span>
              {skill.name}
              {skill.groupName ? <span className="muted"> · {skill.groupName}</span> : null}
            </span>
            <label className="check">
              <input type="checkbox" checked={skill.featured} onChange={() => void toggle(skill)} />
              核心
            </label>
            <button type="button" className="link danger" onClick={() => void remove(skill)}>
              删除
            </button>
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={add}>
        <input
          aria-label="技能名称"
          placeholder="技能，例如 TypeScript"
          value={form.name}
          onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
          required
        />
        <input
          aria-label="分组"
          placeholder="分组，例如 前端"
          value={form.groupName}
          onChange={(event) => setForm((current) => ({ ...current, groupName: event.target.value }))}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={form.featured}
            onChange={(event) => setForm((current) => ({ ...current, featured: event.target.checked }))}
          />
          核心
        </label>
        <button type="submit" className="button">
          添加
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}

// ---------- 经历与教育 ----------

type Experience = {
  id: number;
  company: string;
  title: string;
  startDate: string;
  endDate: string;
  summary: string;
  sortOrder: number;
};
type Education = {
  id: number;
  school: string;
  degree: string;
  startDate: string;
  endDate: string;
  summary: string;
  sortOrder: number;
};

function ExperienceSection() {
  const { items, reload } = useList<Experience>("/api/v1/admin/experiences");
  const empty = { company: "", title: "", startDate: "", endDate: "", summary: "" };
  const [form, setForm] = useState(empty);
  const { state, run } = useFeedback();

  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await run(
      () => sendJson("POST", "/api/v1/admin/experiences", { ...form, sortOrder: items?.length ?? 0 }),
      "已添加",
    );
    if (ok) {
      setForm(empty);
      reload();
    }
  }

  async function remove(item: Experience) {
    const ok = await run(() => sendJson("DELETE", `/api/v1/admin/experiences/${item.id}`), "已删除");
    if (ok) {
      reload();
    }
  }

  return (
    <div className="panel">
      <h2>工作经历</h2>
      <ul className="stack-list">
        {(items ?? []).map((item) => (
          <li key={item.id} className="row between">
            <span>
              <strong>{item.title}</strong> · {item.company}
              <span className="muted">
                {" "}
                {item.startDate} – {item.endDate || "至今"}
              </span>
            </span>
            <button type="button" className="link danger" onClick={() => void remove(item)}>
              删除
            </button>
          </li>
        ))}
      </ul>
      <form className="form-grid" onSubmit={add}>
        <label>
          职位
          <input value={form.title} onChange={(event) => setForm((c) => ({ ...c, title: event.target.value }))} required />
        </label>
        <label>
          公司
          <input value={form.company} onChange={(event) => setForm((c) => ({ ...c, company: event.target.value }))} required />
        </label>
        <label>
          开始（例如 2022-03）
          <input value={form.startDate} onChange={(event) => setForm((c) => ({ ...c, startDate: event.target.value }))} required />
        </label>
        <label>
          结束（留空为至今）
          <input value={form.endDate} onChange={(event) => setForm((c) => ({ ...c, endDate: event.target.value }))} />
        </label>
        <label className="wide">
          说明
          <input value={form.summary} onChange={(event) => setForm((c) => ({ ...c, summary: event.target.value }))} />
        </label>
        <div className="row wide">
          <button type="submit" className="button">
            添加经历
          </button>
          <Feedback state={state} />
        </div>
      </form>
    </div>
  );
}

function EducationSection() {
  const { items, reload } = useList<Education>("/api/v1/admin/educations");
  const empty = { school: "", degree: "", startDate: "", endDate: "", summary: "" };
  const [form, setForm] = useState(empty);
  const { state, run } = useFeedback();

  async function add(event: FormEvent) {
    event.preventDefault();
    const ok = await run(
      () => sendJson("POST", "/api/v1/admin/educations", { ...form, sortOrder: items?.length ?? 0 }),
      "已添加",
    );
    if (ok) {
      setForm(empty);
      reload();
    }
  }

  async function remove(item: Education) {
    const ok = await run(() => sendJson("DELETE", `/api/v1/admin/educations/${item.id}`), "已删除");
    if (ok) {
      reload();
    }
  }

  return (
    <div className="panel">
      <h2>教育背景</h2>
      <ul className="stack-list">
        {(items ?? []).map((item) => (
          <li key={item.id} className="row between">
            <span>
              <strong>{item.school}</strong> · {item.degree}
              <span className="muted">
                {" "}
                {item.startDate} – {item.endDate || "至今"}
              </span>
            </span>
            <button type="button" className="link danger" onClick={() => void remove(item)}>
              删除
            </button>
          </li>
        ))}
      </ul>
      <form className="form-grid" onSubmit={add}>
        <label>
          学校
          <input value={form.school} onChange={(event) => setForm((c) => ({ ...c, school: event.target.value }))} required />
        </label>
        <label>
          学历与专业
          <input value={form.degree} onChange={(event) => setForm((c) => ({ ...c, degree: event.target.value }))} required />
        </label>
        <label>
          开始（例如 2014-09）
          <input value={form.startDate} onChange={(event) => setForm((c) => ({ ...c, startDate: event.target.value }))} required />
        </label>
        <label>
          结束
          <input value={form.endDate} onChange={(event) => setForm((c) => ({ ...c, endDate: event.target.value }))} />
        </label>
        <div className="row wide">
          <button type="submit" className="button">
            添加教育
          </button>
          <Feedback state={state} />
        </div>
      </form>
    </div>
  );
}

// ---------- PDF ----------

type ResumeFile = { id: number; label: string; isCurrent: boolean; file: { url: string } | null };

function PdfSection() {
  const { items, reload } = useList<ResumeFile>("/api/v1/admin/resume-files");
  const [label, setLabel] = useState("");
  const { state, run } = useFeedback();

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get("file");
    if (!(file instanceof File) || file.size === 0) {
      return;
    }
    const data = new FormData();
    data.append("file", file);
    const ok = await run(
      () => sendForm(`/api/v1/admin/resume-files?label=${encodeURIComponent(label || file.name)}`, data),
      "已上传",
    );
    if (ok) {
      form.reset();
      setLabel("");
      reload();
    }
  }

  async function makeCurrent(item: ResumeFile) {
    const ok = await run(() => sendJson("POST", `/api/v1/admin/resume-files/${item.id}/current`), "已设为当前版本");
    if (ok) {
      reload();
    }
  }

  return (
    <div className="panel">
      <h2>简历 PDF</h2>
      <p className="muted">只接受 PDF，不超过 10 MB。设为「当前」的版本会出现在公开简历页的下载按钮上。</p>
      <ul className="stack-list">
        {(items ?? []).map((item) => (
          <li key={item.id} className="row between">
            <span>
              {item.file ? <a href={item.file.url}>{item.label}</a> : item.label}
              {item.isCurrent ? <span className="badge badge-published">当前</span> : null}
            </span>
            {item.isCurrent ? null : (
              <button type="button" className="link" onClick={() => void makeCurrent(item)}>
                设为当前
              </button>
            )}
          </li>
        ))}
      </ul>
      <form className="row" onSubmit={upload}>
        <input
          aria-label="版本名称"
          placeholder="版本名称，例如 2026 中文版"
          value={label}
          onChange={(event) => setLabel(event.target.value)}
        />
        <input aria-label="PDF 文件" type="file" name="file" accept="application/pdf" required />
        <button type="submit" className="button">
          上传
        </button>
      </form>
      <Feedback state={state} />
    </div>
  );
}

export function ResumePage() {
  return (
    <section>
      <h1>简历</h1>
      <p className="muted">修改后，公开站需要重新构建才会更新。</p>
      <ProfileSection />
      <SkillsSection />
      <ExperienceSection />
      <EducationSection />
      <PdfSection />
    </section>
  );
}
