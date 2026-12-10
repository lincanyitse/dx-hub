import { Pagination } from "@dx-hub/ui-kit";

import { PostList } from "~/components/post-list";
import type { PostSummary } from "~/lib/types";

export const PAGE_SIZE = 10;

export type PostPageData = { items: PostSummary[]; total: number; pageCount: number };

/** 列表接口返回 `{items,total,page,pageSize}`，这里算出总页数。 */
export function toPageData(data: { items: PostSummary[]; total: number }): PostPageData {
  return { items: data.items, total: data.total, pageCount: Math.max(1, Math.ceil(data.total / PAGE_SIZE)) };
}

export function BlogList({ data, page }: { data: PostPageData; page: number }) {
  return (
    <>
      <PostList posts={data.items} />
      <Pagination
        page={page}
        pageCount={data.pageCount}
        hrefFor={(target) => (target === 1 ? "/blog" : `/blog/page/${target}`)}
        label="文章分页"
      />
    </>
  );
}
