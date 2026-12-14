import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { WaistField } from "@/experiences/waist-field-wasm/Experience";

export const metadata: Metadata = {
  title: "The Action Waist — 3D Field",
  description:
    "Steer thousands of simulated requests through a narrow observation boundary in an interactive WebAssembly and WebGL2 sculpture.",
};

export default function LabPage() {
  return (
    <>
      <h1 className="sr-only">The Action Waist — 3D Field</h1>
      <WaistField />
      <section className="mx-auto grid max-w-5xl gap-8 px-6 pt-12 sm:grid-cols-2 sm:gap-14">
        <div>
          <h2 className="font-serif text-2xl font-semibold tracking-tight">
            Reading the field
          </h2>
          <p className="mt-3 font-serif text-lg leading-relaxed text-muted">
            Each grain represents a refund request. A failed check sends it
            outward in copper. Switch off a check and requests that need that
            evidence circle the waist in blue. Only verified requests descend
            along the green rails.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            The requests are synthetic. The percentages describe the particles
            currently at or beyond the boundary.
          </p>
          <Link
            className="mt-4 inline-flex items-center gap-1 font-serif italic text-accent hover:underline"
            href="/research/free-above-sufficient-below"
          >
            Free Above, Sufficient Below <ArrowUpRight size={15} />
          </Link>
        </div>
        <div>
          <h2 className="font-serif text-2xl font-semibold tracking-tight">
            Colophon
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            A Zig simulation compiled to WebAssembly advances the particles,
            bends their paths through a curl field and checks each request. It
            writes six 32-bit floats per vertex into linear memory, three for
            position and one each for color index, size and opacity.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            WebGL2 reads the points, filaments and facets from one reusable
            buffer. The WASM timer measures the simulation and geometry work
            before the GPU upload.
          </p>
        </div>
      </section>
    </>
  );
}
