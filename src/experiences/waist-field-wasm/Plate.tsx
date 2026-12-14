// A small, server-renderable engraving for the index and the no-WebGL state.
export function Plate({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="-60 -50 120 100"
      fill="none"
      stroke="currentColor"
      strokeWidth=".8"
      className={className}
    >
      {Array.from({ length: 32 }, (_, i) => {
        const angle = (i * Math.PI) / 16;
        // Keep the SVG identical across server and browser math libraries.
        const x = Number(Math.cos(angle).toFixed(6)),
          y = Number(Math.sin(angle).toFixed(6));
        return (
          <g key={i}>
            <path
              className="text-accent"
              d={`M${50 * x} ${-36 + 10 * y} C${38 * y} ${-50 - 10 * x} ${-16 * x} -15 ${5 * x} 0`}
            />
            <path
              className="text-ok"
              d={`M${5 * x} 0 Q${-21 * y} 22 ${34 * x} ${36 + 8 * y}`}
            />
          </g>
        );
      })}
      <ellipse className="text-ok" cy="36" rx="34" ry="8" />
      <g className="text-signal" strokeWidth="1.5">
        <ellipse rx="25" ry="5" />
        <ellipse rx="21" ry="4" transform="rotate(-14)" />
      </g>
    </svg>
  );
}
