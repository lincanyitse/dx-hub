/** 公开接口返回的数据形状。接口的响应模型补全后，改用 api-client 生成的类型。 */

export type Tag = { slug: string; name: string };
export type Category = { slug: string; name: string };
export type Skill = { id: number; name: string; groupName: string; featured: boolean };
export type Link = { label: string; url: string };

export type Profile = {
  name: string;
  headline: string;
  bio: string;
  location: string;
  email: string;
  skills: Skill[];
};

export type HomeData = {
  profile: Profile;
  works: { slug: string; title: string; summary: string }[];
  posts: { slug: string; title: string; summary: string }[];
};

export type Resume = {
  profile: Profile;
  skills: Skill[];
  experiences: { id: number; company: string; title: string; startDate: string; endDate: string; summary: string }[];
  educations: { id: number; school: string; degree: string; startDate: string; endDate: string; summary: string }[];
  pdf: { label: string; url: string } | null;
};

export type WorkSummary = { slug: string; title: string; summary: string; tags: Tag[] };
export type WorkDetail = {
  slug: string;
  title: string;
  summary: string;
  role: string;
  processMd: string;
  resultMd: string;
  links: Link[];
  metaDescription: string;
  tags: Tag[];
};

export type PostSummary = {
  slug: string;
  title: string;
  summary: string;
  publishedAt: string | null;
  category: Category | null;
  tags: Tag[];
};
export type PostDetail = PostSummary & { bodyMd: string; metaDescription: string };
