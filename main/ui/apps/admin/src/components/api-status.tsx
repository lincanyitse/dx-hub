import { useEffect, useState } from "react";
import { createApiClient, isHealth, type Health } from "@dx-hub/api-client";
import { StatusBadge } from "@dx-hub/ui-kit";

export function ApiStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const client = createApiClient();
    let active = true;
    client
      .GET("/api/v1/health")
      .then((result) => {
        if (!active) {
          return;
        }
        const body = isHealth(result.data)
          ? result.data
          : isHealth(result.error)
            ? result.error
            : null;
        if (body) {
          setHealth(body);
          return;
        }
        setFailed(true);
      })
      .catch(() => {
        if (active) {
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (health) {
    return (
      <StatusBadge status={health.status} database={health.database} version={health.version} />
    );
  }

  return <StatusBadge status="unknown" database="unknown" label={failed ? "无法连接" : "检查中"} />;
}
