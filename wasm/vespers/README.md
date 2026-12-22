# Ashen Vespers

[Play on the web](https://jeffreylemoine.com/play/vespers) or [download the standalone HTML](https://jeffreylemoine.com/ashen-vespers.html) and open it in a WebGL 2 browser. The fight takes place on a circular terrace. Movement is relative to Ilyr, and the camera stays locked on him. The opening camera move is skippable and the duel clock waits for it.

## Controls

| Action | Keyboard and mouse | Standard gamepad |
| --- | --- | --- |
| Move | WASD or arrows | Left stick |
| Heavy cut or Cinder | J or left click, hold to charge | RT |
| Thrust or Frost lance | K or right click | RB or X |
| Parry or Storm | Q or L | LB |
| Roll or blink | Space | A |
| Jump | Shift | B |
| Mend | F | Y |
| Pause or resume | P or Escape | Start |

The touch layout uses a left stick and six right-hand buttons. Open **How to play** to see the controls for the selected path. On the title screen, use the left and right arrows to pick a path and Enter to begin. H opens the guide and M toggles sound.

A tap gives a short cut. Charging the broadsword for about two thirds of a second brings it to full power. Look for an opening after a slam. Holding the guard spends stamina on impact. Catch a strike at the start of a guard for a parry, then cut to riposte. A timed parry can return a flying crescent.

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

The tests load the shipped binary and the same memory bindings as the browser. Two recorded input streams in `replays.mjs` complete the encounter without changing game state. Each replay begins with the short 24-tick cloth warmup used for retries. When tuning timings, check both paths again before refreshing those recordings.

## How the fight runs

- `src/duel.zig` advances a fixed 120 Hz world. Distances use 76 units per metre. The terrace is the XZ plane. The Three.js renderer flips the simulation's Y axis on import.
- `src/pilgrim.zig` integrates driving torque, gravitational torque, damping and braking about a moving grip. The nominal sword mass is 3.8 kg. Edge velocity and distance from the grip influence a hit. The parameters model a heavy swing for gameplay and have no experimental calibration.
- `src/saint.zig` chooses moves by distance, recent attacks and a seeded random stream. Each move has a tell, a committed strike and a recovery. Phase two adds return sweeps, larger volleys and ground waves. The same joint positions direct the rendered weapons and contact checks.
- `src/rig.zig`, `drapery.zig` and `plumes.zig` drive foot placement, two-link inverse kinematics, cloth, hanging bells and spring-mounted feathers. `effects.zig` uses a separate random stream so the number of sparks never changes attack selection.
- `src/main.zig` exports views over a fixed 1 MiB WebAssembly memory. The world uses no host imports. Mesh buffers, textures and audio live separately in the browser.
- [The client](../../src/experiences/vespers) renders skinned glTF meshes through Three.js and WebGL 2. It smooths edges in the final composite and reduces internal resolution and shadow size on slower devices while the simulation step stays fixed. Events drive synthesized Web Audio voices, hit reactions and the HUD. React handles the title, guide, pause and outcome screens.

See [the art notes](ART.md) for sources, modifications and image prompts.
