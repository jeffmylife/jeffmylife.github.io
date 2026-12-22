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
import { randomSequence, tau } from "./forge";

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
  const boss = role === "saint",
    mage = role === "mage";
  const cloth = [22, 72, 112];
  c.scale(size / 512, size / 512);
  if (!mage) {
    c.drawImage(brocade.image as HTMLImageElement, 0, 0, 512, 512);
  } else {
    const image = c.createImageData(size, size);
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        const u = x / size,
          t = y / size,
          pos = (y * size + x) * 4;
        const folds = u * 39 + Math.sin(u * 23 + t * 4) + Math.sin(u * 6 + t * 3);
        const dye =
          0.86 + Math.cos(folds) * 0.21 + Math.sin(3.5 * folds) * 0.074 + random() * 0.22 - t ** 4 * 0.33;
        for (let j = 0; j < 3; j++) image.data[pos + j] = cloth[j] * dye;
        image.data[pos + 3] = 255;
      }
    }
    c.putImageData(image, 0, 0);
    c.strokeStyle = mage ? "rgba(190,224,214,.8)" : "rgba(218,167,88,.86)";
    c.fillStyle = c.strokeStyle;
    c.lineCap = "round";
    c.lineWidth = 2.4;
    c.strokeRect(16, 8, 480, 464);
    c.lineWidth = 1.4;
    c.strokeRect(23, 16, 466, 461);
    for (const x of [13, 499]) {
      for (let y = 12; y < 474; y += 22) {
        c.beginPath();
        c.moveTo(x, y);
        c.bezierCurveTo(x - 10, y + 8, x + 10, y + 14, x, y + 22);
        c.stroke();
      }
    }
    c.save();
    c.translate(256, 212);
    c.scale(1, 0.67);
    // A pierced sun on the knight, a crescent astrolabe on the evoker.
    for (const r of [84, 89, 117, 123]) {
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.stroke();
    }
    for (let i = 0; i < 32; i++) {
      c.save();
      c.rotate((i * tau) / 32);
      c.beginPath();
      c.moveTo(-6, 90);
      c.lineTo(0, 113);
      c.lineTo(6, 90);
      c.lineTo(0, 102);
      c.fill();
      c.beginPath();
      c.moveTo(-3.5, 121);
      c.lineTo(0, i % 4 ? 133 : 175);
      c.lineTo(3.5, 121);
      c.fill();
      c.restore();
    }
    c.lineWidth = 4;
    {
      for (let i = 0; i < 3; i++) {
        c.rotate(Math.PI / 3);
        c.beginPath();
        c.ellipse(0, 0, 31, 83, 0, 0, tau);
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, 13, 0, tau);
      c.fill();
    }
    c.restore();
  }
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
    emissiveIntensity: 0.091,
  });
}
