import createClient from "openapi-fetch";

import type { components, paths } from "./schema";

export type { components, paths };
export type Health = components["schemas"]["HealthResponse"];

/** 契约里内容资源的语义别名，页面用这些名字，不直接依赖生成器结构。 */
export type AdminCategory = components["schemas"]["AdminCategory"];
export type AdminEducation = components["schemas"]["AdminEducation"];
export type AdminExperience = components["schemas"]["AdminExperience"];
export type AdminInquiry = components["schemas"]["AdminInquiry"];
export type AdminPost = components["schemas"]["AdminPost"];
export type AdminProfile = components["schemas"]["ProfileBody"];
export type AdminResumeFile = components["schemas"]["AdminResumeFile"];
export type AdminSkill = components["schemas"]["AdminSkill"];
export type AdminWork = components["schemas"]["AdminWork"];
export type FieldError = components["schemas"]["FieldError"];

export function createApiClient(baseUrl = "") {
  return createClient<paths>({ baseUrl });
}

export class ApiError extends Error {
  status: number;
  code: string;
  details: FieldError[];

  constructor(status: number, code: string, message: string, details: FieldError[] = []) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let accessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function refreshOnce(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/v1/admin/auth/refresh", { method: "POST", credentials: "include" })
      .then(async (response) => {
        if (!response.ok) {
          accessToken = null;
          return false;
        }
        const body = (await response.json()) as { accessToken?: string };
        accessToken = body.accessToken ?? null;
        return Boolean(accessToken);
      })
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export async function adminFetch(path: string, init: RequestInit = {}, allowRefresh = true): Promise<Response> {
  const headers = new Headers(init.headers);
  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  const response = await fetch(path, { ...init, headers, credentials: "include" });
  if (response.status === 401 && allowRefresh && !path.includes("/auth/login") && !path.includes("/auth/refresh")) {
    const refreshed = await refreshOnce();
    if (refreshed) {
      return adminFetch(path, init, false);
    }
  }
  return response;
}

export async function readJson<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as {
    code?: string;
    message?: string;
    details?: FieldError[] | null;
  };
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body.code ?? "http_error",
      body.message ?? "请求失败",
      Array.isArray(body.details) ? body.details : [],
    );
  }
  return body as T;
}

export function isHealth(value: unknown): value is Health {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  const statusOk = record.status === "ok" || record.status === "degraded";
  const databaseOk = record.database === "up" || record.database === "down";
  return statusOk && databaseOk && typeof record.version === "string";
}
