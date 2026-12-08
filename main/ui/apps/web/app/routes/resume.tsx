import { loadJson } from "~/lib/content-api";
import { buildMeta } from "~/lib/seo";

import styles from "~/styles/home.module.css";

type Resume = {
  profile: { name: string; headline: string; bio: string };
  skills: { id: number; name: string; groupName: string }[];
  experiences: { id: number; company: string; title: string; startDate: string; endDate: string }[];
  educations: { id: number; school: string; degree: string }[];
  pdf: { label: string; url: string } | null;
};

export function meta() {
  return buildMeta("简历", "工作经历、教育背景与技能栈。", "/resume");
}

export async function clientLoader() {
  return { resume: await loadJson<Resume>("/api/v1/public/resume") };
}

export default function ResumePage({ loaderData }: { loaderData: { resume: Resume | null } }) {
  const resume = loaderData.resume;
  if (!resume) {
    return <main className={styles.page}><h1>简历</h1><p>构建时会从 API 读取。</p></main>;
  }
  return (
    <main className={styles.page}>
      <h1>{resume.profile.name || "简历"}</h1>
      <p>{resume.profile.headline}</p>
      <p>{resume.profile.bio}</p>
      <h2>技能</h2>
      <ul>{resume.skills.map((skill) => <li key={skill.id}>{skill.name}</li>)}</ul>
      <h2>经历</h2>
      <ul>{resume.experiences.map((item) => <li key={item.id}>{item.title} · {item.company}</li>)}</ul>
      <h2>教育</h2>
      <ul>{resume.educations.map((item) => <li key={item.id}>{item.school} · {item.degree}</li>)}</ul>
      {resume.pdf ? <a href={resume.pdf.url}>下载 PDF</a> : null}
    </main>
  );
}
