import type { Metadata } from "next";
import SoftBreach from "@/experiences/jello-fps/Experience";

export const metadata: Metadata = {
  title: "Soft Breach — Play",
  description:
    "Hold a rain-soaked rooftop against five waves of rogue payloads. A first-person WebAssembly and WebGL2 game with volumetric soft-body physics.",
};

export default function PlayPage() {
  return <SoftBreach fullViewport />;
}
