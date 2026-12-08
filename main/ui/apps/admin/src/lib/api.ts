import { adminFetch, ApiError, readJson } from "@dx-hub/api-client";

export async function getJson<T>(path: string): Promise<T> {
  return readJson<T>(await adminFetch(path));
}

type Method = "POST" | "PUT" | "PATCH" | "DELETE";

export async function sendJson<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
  const response = await adminFetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return readJson<T>(response);
}

/** 上传文件。不要手动设置 Content-Type，浏览器会带上正确的 multipart 边界。 */
export async function sendForm<T = unknown>(path: string, form: FormData): Promise<T> {
  return readJson<T>(await adminFetch(path, { method: "POST", body: form }));
}

/** 把接口错误整理成给人看的一句话；校验错误会带上字段名。 */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details.length > 0) {
      return error.details.map((item) => `${item.field}：${item.message}`).join("；");
    }
    return error.message;
  }
  return "网络错误，请稍后重试";
}

/** ISO 时间 → <input type="datetime-local"> 的值（本地时区）。 */
export function toLocalInput(iso: string | null): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  return `${day}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** <input type="datetime-local"> 的值 → ISO；空值返回 null。 */
export function fromLocalInput(value: string): string | null {
  return value ? new Date(value).toISOString() : null;
}

/** 按逗号拆开并收成小写。后端 slug 只接受小写字母、数字和连字符，中文会在保存时被拒绝。 */
export function parseTagSlugs(input: string): string[] {
  return input
    .split(/[,，]/)
    .map((part) => part.trim().toLowerCase().replace(/\s+/g, "-"))
    .filter(Boolean);
}
