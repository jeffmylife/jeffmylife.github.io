import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { RepeatWrapping, SRGBColorSpace, TextureLoader } from "three";
import { loadFigures } from "../vespers/rig";
import { turbulence } from "../vespers/terrace";
import { weathering } from "../vespers/materials";

export async function loadArt() {
  const loader = new TextureLoader();
  async function load(name: string, repeat = false, normal = false) {
    const texture = await loader.loadAsync("/" + name + ".webp");
    if (!normal) texture.colorSpace = SRGBColorSpace;
    if (repeat) texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.anisotropy = repeat ? 4 : 2;
    return texture;
  }
  const [
    north,
    south,
    stone,
    masonry,
    relief,
    brocade,
    choir,
    rose,
    flagstones,
    frieze,
    lancet,
    canticle,
    orrery,
    models,
  ] = await Promise.all([
    load("vespers/north"),
    load("vespers/south"),
    load("vespers/stone"),
    load("vespers/masonry", true),
    load("vespers/relief", true, true),
    load("vespers/brocade"),
    load("vespers/choir"),
    load("vespers/rose"),
    load("nocturne/flagstones", true),
    load("nocturne/frieze"),
    load("nocturne/lancet"),
    load("nocturne/canticle"),
    load("nocturne/orrery"),
    loadFigures(true),
    MeshoptSimplifier.ready,
  ]);
  const noise = turbulence(),
    grain = weathering();
  return {
    north,
    south,
    stone,
    masonry,
    relief,
    brocade,
    choir,
    rose,
    flagstones,
    frieze,
    lancet,
    canticle,
    orrery,
    models,
    noise,
    grain,
  };
}
export type Art = Awaited<ReturnType<typeof loadArt>>;
