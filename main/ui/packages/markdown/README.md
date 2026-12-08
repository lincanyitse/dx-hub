# @dx-hub/markdown

公开站构建和后台预览共用的 Markdown 渲染。

代码块还没有语法高亮。白名单语言（`ts`、`js`、`tsx`、`jsx`、`python`、`go`、`bash`、`json`、`yaml`、`sql`、`md`、`css`、`html`）会带上对应的 `language-*` class，其他语言降级成 `language-text`，不会报错。着色留到后续再接。

原始 HTML 会被去掉。链接只允许 `http`、`https` 和 `mailto`。
