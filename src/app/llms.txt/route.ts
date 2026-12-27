import {
  getAllProjects,
  getAllResearch,
  getAllSkills,
  getAllWriting,
} from "@/content/loader";
import { SITE } from "@/content/site";

export const dynamic = "force-static";

export async function GET() {
  const research = getAllResearch({ includeDrafts: false });
  const writing = getAllWriting({ includeDrafts: false });
  const projects = getAllProjects({ includeDrafts: false });
  const skills = getAllSkills({ includeDrafts: false });

  const lines: string[] = [
    `# ${SITE.name}`,
    "",
    `> ${SITE.bio}`,
    "",
    `Canonical URL: ${SITE.url}`,
    `RSS Feed: ${SITE.url}/feed.xml`,
    "",
    "## Research",
    ...research.map(
      (r) => `- [${r.title}](${SITE.url}${r.href}) (${r.status}, ${r.date}): ${r.summary}`,
    ),
    "",
    "## Writing",
    ...writing.map(
      (w) => `- [${w.title}](${SITE.url}${w.href}) (${w.kind}, ${w.date}): ${w.summary}`,
    ),
    "",
    "## Projects & Companies",
    ...projects.map(
      (p) => `- [${p.title}](${SITE.url}${p.href}) (${p.kind}, ${p.period}): ${p.summary}`,
    ),
    "",
    "## Public Agent Skills (Raw SKILL.md)",
    ...skills.map(
      (s) =>
        `- [${s.title}](${SITE.url}${s.href}) · Raw: ${SITE.url}/skills/${s.slug}/SKILL.md — ${s.description}`,
    ),
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
