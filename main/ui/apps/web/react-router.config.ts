import type { Config } from "@react-router/dev/config";

export default {
  ssr: false,
  // 静态托管没有运行时服务器，不能响应 /__manifest。
  routeDiscovery: { mode: "initial" },
  async prerender({ getStaticPaths }) {
    const contentPaths: string[] = [];
    return [...getStaticPaths(), ...contentPaths];
  },
} satisfies Config;
