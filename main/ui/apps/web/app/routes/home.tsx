import { Link } from "react-router";

import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { HomeData } from "~/lib/types";
import { siteConfig } from "~/site.config";

import type { Route } from "./+types/home";

export async function loader() {
  return apiGet<HomeData>("/api/v1/public/home");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return buildMeta(siteConfig.name, loaderData.profile.headline || siteConfig.description, "/");
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const { profile, works, posts } = loaderData;
  return (
    <>
      <section className="hero">
        {profile.location ? <p className="kicker">{profile.location}</p> : null}
        <h1>{profile.name || siteConfig.name}</h1>
        {profile.headline ? <p className="lead">{profile.headline}</p> : null}
        {profile.bio ? <p>{profile.bio}</p> : null}
        <p className="hero-actions">
          <Link className="button" to="/contact">
            发起合作
          </Link>
          <Link className="button secondary" to="/works">
            看看作品
          </Link>
        </p>
      </section>

      {profile.skills.length > 0 ? (
        <section aria-labelledby="skills-title">
          <h2 id="skills-title">核心技能</h2>
          <ul className="chips">
            {profile.skills.map((skill) => (
              <li key={skill.id} className="chip">
                {skill.name}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {works.length > 0 ? (
        <section aria-labelledby="works-title">
          <h2 id="works-title">精选作品</h2>
          <ul className="cards">
            {works.map((work) => (
              <li key={work.slug} className="card">
                <h3>
                  <Link to={`/works/${work.slug}`}>{work.title}</Link>
                </h3>
                <p>{work.summary}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {posts.length > 0 ? (
        <section aria-labelledby="posts-title">
          <h2 id="posts-title">最新文章</h2>
          <ul className="post-list">
            {posts.map((post) => (
              <li key={post.slug}>
                <Link to={`/blog/${post.slug}`}>{post.title}</Link>
                {post.summary ? <div className="meta">{post.summary}</div> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
