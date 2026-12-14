export const SITE = {
  name: "Jeffrey Lemoine",
  url: "https://jeffreylemoine.com",
  tagline: "Software builder and independent researcher.",
  bio: "I build AI-native software and study where agent-written programs nobody reads meet actions that can't be undone — and what the systems underneath must check to stay trustworthy anyway.",
  location: "San Diego, CA",
  now: [
    {
      label: "Research",
      text: "Papers and interactive demos on one question: what must a service check for itself before an AI agent can safely act through it?",
      href: "/research",
    },
    {
      label: "Building",
      text: "Conversational AI that engages and qualifies sales leads at Out Nurture, plus independent engineering projects.",
      href: "/projects",
    },
    {
      label: "Systems",
      text: "Running my research through an agent-assisted knowledge base, and publishing its reusable workflows (literature sweeps, falsification tests) as Agent Skills.",
      href: "/skills",
    },
  ],
  links: [
    { label: "X", href: "https://x.com/jeffreylemoine" },
    { label: "GitHub", href: "https://github.com/jeffmylife" },
    { label: "LinkedIn", href: "https://www.linkedin.com/in/jeffreylemoine/" },
    {
      label: "Google Scholar",
      href: "https://scholar.google.com/citations?user=_BQzeWkAAAAJ&hl=en",
    },
  ],
} as const;

export const TOPICS = [
  "agents",
  "authorization",
  "interfaces",
  "formal-methods",
  "combinatorics",
  "ai-engineering",
  "startups",
  "gtm",
  "systems",
  "knowledge-base",
  "skills",
  "programming",
  "research",
  "publishing",
] as const;

export type Topic = (typeof TOPICS)[number];
