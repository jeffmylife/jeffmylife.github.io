# Soft Breach

Open `/play` or select **Play Soft Breach** in the command palette. Five waves
approach the Commit Gate. Pulse a payload to push it back or burst it. Seal one
in glass and pulse it again to send a shockwave through its neighbors.

## Development

The site serves the checked-in `public/wasm/jello-fps.wasm`. Node and Vercel
need no native compiler. After editing the engine, use Zig 0.15.2 on your PATH.

```sh
zig fmt wasm/jello-fps/src
pnpm wasm:fps
pnpm test:wasm
pnpm check
```

Commit the rebuilt module with its sources. Reload the page to pick up a new
binary. The Node tests instantiate the same bytes that players receive.

- `soft.zig` advances a 5 × 5 × 5 equal-mass lattice at 120 Hz. Each step
  projects stretch, shear, bend and signed-volume constraints twice. Impacts
  change local velocities and travel through the interior.
- `mesh.zig` precomputes shared, cubic interpolation stencils for 386 surface
  vertices. The ray test in `hit.zig` intersects those same 768 triangles.
  Sealing substitutes the rigid prism in both paths.
- `game.zig` owns the five waves and clocks. Focus slows the world and leaves
  aiming and movement in real time. `effects.zig` reuses a bounded particle pool.
- `gallery.zig`, `city.zig` and `instrument.zig` generate one static stream.
  The first quad is the reflective deck. The instrument follows the world.
- `main.zig` exports a fixed 2 MiB memory with no host imports. Keep its
  state and target structs aligned with `src/experiences/jello-fps/abi.mjs`.
  The client binds the views once, then uploads only the populated ranges.
- `renderer.ts` draws a reduced-resolution reflection, the world and refracted
  gel, then GPU rain, the instrument and a combined edge and bloom pass. The
  quality governor caps pixel count on high-density screens.

## Audio

**Rain Protocol** is an original instrumental generated with Eleven Music 2.5
through Vercel AI Gateway. Its 112 BPM synth arrangement runs for 32 bars.
The original recording stays local. The site renders the transcribed pitches,
bass, pads and drums in an OfflineAudioContext on the first sound-enabled
run or preview. It loops the resulting buffer and glides its playback rate
during Focus. No media downloads, generation services or keys are needed
at runtime.
