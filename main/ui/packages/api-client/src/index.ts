import createClient from "openapi-fetch";

import type { components, paths } from "./schema";

export type { paths };
export type Health = components["schemas"]["HealthResponse"];

export function createApiClient(baseUrl = "") {
  return createClient<paths>({ baseUrl });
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
