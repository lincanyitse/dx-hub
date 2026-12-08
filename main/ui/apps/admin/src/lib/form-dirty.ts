/** 表单脏检查：打开编辑弹窗时对初始值做快照，之后任意字段变化都算脏。 */
export function snapshotOf<T>(value: T): string {
  return JSON.stringify(value);
}

export function isDirty<T>(snapshot: string, current: T): boolean {
  return snapshot !== JSON.stringify(current);
}
