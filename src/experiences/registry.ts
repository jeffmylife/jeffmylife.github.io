import { lazy, type ComponentType } from "react";
import { ActionWaistSimulator } from "./action-waist-simulator/Experience";
import { WaistField } from "./waist-field-wasm/Experience";

export interface ExperienceEntry {
  id: string;
  title: string;
  description: string;
  Component: ComponentType;
}

export const EXPERIENCE_REGISTRY: Record<string, ExperienceEntry> = {
  emberwold: {
    id: "emberwold",
    title: "Emberwold",
    description: "An endless, half-asleep land to explore with a sword and a torch that listens.",
    Component: lazy(() => import("./emberwold/Experience")),
  },
  nocturne: {
    id: "nocturne",
    title: "Nocturne",
    description: "A quiet 3D walk that wakes the ruins and ends in the morning.",
    Component: lazy(() => import("./nocturne/Experience")),
  },
  vespers: {
    id: "vespers",
    title: "Ashen Vespers",
    description: "A 3D duel with the Hollow Saint. Choose a broadsword or elemental magic.",
    Component: lazy(() => import("./vespers/Experience")),
  },
  "jello-fps": {
    id: "jello-fps",
    title: "Soft Breach",
    description:
      "A rooftop trick-shot arcade with guided pinballs and volumetric jellies simulated in WebAssembly.",
    Component: lazy(() => import("./jello-fps/Experience")),
  },
  "waist-field-wasm": {
    id: "waist-field-wasm",
    title: "The Action Waist — 3D Field",
    description:
      "A WebAssembly and WebGL2 sculpture of requests crossing an observation boundary.",
    Component: WaistField,
  },
  "action-waist-simulator": {
    id: "action-waist-simulator",
    title: "What the refund waist must observe",
    description:
      "Interactive observation-sufficiency model grounded in the retail returns study from Free Above, Sufficient Below.",
    Component: ActionWaistSimulator,
  },
};

export function getExperience(id: string): ExperienceEntry | null {
  return EXPERIENCE_REGISTRY[id] ?? null;
}
