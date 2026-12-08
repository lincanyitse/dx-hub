/** 构建期读取公开接口。只在服务端（loader）里使用，API 不可达时让构建失败。 */

function baseUrl(): string {
  const base = process.env.API_INTERNAL_URL;
  if (!base) {
    throw new Error("构建公开站需要设置 API_INTERNAL_URL，例如 http://127.0.0.1:8000");
  }
  return base;
}

async function request(path: string): Promise<Response> {
  const base = baseUrl();
  try {
    return await fetch(`${base}${path}`);
  } catch (error) {
    throw new Error(`无法连接 API ${base}：${(error as Error).message}`, { cause: error });
  }
}

export async function apiGet<T>(path: string): Promise<T> {
  const response = await request(path);
  if (!response.ok) {
    throw new Error(`构建失败：${path} 返回 ${response.status}`);
  }
  return (await response.json()) as T;
}

/** 404 返回 null，用于占位路径和已下线的内容；其他错误照常抛出。 */
export async function apiGetOrNull<T>(path: string): Promise<T | null> {
  const response = await request(path);
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`构建失败：${path} 返回 ${response.status}`);
  }
  return (await response.json()) as T;
}
