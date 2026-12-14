# Soft Breach

Open `/play` or select **Play Soft Breach** in the command palette. Move and
look around freely. Your first shot starts the first of five waves.

| Action | Mouse and keyboard | Standard controller | Touch |
| --- | --- | --- | --- |
| Move | WASD | Left stick or D-pad | Left stick |
| Aim | Mouse or arrows | Right stick | Swipe |
| Fire | Left click or 1 | RT or R2 | Hold the crosshair and drag to aim |
| Seal | Right click or 2 | LT or L2 | Diamond |
| Jump | Space | A or Cross | Up arrow |
| Slow time | Hold Shift or E | Hold LB or L1 | Hold focus |
| Pause | Esc or P | Start | Pause button |

Each escaping payload or storm hit takes one bar from the gate. The Crown
can break it in one pass. The radar shows the gate at the bottom and the
intake at the top. Its white arrow follows your aim.

- Aim for a glowing core to deal triple damage and regain focus. A miss
  breaks your score multiplier. Seal a target and shoot its glass shell to
  damage the group around it.
- Move outside a pink circle before the lightning lands. The strike can also
  burst targets. Jump the amber sweep as it reaches you, or run up either
  side ramp and let the sweep pass below. Dodging restores focus.
- The gold Crown has a moving blue core. Shoot it or seal and shatter a layer
  of armor. Freeze alone wears off.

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
- `game.zig` owns the five waves, the accuracy test and the clocks. Focus
  slows payloads and `storm.zig` hazards while aiming and movement stay in
  real time. `effects.zig` reuses a bounded particle pool.
- `arena.zig` defines the ramp and pylon dimensions used by players, gel
  nodes and `rooftop.zig`. Keep the radar markings aligned with that profile.
- `gallery.zig`, `rooftop.zig`, `city.zig` and `instrument.zig` share one static stream.
  The first quad is the reflective deck. The instrument follows the world.
- `main.zig` exports a fixed 2 MiB memory with no host imports. Keep its
  state and target structs aligned with `src/experiences/jello-fps/abi.mjs`.
  The client binds the views once, then uploads only the populated ranges.
- `renderer.ts` draws a reduced-resolution reflection, the world and refracted
  gel, then GPU rain, the instrument and a combined edge and bloom pass. The
  quality governor caps pixel count on high-density screens.
- `engine.test.mjs` drives complete matches through the same input and
  observation API used by the browser, including a stationary loss and a
  moving win. It also checks the training period, armor, gate and storm.

## Audio

**Rain Protocol** is an original instrumental generated with Eleven Music 2.5
through Vercel AI Gateway. Its 112 BPM synth arrangement runs for 32 bars.
The original recording stays local. The site renders the transcribed pitches,
bass, pads and drums in an OfflineAudioContext on the first sound-enabled
run or preview. It loops the resulting buffer and glides its playback rate
during Focus. No media downloads, generation services or keys are needed
at runtime.
