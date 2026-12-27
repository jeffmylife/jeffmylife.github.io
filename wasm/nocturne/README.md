# Nocturne

[Open the walk](https://jeffreylemoine.com/play/nocturne) or [download a single offline file](https://jeffreylemoine.com/nocturne.html). The [original duel](https://jeffreylemoine.com/play/vespers) stays at its own address.

The scene uses WebGL 2, WebAssembly and Web Audio. Eight lights are asleep in the ruins. Walk close to wake one. Flowers open where you step, and each light sends a star up to the whale overhead. A small star leads to the next light. When all eight are awake, the whale carries you into the morning. There is no combat and nothing to lose.

Choose **Explore** for first-person movement or **Guided walk** for a continuous walk of about three and a half minutes. You can take over anywhere. After the flight the ruins stay in daylight. **Begin again** in the Places menu brings back the night.

| Action | Control |
| --- | --- |
| Walk | Click the ground, press WASD or use the up and down arrows |
| Look | Drag, scroll with two fingers or turn with the left and right arrows |
| Tilt with the keyboard | Q and E |
| Walk faster | Hold Shift |
| Start or stop the guide | Space |
| Pause, visit a place or change graphics and light | Escape or Places |
| Skip the flight | Any key, or tap |
| Mute or unmute | M |
| Fullscreen, if supported | F |

On touch screens, tap the ground, drag on the lower left to walk or drag elsewhere to look. Sound starts with a gesture. The browser can suspend it when the page is hidden.

## Local builds

Run these commands from the repository root. The site build and the standalone build use the checked-in Wasm binary. Rebuild it after editing the Zig sources.

| Command | Result |
| --- | --- |
| `pnpm wasm:nocturne` | Compile [main.zig](main.zig) with Zig 0.15.2 into [the walk module](../../public/wasm/nocturne.wasm) |
| `pnpm test:wasm` | Check the walk, the other Wasm engines and the shared saint rig |
| `pnpm nocturne:standalone` | Create `out/nocturne.html` with the same scene, textures, meshes, controls and audio embedded |
| `pnpm check` | Validate content, types and lint, build the two HTML downloads and prerender the site |

## How the walk fits together

- [Places](../../src/experiences/nocturne/places.ts) is the common layout for the structures and the Wasm collision field. A bridge has level landings and a slope. The visible risers sit on the same grade.
- [Walking](../../src/experiences/nocturne/walk.ts) uses the same field for direct controls, joining a route and walking to a picked destination. Path searches run only on demand. [The guide](../../src/experiences/nocturne/guide.ts) samples an authored camera path. The tests sample every segment at 120 Hz.
- [The vigil](../../src/experiences/nocturne/vigil.ts) records which lights are awake and drives the shared uniforms for growth, city windows, aurora and dawn. The great lantern answers only after the other seven.
- [The wake](../../src/experiences/nocturne/wake.ts) is a 256 × 256 map of the island. Its channels hold growth, fresh footsteps and lamplight. The paving, moss, mist and [flowers](../../src/experiences/nocturne/flora.ts) all read it.
- [The whale](../../src/experiences/nocturne/whale.ts) is a procedural mesh. The vertex shader bends the body and beats the fins. [The ascent](../../src/experiences/nocturne/ascent.ts) places the camera relative to it for the last flight. With reduced motion, the morning arrives without the flight.
- [The sea of cloud](../../src/experiences/nocturne/sea.ts) displaces one radial mesh with the same 3D noise as the sky.
- [The score](../../src/experiences/nocturne/sound.ts) schedules short tones for piano, glass, voices and bell. It has no recorded or continuous noise, and more of the melody plays as lights wake.
- The [cloud renderer](../../src/experiences/nocturne/clouds.ts) builds a 3D noise texture on the GPU when the scene opens. The renderer traces rays through a curved cloud layer, sharing the result between the sky and wet stone. It updates one ray in each group of nine per frame and moves the remaining samples with the wind and camera. Jumps and resizes reset the cloud history.
- [Lighting](../../src/experiences/nocturne/lighting.ts) bakes the buildings’ shadows and the local light sources at startup. Cloud shadows move through the [mist](../../src/experiences/nocturne/mist.ts) and across the [skyline](../../src/experiences/nocturne/city.ts). A smaller reflection pass includes the sky, nearby structures and emissive objects.
- See [the art notes](ART.md) for the assets, credits and texture prompts.
