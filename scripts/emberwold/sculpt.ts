// Sculpts everybody in Emberwold and writes them to small files.
// Run `pnpm sculpt` after changing anything beside this script or rig.ts.
// Each part is worked in a process of its own, all at once.
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as path } from "node:path";
import { gzipSync } from "node:zlib";
import { MeshoptSimplifier } from "meshoptimizer";
import { pack, type Piece } from "./bind";
import { join, Shade } from "./clay";
import { antlers, deer } from "./deer";
import { shiba } from "./shiba";
import { wanderer } from "./wanderer";

// How many triangles each further level of detail may have, and how far it may
// stray from the first, in metres.
type Levels = [number, number][];
interface Work {
  make: () => Piece[];
  around?: () => Piece[];
  levels: Levels;
}
const head: Levels = [
    [1900, 0.008],
    [600, 0.03],
  ],
  files: Record<string, Record<string, Work>> = {
    deer: {
      deer: {
        make: deer,
        levels: [
          [5400, 0.006],
          [1250, 0.024],
        ],
      },
      antlers: {
        make: antlers,
        levels: [
          [1400, 0.005],
          [420, 0.018],
        ],
      },
    },
    shiba: {
      shiba: {
        make: shiba,
        levels: [
          [6000, 0.0025],
          [1300, 0.012],
        ],
      },
    },
    wanderer: {
      body: {
        make: wanderer.body,
        levels: [
          [8000, 0.01],
          [2200, 0.04],
        ],
      },
      ...Object.fromEntries(
        Object.entries(wanderer.heads()).map(([name, make]) => [
          name,
          { make, around: wanderer.shoulders, levels: head },
        ]),
      ),
    },
  };

async function part(name: string, to: string) {
  await MeshoptSimplifier.ready;
  const { make, around, levels } = Object.values(files).find((f) => f[name])![name],
    pieces = make();
  if (process.env.PIECES) for (const p of pieces) console.log(name, p.mesh.index.length / 3);
  const shade = new Shade(join(...[...pieces, ...(around?.() ?? [])].map((p) => p.mesh))),
    { bytes, ...title } = pack(name, pieces, shade, levels);
  console.log(name, `${title.vertices} vertices,`, title.levels.map((l) => l / 3).join(" / "), "triangles");
  writeFileSync(`${to}.json`, JSON.stringify(title));
  writeFileSync(`${to}.part`, bytes);
}
async function all(only?: string) {
  const room = mkdtempSync(path(tmpdir(), "sculpt-"));
  for (const [file, parts] of Object.entries(files)) {
    if (only && only !== file) continue;
    await Promise.all(
      Object.keys(parts).map(
        (name) =>
          new Promise<void>((done, fail) =>
            execFile(
              process.execPath,
              [...process.execArgv, process.argv[1], "part", name, path(room, name)],
              (error, out, trouble) => {
                process.stdout.write(out + trouble);
                if (error) fail(error);
                else done();
              },
            ),
          ),
      ),
    );
    const list = Object.keys(parts).map((n) => JSON.parse(readFileSync(path(room, `${n}.json`), "utf8")) as object),
      title = Buffer.from(JSON.stringify(list)),
      size = Buffer.alloc(4);
    size.writeUInt32LE(title.length);
    const packed = gzipSync(
      Buffer.concat([size, title, ...Object.keys(parts).map((n) => readFileSync(path(room, `${n}.part`)))]),
      { level: 9 },
    );
    writeFileSync(`public/emberwold/${file}.bin`, packed);
    console.log(`${file}.bin is ${Math.round(packed.length / 1024)} KB`);
  }
  rmSync(room, { recursive: true });
}
const [, , job, name, to] = process.argv;
void (job === "part" ? part(name, to) : all(job));
