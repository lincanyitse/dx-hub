// 本地预览生产构建。行为对齐 infra/nginx 的网关：
//   /api/ 与 /uploads/ 转发到 API，/admin/ 是后台单页应用，其余是公开站的预渲染页面，
//   找不到的路径返回真实的 404 状态码和 /404/ 页面。
// 用法：node scripts/preview-gateway.mjs   （先构建 web 和 admin，API 先启动）
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const webDir = path.join(root, "main/ui/apps/web/build/client");
const adminDir = path.join(root, "main/ui/apps/admin/dist");
const port = Number(process.env.PORT ?? 4173);
const api = new URL(process.env.API_URL ?? "http://127.0.0.1:8000");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
  ".data": "text/x-script; charset=utf-8",
};

function isFile(file) {
  return existsSync(file) && statSync(file).isFile();
}

// 缓存策略对齐 infra：带哈希的 assets 长期缓存，HTML 和 .data 每次都向服务器确认，
// 重建之后刷新就能看到新页面。
function cacheControl(file) {
  return file.includes(`${path.sep}assets${path.sep}`)
    ? "public, max-age=31536000, immutable"
    : "no-cache";
}

function send(res, status, file) {
  res.writeHead(status, {
    "Content-Type": TYPES[path.extname(file)] ?? "application/octet-stream",
    "Cache-Control": cacheControl(file),
  });
  createReadStream(file).pipe(res);
}

function inside(base, target) {
  return target === base || target.startsWith(base + path.sep);
}

function proxy(req, res) {
  // agent: false 不复用连接。uvicorn 默认 5 秒关闭空闲连接，复用已关闭的连接会得到 502。
  const upstream = http.request(
    { host: api.hostname, port: api.port, path: req.url, method: req.method, headers: req.headers, agent: false },
    (response) => {
      res.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(res);
    },
  );
  upstream.on("error", () => {
    res.writeHead(502, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("API 不可用");
  });
  req.pipe(upstream);
}

function serveSite(base, pathname, res, spaFallback) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    // 畸形的百分号编码（例如 /%E0%A4%A）不能让进程崩掉。
    res.writeHead(400).end();
    return true;
  }
  const target = path.normalize(path.join(base, decoded));
  if (!inside(base, target)) {
    res.writeHead(403).end();
    return true;
  }
  for (const candidate of [target, path.join(target, "index.html"), `${target}.html`]) {
    if (isFile(candidate)) {
      send(res, 200, candidate);
      return true;
    }
  }
  if (spaFallback && !path.extname(decoded)) {
    send(res, 200, path.join(base, "index.html"));
    return true;
  }
  return false;
}

http
  .createServer((req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://localhost");
    if (pathname.startsWith("/api/") || pathname.startsWith("/uploads/")) {
      proxy(req, res);
      return;
    }
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      const inner = pathname.replace(/^\/admin\/?/, "/");
      if (!serveSite(adminDir, inner, res, true)) {
        res.writeHead(404).end();
      }
      return;
    }
    if (serveSite(webDir, pathname, res, false)) {
      return;
    }
    const notFound = path.join(webDir, "404/index.html");
    res.writeHead(404, { "Content-Type": TYPES[".html"], "Cache-Control": "no-cache" });
    createReadStream(notFound).pipe(res);
  })
  .listen(port, "127.0.0.1", () => {
    console.log(`预览网关 http://127.0.0.1:${port}  公开站 / 后台 /admin/ / API ${api.origin}`);
  });
