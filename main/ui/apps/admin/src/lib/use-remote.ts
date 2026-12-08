import { useCallback, useEffect, useState } from "react";

import { getJson } from "~/lib/api";

/**
 * 读取后台接口。状态只在 Promise 回调里更新，effect 本身不同步写状态；
 * 需要刷新时调用 reload()，它只是递增一个版本号，重新触发 effect。
 */
export function useRemote<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let active = true;
    getJson<T>(path)
      .then((value) => {
        if (active) {
          setData(value);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) {
          setFailed(true);
        }
      });
    return () => {
      active = false;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  return { data, failed, reload };
}
