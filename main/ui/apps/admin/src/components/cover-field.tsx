import { useState } from "react";

import { sendForm } from "~/lib/api";

type Media = { id: number; url: string; contentType: string };

export type CoverValue = { id: number; url: string } | null;

/**
 * 封面选择：上传到 /admin/uploads 或直接填已有媒体 id。
 * 表单只保存 id，url 用于预览。
 */
export function CoverField({
  value,
  onChange,
  label = "封面图",
}: {
  value: CoverValue;
  onChange: (value: CoverValue) => void;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload(file: File) {
    setBusy(true);
    setError("");
    try {
      const data = new FormData();
      data.append("file", file);
      const media = await sendForm<Media>("/api/v1/admin/uploads", data);
      onChange({ id: media.id, url: media.url });
    } catch {
      setError("上传失败，请确认文件类型和大小");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="cover-field">
      <span className="cover-label">{label}</span>
      {value ? (
        <div className="cover-preview">
          <img src={value.url} alt="封面预览" />
          <button type="button" className="link danger" onClick={() => onChange(null)}>
            移除封面
          </button>
        </div>
      ) : (
        <p className="muted">还没有封面图</p>
      )}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        disabled={busy}
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void upload(file);
          }
          event.target.value = "";
        }}
      />
      {busy ? <span className="muted">上传中…</span> : null}
      {error ? (
        <span className="feedback error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
