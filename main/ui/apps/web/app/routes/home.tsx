import { buttonClassName, Card, CardGrid, ChipList } from "@dx-hub/ui-kit";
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
          <Link className={buttonClassName()} to="/contact">
            发起合作
          </Link>
          <Link className={buttonClassName({ variant: "secondary" })} to="/works">
            看看作品
          </Link>
        </p>
      </section>

      {siteConfig.services.length > 0 ? (
        <section aria-labelledby="services-title">
          <h2 id="services-title">能提供什么</h2>
          <CardGrid>
            {siteConfig.services.map((service) => (
              <li key={service.title}>
                <Card interactive>
                  <h3 className="card-title">{service.title}</h3>
                  <p>{service.description}</p>
                </Card>
              </li>
            ))}
          </CardGrid>
        </section>
      ) : null}

      {profile.skills.length > 0 ? (
        <section aria-labelledby="skills-title">
          <h2 id="skills-title">核心技能</h2>
          <ChipList items={profile.skills.map((skill) => ({ key: String(skill.id), label: skill.name }))} />
        </section>
      ) : null}

      {works.length > 0 ? (
        <section aria-labelledby="works-title">
          <h2 id="works-title">精选作品</h2>
          <CardGrid>
            {works.map((work) => (
              <li key={work.slug}>
                <Card interactive>
                  <h3 className="card-title">
                    <Link to={`/works/${work.slug}`}>{work.title}</Link>
                  </h3>
                  <p>{work.summary}</p>
                </Card>
              </li>
            ))}
          </CardGrid>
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
