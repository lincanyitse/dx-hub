export type LinkValue = { label: string; url: string };

/** 作品外链编辑：增删行，空行提交前由调用方过滤。 */
export function LinksEditor({
  value,
  onChange,
}: {
  value: LinkValue[];
  onChange: (value: LinkValue[]) => void;
}) {
  function update(index: number, patch: Partial<LinkValue>) {
    onChange(value.map((item, current) => (current === index ? { ...item, ...patch } : item)));
  }

  return (
    <fieldset className="inline-fieldset links-editor">
      <legend>相关链接</legend>
      {value.length === 0 ? <p className="muted">还没有链接</p> : null}
      {value.map((link, index) => (
        <div className="row" key={index}>
          <input
            aria-label={`链接 ${index + 1} 名称`}
            placeholder="名称，例如 在线预览"
            value={link.label}
            onChange={(event) => update(index, { label: event.target.value })}
          />
          <input
            aria-label={`链接 ${index + 1} 地址`}
            placeholder="https://"
            value={link.url}
            onChange={(event) => update(index, { url: event.target.value })}
          />
          <button type="button" className="link danger" onClick={() => onChange(value.filter((_, current) => current !== index))}>
            删除
          </button>
        </div>
      ))}
      <button type="button" className="button secondary" onClick={() => onChange([...value, { label: "", url: "" }])}>
        添加链接
      </button>
    </fieldset>
  );
}

/** 提交前去掉没填完整的行。 */
export function cleanLinks(value: LinkValue[]): LinkValue[] {
  return value.filter((item) => item.label.trim() && item.url.trim());
}
