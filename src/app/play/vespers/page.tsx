import type { Metadata } from "next";
import AshenVespers from "@/experiences/vespers/Experience";

const title = "Ashen Vespers";
const description =
  "Face Ilyr, the Hollow Saint, with a broadsword or elemental magic in a 3D dark fantasy duel.";
const images = [
  { url: "/vespers/vespers.webp", alt: "Ilyr beneath a gilded halo in a storm above the ruined cathedral" },
];

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/play/vespers" },
  openGraph: { title, description, url: "/play/vespers", images },
  twitter: { card: "summary_large_image", title, description, images },
};

export default function VespersPage() {
  return <AshenVespers fullViewport />;
}
