import { MeshoptSimplifier } from "meshoptimizer/simplifier";
import { RepeatWrapping, SRGBColorSpace, TextureLoader } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer/decoder";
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
  const figures = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const model = async (name: string) => (await figures.loadAsync("/vespers/" + name + ".glb")).scene;
  const [
    masonry,
    relief,
    flagstones,
    inlay,
    banner,
    tides,
    lancet,
    mural,
    rosenight,
    rosedawn,
    moon,
    blade,
    cloister,
    minster,
  ] = await Promise.all([
    load("vespers/masonry", true),
    load("vespers/relief", true, true),
    load("nocturne/flagstones", true),
    load("nocturne/inlay"),
    load("nocturne/banner"),
    load("nocturne/tides"),
    load("nocturne/lancet"),
    load("nocturne/mural"),
    load("nocturne/rosenight"),
    load("nocturne/rosedawn"),
    load("nocturne/moon"),
    model("burden"),
    model("cloister"),
    model("minster"),
    MeshoptSimplifier.ready,
  ]);
  return {
    masonry,
    relief,
    flagstones,
    inlay,
    banner,
    tides,
    lancet,
    mural,
    rosenight,
    rosedawn,
    moon,
    models: { blade, cloister, minster },
    noise: turbulence(),
    grain: weathering(),
  };
}
export type Art = Awaited<ReturnType<typeof loadArt>>;
