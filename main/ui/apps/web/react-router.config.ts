import type { Config } from "@react-router/dev/config";

import { collectContentPaths } from "./app/lib/prerender-paths";

export default {
  ssr: false,
  // 静态托管没有运行时服务器，不能响应 /__manifest。
  // 主题切换的内联脚本如果以后加 CSP，需要 nonce 或 hash。
  routeDiscovery: { mode: "initial" },
  async prerender({ getStaticPaths }) {
    const base = process.env.API_INTERNAL_URL;
    if (!base) {
      throw new Error("构建公开站需要设置 API_INTERNAL_URL，例如 http://127.0.0.1:8000");
    }
    return [...getStaticPaths(), ...(await collectContentPaths(base))];
  },
} satisfies Config;
