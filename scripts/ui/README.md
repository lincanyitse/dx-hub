# scripts/ui — Chrome CDP 界面评审

用无头 Chrome + DevTools Protocol 给 dx-hub 的两个前端做截图与端到端驱动验证，零依赖（Node ≥ 22）。

## 启动浏览器

开发服务（5173/5174/8000）需要先跑着。然后：

```bash
"C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new --remote-debugging-port=9222 \
  --user-data-dir=<仓库>/var/chrome-cdp --no-first-run --no-default-browser-check
```

独立 profile 放在 gitignore 的 `var/` 下，不影响日常浏览器。验证完用任务管理器结束这组 chrome.exe，或：

```powershell
Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" |
  Where-Object { $_.CommandLine -like '*chrome-cdp*' } |
  ForEach-Object { Invoke-CimMethod -InputObject $_ -MethodName Terminate }
```

## 后台登录账号

后台是 httpOnly 刷新 Cookie + 内存访问令牌。验证脚本用环境变量指定测试管理员（在开发库用 `create-admin` 建）：

| 环境变量 | 说明 |
| --- | --- |
| `DX_TEST_ADMIN` | 测试管理员邮箱，如 `ui.review.2026@gmail.com` |
| `DX_TEST_PASSWORD` | 对应密码 |

不设置时，驱动脚本可以先用 `eval` 命令走一遍登录表单（参考 cdp.mjs 的 eval 用法，React 受控输入要用原生 setter 触发 input 事件）。

## 常用命令

```bash
node scripts/ui/cdp.mjs shot <url> <out.png> [宽] [高] [full] [dark|light]  # 截图，可整页/指定主题
node scripts/ui/cdp.mjs eval <url> "<async IIFE>"                            # 在页面里执行 JS 并回传结果
node scripts/ui/cdp.mjs dump <url> [outfile]                               # 输出正文文本快照
node scripts/ui/cdp.mjs console <url>                                      # 打印控制台消息
node scripts/ui/cdp.mjs clearcookies                                       # 清掉登录态（截登录页前用）
```

截图输出到 `var/shots/`（已 gitignore）。
