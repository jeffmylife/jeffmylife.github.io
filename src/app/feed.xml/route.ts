import { getAllResearch, getAllWriting } from "@/content/loader";
import { SITE } from "@/content/site";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const dynamic = "force-static";

export async function GET() {
  const research = getAllResearch({ includeDrafts: false }).map((item) => ({
    title: item.title,
    url: `${SITE.url}${item.href}`,
    date: item.date,
    summary: item.summary,
    category: "Research",
  }));

  const writing = getAllWriting({ includeDrafts: false }).map((item) => ({
    title: item.title,
    url: `${SITE.url}${item.href}`,
    date: item.date,
    summary: item.summary,
    category: item.kind === "essay" ? "Essay" : "Note",
  }));

  const entries = [...research, ...writing].sort((a, b) =>
    a.date < b.date ? 1 : -1,
  );

  const itemsXml = entries
    .map(
      (entry) => `    <item>
      <title>${escapeXml(entry.title)}</title>
      <link>${escapeXml(entry.url)}</link>
      <guid isPermaLink="true">${escapeXml(entry.url)}</guid>
      <pubDate>${new Date(`${entry.date}T12:00:00Z`).toUTCString()}</pubDate>
      <category>${escapeXml(entry.category)}</category>
      <description>${escapeXml(entry.summary)}</description>
    </item>`,
    )
    .join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(SITE.name)}</title>
    <link>${SITE.url}</link>
    <description>${escapeXml(SITE.bio)}</description>
    <language>en-us</language>
    <atom:link href="${SITE.url}/feed.xml" rel="self" type="application/rss+xml" />
${itemsXml}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
