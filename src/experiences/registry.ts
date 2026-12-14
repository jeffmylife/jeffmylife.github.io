import type { ComponentType } from "react";
import { ActionWaistSimulator } from "./action-waist-simulator/Experience";
import { WaistField } from "./waist-field-wasm/Experience";

export interface ExperienceEntry {
  id: string;
  title: string;
  description: string;
  Component: ComponentType;
}

export const EXPERIENCE_REGISTRY: Record<string, ExperienceEntry> = {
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
