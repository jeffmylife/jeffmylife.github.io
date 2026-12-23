import type { Metadata } from "next";
import Nocturne from "@/experiences/nocturne/Experience";

const title = "Nocturne · Ashen Vespers";
const description =
  "Explore a moonlit cathedral, a flooded orchard and the ruins of Ashen Vespers. Wander freely in 3D or take a guided walk.";
const images = [
  {
    url: "/nocturne/cover.webp",
    alt: "A firelit causeway beneath a black sun leading to a ruined cathedral",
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
