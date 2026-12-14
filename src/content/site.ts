export const SITE = {
  name: "Jeffrey Lemoine",
  url: "https://jeffreylemoine.com",
  tagline: "Software builder and independent researcher.",
  bio: "I build AI-native software and research the interface boundaries that make agentic systems trustworthy — where programs nobody reads meet actions that cannot be undone.",
  location: "San Diego, CA",
  now: [
    {
      label: "Research",
      text: "Writing papers and interactive explainers on interface guarantees, observation sufficiency, and multiplayer agent authorization (The Action Waist).",
      href: "/research",
    },
    {
      label: "Building",
      text: "Designing AI-native GTM software and workflow systems through Out Nurture and independent engineering projects.",
      href: "/projects",
    },
    {
      label: "Systems",
      text: "Refining an agent-driven research knowledge base and publishing reusable Agent Skills for literature sweeps and falsifiable testing.",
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
