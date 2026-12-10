/** Mock-only pagination envelope, shared by the admin and public mocks. */
export function page<T>(items: T[], p = 1, size = 20) {
  const start = (p - 1) * size
  return { items: items.slice(start, start + size), total: items.length, page: p, size }
}
