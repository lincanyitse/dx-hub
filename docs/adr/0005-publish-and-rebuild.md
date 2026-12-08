# ADR 0005：发布后手动或定时重建公开站

- 状态：已接受
- 日期：2026-12-08

## 决策

公开站在构建时读取 API。公开列表已经排除草稿，以及 `publishedAt` 仍在未来的内容，所以它们不会进入构建结果。到了发布时间之后，还要等下一次 `scripts/site-build.sh` 或 `make site-build`。仓库里没有 cron，30 分钟只是举例：按这个频率，定时内容最多晚 30 分钟出现。

构建时 API 不可达，构建会失败，并且不会替换已经发布的版本。成功之后才删除旧版本，只保留最近 3 份。

版本目录是 `var/site/releases/<UTC 时间戳>`，`var/site/current` 指向正在对外的那一份。Linux 上先 `ln -sfn` 到 `current-next`，再 `mv -Tf` 换成 `current`，同一文件系统上的这一下是原子的。`compose.yml` 的 `site-builder` 在 Debian 镜像里用同样的 `ln` 和 `mv -Tf`，清理旧版本用 `ls | sort | head -n -3`。

缓存：带哈希的 `/assets/` 是一年 `immutable`，HTML 和 `.data` 是 `no-cache`，上传文件在网关上缓存一天。后台入口 HTML 是 `no-cache`，`/admin/assets/` 是一年。这样重建之后，刷新就能拿到新页面。

本机 `node scripts/preview-gateway.mjs` 读的是 `main/ui/apps/web/build/client`，不是 `var/site/current`。它的 HTML / assets 缓存与上面一致；`/uploads/` 是转发给 API，没有网关那条一天缓存。

## 现状

- Windows 的 Git Bash 默认把 `ln -s` 做成复制，`current` 会变成普通目录。下一次发布发现它不是软链接，会先 `rm -rf` 再换上新目录。`releases/` 里的副本还在，但这一步如果中断，对外的 `current` 已经没了。这条路径只适合本地，不作为部署手段。
- `published` 且 `publishedAt` 为空时，公开接口仍视为可见（`is_visible`）。后台在发布且没填时间时会补上当前时间，所以从后台发出去的内容有时间戳。直接写进库的空时间会被公开。
