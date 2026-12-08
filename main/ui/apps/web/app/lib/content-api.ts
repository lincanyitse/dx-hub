const base = import.meta.env.VITE_API_INTERNAL_URL || "";

export async function loadJson<T>(path: string): Promise<T | null> {
  if (!base) {
    return null;
  }
  const response = await fetch(`${base}${path}`);
  if (!response.ok) {
    throw new Error(`构建失败：${path} 返回 ${response.status}`);
  }
  return (await response.json()) as T;
}
