import {
  CanvasTexture,
  Color,
  DoubleSide,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
} from "three";
import type { Role } from "./armour";
import { randomSequence } from "./forge";

// Pigment, pitting and scratches are object-space. A turning shoulder carries
// its patina with it. Metals, cloth and the eyes share the same draw call.
export function makeMetal(grain: Texture) {
  const surface = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide });
  const glow = { value: new Color(0, 0, 0) };
  const heat = { value: 1 };
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.uWear = { value: grain };
    shader.uniforms.uFlash = glow;
    shader.uniforms.uHeat = heat;
    shader.vertexShader = [
      "attribute vec3 finish;",
      "varying vec3 vFinish;",
      "varying vec3 vMetal;",
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n vFinish = finish; vMetal = position;",
      ),
    ].join("\n");
    shader.fragmentShader = [
      "varying vec3 vFinish;",
      "varying vec3 vMetal;",
      "uniform sampler2D uWear;",
      "uniform vec3 uFlash;",
      "uniform float uHeat;",
      shader.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
        vec2 partUv = vec2(vMetal.x + vMetal.z * .63, vMetal.y + vMetal.z * .43) * .024;
        vec3 patina = texture2D(uWear, partUv).rgb;
        float roughnessFactor = clamp(vFinish.y + (patina.g-.55)*.41,.19,.98);
        diffuseColor.rgb *= (.59 + patina.r*.75);
      `,
        )
        .replace("#include <metalnessmap_fragment>", "float metalnessFactor = vFinish.x;")
        .replace(
          "#include <normal_fragment_maps>",
          `
          #include <normal_fragment_maps>
          normal = normalize(normal + (patina - .55) * vec3(.081,.065,.047));
        `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
          totalEmissiveRadiance = uFlash + diffuseColor.rgb * vFinish.z * uHeat;
          float rim = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);
          totalEmissiveRadiance += rim * vec3(.09,.1,.125) * (.24+vFinish.x);
        `,
        ),
    ].join("\n");
  };
  return { surface, glow, heat };
}

function paper(size: number) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  return canvas.getContext("2d")!;
}
export function weathering() {
  const size = 384,
    c = paper(size),
    rng = randomSequence(67345);
  const out = c.createImageData(size, size);
  for (let i = 0; i < out.data.length; i += 4) {
    const v = 94 + rng() * 82;
    out.data[i] = v + rng() * 15;
    out.data[i + 1] = v + rng() * 20;
    out.data[i + 2] = 65 + rng() * 151;
    out.data[i + 3] = 255;
  }
  c.putImageData(out, 0, 0);
  for (let i = 0; i < 2600; i++) {
    c.strokeStyle = rng() > 0.5 ? "rgba(245,232,207,0.47)" : "rgba(10,13,22,0.36)";
    const x = rng() * size,
      y = rng() * size;
    c.lineWidth = 0.26 + rng() * 0.73;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + rng() * 14 - 6, y + rng() * rng() * 48);
    c.stroke();
  }
  const map = new CanvasTexture(c.canvas);
  map.wrapS = map.wrapT = RepeatWrapping;
  return map;
}

export function embroidery(role: Role, brocade: Texture) {
  const size = 768,
    c = paper(size),
    random = randomSequence(1245234);
  const boss = role === "saint";
  c.scale(size / 512, size / 512);
  c.drawImage(brocade.image as HTMLImageElement, 0, 0, 512, 512);
  c.globalCompositeOperation = "destination-out";
  c.fillStyle = "black";
  for (let i = 0; i < 90; i++) {
    const x = (i * 512) / 90,
      h = random() ** 3 * (boss ? 155 : 84);
    c.beginPath();
    c.moveTo(x - 5, 512);
    c.lineTo(x + random() * 13, 497 - h);
    c.lineTo(x + 7, 512);
    c.fill();
  }
  for (let i = 0; i < 245; i++) {
    const x = random() * 512,
      y = 512 - 220 * random() ** 3;
    c.fillRect(x, y, 1 + random() * 5, random() * 13);
  }
  const map = new CanvasTexture(c.canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return new MeshStandardMaterial({
    map,
    side: DoubleSide,
    roughness: 0.81,
    metalness: 0.14,
    alphaTest: 0.48,
    bumpMap: map,
    bumpScale: 0.43,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: role === "mage" ? 0.28 : 0.15,
  });
}
