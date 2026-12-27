import type { MetadataRoute } from "next";
import {
  getAllProjects,
  getAllResearch,
  getAllSkills,
  getAllWriting,
} from "@/content/loader";
import { SITE } from "@/content/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticRoutes = ["", "/research", "/writing", "/projects", "/skills", "/lab", "/play", "/play/emberwold", "/play/nocturne", "/play/vespers"].map(
    (path) => ({
      url: `${SITE.url}${path}`,
    }),
  );

  const research = getAllResearch({ includeDrafts: false }).map((r) => ({
    url: `${SITE.url}${r.href}`,
    lastModified: r.updated ?? r.date,
  }));

  const writing = getAllWriting({ includeDrafts: false }).map((w) => ({
    url: `${SITE.url}${w.href}`,
    lastModified: w.updated ?? w.date,
  }));

  const projects = getAllProjects({ includeDrafts: false }).map((p) => ({
    url: `${SITE.url}${p.href}`,
  }));

  const skills = getAllSkills({ includeDrafts: false }).map((s) => ({
    url: `${SITE.url}${s.href}`,
    lastModified: s.updated,
  }));

  return [...staticRoutes, ...research, ...writing, ...projects, ...skills];
}
