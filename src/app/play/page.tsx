import type { Metadata } from "next";
import SoftBreach from "@/experiences/jello-fps/Experience";

export const metadata: Metadata = {
  title: "Soft Breach — Play",
  description:
    "Curve a pinball through portals, split it in midair and pop the jellies in as few shots as possible. A rainy rooftop arcade powered by WebAssembly and WebGL2.",
};

export default function PlayPage() {
  return <SoftBreach fullViewport />;
}
