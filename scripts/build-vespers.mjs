// Build a single HTML file that can run over file:// with the network disabled.
import { build } from "esbuild";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const nocturne = process.argv.includes("--nocturne");
const experience = nocturne ? "nocturne" : "vespers";
const title = nocturne ? "Nocturne · Ashen Vespers" : "Ashen Vespers";
const outputName = nocturne ? "nocturne.html" : "ashen-vespers.html";
// Nocturne shares its stonework and three models with the earlier game.
const borrowed = ["masonry.webp", "relief.webp", "burden.glb", "cloister.glb", "minster.glb"];
const assets = readdirSync(join(root, "public/vespers"))
  .filter((name) => /\.(glb|webp)$/.test(name) && name !== "vespers.webp")
  .filter((name) => !nocturne || borrowed.includes(name))
  .map((name) => "/vespers/" + name);
if (nocturne) {
  const pictures = readdirSync(join(root, "public/nocturne"), { recursive: true });
  for (const name of pictures) {
    if (name.endsWith(".webp") && name !== "cover.webp") assets.push("/nocturne/" + name);
  }
}
assets.push("/wasm/" + experience + ".wasm");
const mime = { ".glb": "model/gltf-binary", ".webp": "image/webp", ".wasm": "application/wasm" };
const files = Object.fromEntries(
  assets.map((url) => [
    url,
    [readFileSync(join(root, "public", url)).toString("base64"), mime[extname(url)]],
  ]),
);

const result = await build({
  absWorkingDir: root,
  stdin: {
    contents: `
      import {createRoot} from "react-dom/client";
      import {DefaultLoadingManager} from "three";
      import Experience from "./src/experiences/${experience}/Experience";
      const files = JSON.parse(document.getElementById("assets").textContent);
      const urls = new Map();
      DefaultLoadingManager.setURLModifier(url=>{
        if(!files[url])return url;
        if(!urls.has(url)){
          const [source,type]=files[url];
          const raw=atob(source);
          const bytes=new Uint8Array(raw.length);
          for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
          urls.set(url,URL.createObjectURL(new Blob([bytes],{type})));
          files[url][0]="";
        }
        return urls.get(url);
      });
      document.getElementById("assets").remove();
      createRoot(document.getElementById("game")).render(<Experience fullViewport/>);
    `,
    loader: "tsx",
    resolveDir: root,
  },
  outfile: "out/game.js",
  define: { "process.env.NODE_ENV": '"production"' },
  write: false,
  bundle: true,
  minify: true,
  target: "es2022",
  format: "iife",
  jsx: "automatic",
  loader: { ".webp": "dataurl" },
  legalComments: "inline",
  plugins: [
    {
      name: "standalone",
      setup(b) {
        b.onResolve({ filter: /^next\/link$/ }, () => ({ path: "lab", namespace: "offline" }));
        b.onLoad({ filter: /.*/, namespace: "offline" }, () => ({
          contents: "export default function LabLink(){return null}",
        }));
        b.onResolve({ filter: /^\/(vespers\/vespers|nocturne\/cover)\.webp$/ }, (args) => ({
          path: join(root, "public", args.path),
        }));
      },
    },
  ],
});
const output = (ext) => result.outputFiles.find((file) => file.path.endsWith(ext)).text;
const credits = ["react", "react-dom", "three", "lucide-react", "@base-ui/react"]
  .map((name) => name + "\n" + read("node_modules/" + name + "/LICENSE"))
  .concat("meshoptimizer\n" + read("node_modules/meshoptimizer/LICENSE.md"))
  .join("\n");
const tokens = read("src/app/globals.css").match(/\[data-ashen\]\s*\{[^}]+\}/)?.[0];
if (!tokens) throw Error("Could not find game palette");
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<style>
  :root { --font-source-serif: Georgia; --font-sans: system-ui, sans-serif; --font-mono: ui-monospace, monospace }
  *, ::before, ::after { box-sizing: border-box; margin: 0; padding: 0; border: 0 solid }
  body { background: black } svg, canvas { display: block } button,kbd { font: inherit } h1,h2 { font-size: inherit; font-weight: inherit }
  ${tokens}
  ${output(".css")}
</style>
<body><main id="game"></main>
<script id="assets" type="application/json">${JSON.stringify(files)}</script>
<script>${output(".js").replace(/<\/script/gi, "<\\/script")}</script>
<!-- ${credits.replaceAll("--", "- -")} -->
</body></html>`;
const directory = process.argv.includes("--public") ? "public" : "out";
mkdirSync(join(root, directory), { recursive: true });
const file = resolve(root, directory, outputName);
writeFileSync(file, html);
console.log(file, "(" + (Buffer.byteLength(html) / 1048576).toFixed(2) + " MiB)");
