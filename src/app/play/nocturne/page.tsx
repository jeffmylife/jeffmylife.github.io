import type { Metadata } from "next";
import Nocturne from "@/experiences/nocturne/Experience";

const title = "Nocturne · Ashen Vespers";
const description =
  "Carry light through a moonlit cathedral. Flowers open in your footsteps, and a whale made of stars waits for the morning. Wander freely in 3D or take a guided walk.";
const images = [
  {
    url: "/nocturne/cover.webp",
    alt: "A lantern-lit road strewn with flowers leads to a cathedral beneath a full moon, as a whale made of stars swims past its towers",
  },
];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/play/nocturne" },
  openGraph: { title, description, url: "/play/nocturne", images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function NocturnePage() {
  return <Nocturne fullViewport />;
}
