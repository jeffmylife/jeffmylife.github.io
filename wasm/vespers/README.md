# Ashen Vespers

[Play on the web](https://jeffreylemoine.com/play/vespers) or [download the standalone HTML](https://jeffreylemoine.com/ashen-vespers.html) and open it in a WebGL 2 browser. The fight takes place on a circular terrace. Movement is relative to Ilyr, and the camera stays locked on him. The opening camera move is skippable and the duel clock waits for it.

## Controls

| Action | Keyboard and mouse | Standard gamepad |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Heavy cut or Cinder | J or left click, hold to charge | RT |
| Thrust or Frost lance | E, K, right click or Control-click | RB or X |
| Parry or Storm | Q or L | LB |
| Roll or blink | Space | A |
| Jump | Shift | B |
| Mend | F | Y |
| Pause or resume | P or Escape | Start |

Select a path and choose **Watch duel** for a full fight using recorded inputs. Move, attack or choose **Take control** to practice from that point. Replays and practice runs never set a personal best.

The touch layout uses a left stick and six right-hand buttons. Open **How to play** to see the controls for the selected path. On the title screen, use the left and right arrows to pick a path and Enter to begin. H opens the guide and M toggles sound.

Pause to set **Graphics**. **Auto** adjusts detail to frame timing. **Performance** starts with a smaller image, shadow map and reflection. **Quality** holds a higher rendering resolution and can lower the frame rate. The choice stays on the current device when browser storage is available.

Tap or click to cut. Tap again during the swing to return from the opposite shoulder. On a trackpad, use E for a thrust or Frost lance while steering with WASD. You can switch from a windup directly into a guard or roll. After contact you can queue a dodge while the blade follows through. Charging the broadsword for about two thirds of a second brings it to full power. Look for an opening after a slam. Holding the guard spends stamina on impact. Catch a strike at the start of a guard for a parry, then cut to riposte. A timed parry can return a flying crescent.

The mage can keep casting small Cinder bolts at low mana. Charge for a fireball or strike with Frost lance and follow with Storm while the chill is active. A last-second blink recovers some mana and stamina. Both paths can jump the low sweep and the expanding ground wave. The gold meter under Ilyr's health indicates the buildup to a stagger.

## Build and verify

Run from the project root with pnpm and Zig 0.15.2. The optimized Wasm binary is checked in so the normal Next build can use it directly.

```sh
pnpm wasm:vespers
pnpm test:wasm
pnpm check
pnpm vespers:standalone
```

The last command writes `out/ashen-vespers.html`. It embeds the same game, Wasm module, meshes and textures, uses local system fonts, and omits the Lab navigation link. The file works offline from disk. Production builds also generate a downloadable copy under `public`. Both generated files are ignored by Git.

The tests load the shipped binary and the same memory bindings as the browser. Two recorded input streams in [replays.ts](../../src/experiences/vespers/replays.ts) drive the same encounter as **Watch duel**. Each replay begins with a 24-tick cloth warmup and 279 entrance ticks. Skipping the camera move simulates those ticks before the first input. When tuning timings, check both paths again before refreshing those recordings.

## How the fight runs

- `src/duel.zig` advances a fixed 120 Hz world. Distances use 76 units per metre. The terrace is the XZ plane. The Three.js renderer flips the simulation's Y axis on import.
- `src/pilgrim.zig` integrates driving torque, gravitational torque, damping and braking about a moving grip. The nominal sword mass is 3.8 kg. Edge velocity and distance from the grip influence a hit. The parameters model a heavy swing for gameplay and have no experimental calibration.
- `src/saint.zig` chooses moves by distance, recent attacks and a seeded random stream. Each move has a tell, a committed strike and a recovery. During the change of phase Ilyr lifts from the ground, opens the wings, then releases a wave on landing. Phase two adds return sweeps, larger volleys and ground waves. The same joint positions direct the rendered weapons and contact checks.
- `src/rig.zig`, `drapery.zig` and `plumes.zig` drive foot placement, two-link inverse kinematics, cloth, hanging bells and spring-mounted feathers. Both hands share a rigid grip constrained by arm length. The mantle follows the shoulders through a roll, and the saint’s train deflects around the player’s head and guard. The seven skirt panels collide with Ilyr’s legs. `effects.zig` uses a separate random stream so the number of sparks never changes attack selection.
- `src/main.zig` exports views over a fixed 1 MiB WebAssembly memory. The world uses no host imports. Mesh buffers, textures and audio live separately in the browser.
- [The client](../../src/experiences/vespers) renders skinned glTF meshes through Three.js and WebGL 2. It interpolates camera targets, pose buffers, cloth and projectiles between completed ticks without modifying the simulation. A reflected camera captures the duel for the puddles. On load, meshoptimizer builds smaller index buffers for the reflections, sharing the same skinning weights and cloth motion as the main pass. The final pass softens high-contrast edges and uses depth to separate moving scenery from the fighters. Reduced motion disables camera impulses and the motion blur. Frame timing controls the area of the scene and reflection buffers used for drawing. The buffers stay allocated, and the final image and HUD keep their display size. With the default settings, touch devices use a smaller shadow map. The renderer polls WebGL fences to limit queued frames when the GPU is busy. The simulation stays at 120 Hz. Events drive synthesized Web Audio voices, hit reactions and the HUD. React handles the title, guide, pause and outcome screens.

See [the art notes](ART.md) for sources, modifications and image prompts.
