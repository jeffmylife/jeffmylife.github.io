export const SITE = {
  name: "Jeffrey Lemoine",
  url: "https://jeffreylemoine.com",
  tagline: "Software builder and independent researcher.",
  bio: "I build AI products, and I study a problem they keep running into: agents now write software nobody reads, and that software can take actions nobody can undo. My research asks what the systems underneath must check for themselves to stay trustworthy anyway.",
  location: "San Diego, CA",
  now: [
    {
      label: "Research",
      text: "Papers and interactive demos on one question: what must a service check for itself before an AI agent can safely act through it?",
      href: "/research",
    },
    {
      label: "Building",
      text: "Out Nurture, an AI agent that follows up with sales leads and hands the ready ones to a person, plus independent engineering projects.",
      href: "/projects",
    },
    {
      label: "Systems",
      text: "An agent-assisted knowledge base that runs my research, and the reusable workflows it produces, such as literature sweeps and kill tests, published as Agent Skills.",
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
