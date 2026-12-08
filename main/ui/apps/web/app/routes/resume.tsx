import { apiGet } from "~/lib/api.server";
import { buildMeta } from "~/lib/seo";
import type { Resume } from "~/lib/types";

import type { Route } from "./+types/resume";

export async function loader() {
  return apiGet<Resume>("/api/v1/public/resume");
}

export function meta({ loaderData }: Route.MetaArgs) {
  return buildMeta("简历", loaderData.profile.headline || "工作经历、教育背景与技能栈。", "/resume");
}

function period(start: string, end: string) {
  return `${start} – ${end || "至今"}`;
}

export default function ResumePage({ loaderData }: Route.ComponentProps) {
  const { profile, skills, experiences, educations, pdf } = loaderData;
  const groups = new Map<string, string[]>();
  for (const skill of skills) {
    const key = skill.groupName || "其他";
    groups.set(key, [...(groups.get(key) ?? []), skill.name]);
  }
  return (
    <>
      <h1>{profile.name || "简历"}</h1>
      {profile.headline ? <p className="lead">{profile.headline}</p> : null}
      {profile.bio ? <p>{profile.bio}</p> : null}
      {pdf ? (
        <p>
          <a className="button" href={pdf.url} download>
            下载 PDF 简历
          </a>
        </p>
      ) : null}

      {groups.size > 0 ? (
        <section aria-labelledby="skills-title">
          <h2 id="skills-title">技能栈</h2>
          {[...groups].map(([group, names]) => (
            <div key={group}>
              <p className="meta">{group}</p>
              <ul className="chips">
                {names.map((name) => (
                  <li key={name} className="chip">
                    {name}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ) : null}

      {experiences.length > 0 ? (
        <section aria-labelledby="experience-title">
          <h2 id="experience-title">工作经历</h2>
          <ul className="plain-list timeline">
            {experiences.map((item) => (
              <li key={item.id}>
                <strong>{item.title}</strong> · {item.company}
                <div className="meta">{period(item.startDate, item.endDate)}</div>
                {item.summary ? <p>{item.summary}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {educations.length > 0 ? (
        <section aria-labelledby="education-title">
          <h2 id="education-title">教育背景</h2>
          <ul className="plain-list timeline">
            {educations.map((item) => (
              <li key={item.id}>
                <strong>{item.school}</strong> · {item.degree}
                <div className="meta">{period(item.startDate, item.endDate)}</div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
