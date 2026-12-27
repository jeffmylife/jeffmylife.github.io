# Soft Breach

Play at `/play` or choose **Play Soft Breach** in the command palette. Clear
each rooftop board in as few shots as possible. All eight boards are open
from the start. There is no clock, damage or shot limit. Your best shot
counts and scores stay in this browser.

| Action | Mouse and keyboard | Standard controller | Touch |
| --- | --- | --- | --- |
| Aim | Mouse or arrows | Right stick | Swipe |
| Launch a ball | Left click or 1 | RT or R2 | Tap the ball |
| Steer in flight | Hold launch and aim | Hold RT and aim | Drag the ball button |
| Split the latest ball | Right click or 2 | LT or L2 | Tap the star |
| Move | WASD | Left stick or D-pad | Left stick |
| Jump | Space | A or Cross | Up arrow |
| Slow time | Hold Shift or E | Hold LB or L1 | Hold focus |
| Pause | Esc or P | Start | Pause button |
| Retry | R | Y or Triangle | Pause, then Retry |

Start with **Domino**. Aim through the center gold jelly to light both
branches. For **Starburst**, hold launch through the hole and split with
eight in reach. Try a bank off the floor for 150 extra points per pop. Launch in midair or
from a raised side lane to widen the split and collect 100 extra points for
each jelly hit by that shot.
A chain pays 100 points for the first jelly, 200 for the second, and so on.
Gold is based on the shot goal shown in the corner.

Wires link two jellies. In Slipstream the two colored dots inside the inlet
aim along different rows. The serpent and orbiting jellies reward leading a
shot. The two rear bumpers each cover one side of Pinball. In Bloom opens
into twelve smaller jellies. Pick **Remix** for a fresh arrangement. Retry
keeps its seed, while **New remix** rolls another.

Press **Replay shot** or V on a result screen to see the last launch from
the side. Hold on the scene to freeze time, drag to orbit, or use Space and
the arrow keys. Escape returns to the result.

**Copy challenge** puts a link to the board and its score on the clipboard.
The fragment includes the shot count, points and the seed for a Remix.
Fewer shots win, with points breaking ties. Challenge links are informal.
They contain no account identity or replay data. A board can also be
linked directly, for example `/play#board=starburst`.

## Development

The site serves the checked-in `public/wasm/jello-fps.wasm`. Building the
site needs no native compiler. After editing the engine, use Zig 0.15.2 on your PATH.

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
- `boards.zig` defines layouts, motions and seeds. `flight.zig` traces each
  segment through the room, sloped banks, portals and bumper surfaces.
  The projected path in `arcade.zig` shares this transport code.
- `game.zig` handles steering, hit tests, chain reactions and points.
  Player motion and aim stay responsive while physics time slows down.
- `arena.zig` defines the bank profile used by the player, gel nodes,
  particles and `rooftop.zig`. `effects.zig` reuses a fixed particle pool.
- `gallery.zig`, `rooftop.zig`, `city.zig` and `instrument.zig` share one
  static stream. The reflective deck comes first and the launcher last.
- `main.zig` exports a fixed 2 MiB memory with no host imports. Keep its
  state and target structs aligned with `src/experiences/jello-fps/abi.mjs`.
  The client binds its views once, then uploads only the populated ranges.
  Two simulation checkpoints and a bounded input tape in `replay.ts` let
  the observer camera move independently and restore a result immediately.
- `renderer.ts` reflects the room and luminous trails, refracts the gel and
  draws GPU rain, the instrument and a combined edge and bloom pass. The
  quality governor caps pixel count on high-density screens.
- `engine.test.mjs` checks impact propagation, signed volume, memory bounds,
  movement, aim, every board's gold route and reproducible replays.

## Audio

**Rain Protocol** is an original instrumental generated with Eleven Music 2.5
through Vercel AI Gateway. Its 112 BPM synth arrangement runs for 32 bars.
The original recording stays local. The site renders the transcribed pitches,
bass, pads and drums in an OfflineAudioContext on the first sound-enabled
run or preview. It loops the resulting buffer and glides its playback rate
during Focus. No media downloads, generation services or keys are needed
at runtime.
