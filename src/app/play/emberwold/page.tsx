import type { Metadata } from "next";
import Emberwold from "@/experiences/emberwold/Experience";

const title = "Emberwold";
const description =
  "Wander an endless, half-asleep land with a sword and a torch that listens. Wake old machines, cross drowned valleys and ride your own flame through the dark.";
const images = [
  {
    url: "/emberwold/cover.webp",
    alt: "A torch and a sword held up before a forest at dusk, with a bronze machine glowing between the trees",
  },
];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/play/emberwold" },
  openGraph: { title, description, url: "/play/emberwold", images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function EmberwoldPage() {
  return <Emberwold fullViewport />;
}
