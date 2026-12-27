import { Mesh, MeshStandardMaterial, ShaderMaterial, Uniform, Vector3 } from "three";
import { Forge, randomSequence, type P, type Pigment } from "../vespers/forge";
import { Workshop, paleFire, pi, pitch, rock, slate, trim, sides, place } from "./workshop";
import { cityHaze, skyline } from "./city";

const paleRose: Pigment = [0xff9f86, 0.1, 0.5, 3.1];

// Beyond the paths, parallax passes from the near broken aqueducts to
// the ruined city, then to the much more distant skyline in the storm.
function city(w: Workshop) {
  const { minster, cloister } = w.art.models;
  const random = randomSequence(67312);
  for (const model of [minster, cloister]) {
    model.traverse((mesh) => {
      if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)) return;
      const source = mesh.material;
      const map = source.map!;
      map.updateMatrix();
      mesh.material = new ShaderMaterial({
        uniforms: { ...w.lighting.uniforms, wall: new Uniform(map), mapping: new Uniform(map.matrix) },
        vertexShader: /*glsl*/ `
          varying vec3 p,n;
          uniform mat3 mapping;
          varying vec2 tex;
          void main(){
            vec4 q=modelMatrix*vec4(position,1.);
            p=q.xyz;
            mat3 m=mat3(modelMatrix);
            n=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
            tex=(mapping*vec3(uv,1.)).xy;
            gl_Position=projectionMatrix*viewMatrix*q;
          }
        `,
        fragmentShader: /*glsl*/ `
          ${cityHaze}
          varying vec3 p,n;
          uniform sampler2D wall,brick,relief;
          varying vec2 tex;
          void main(){
            vec3 block=texture2D(wall,tex).rgb;
            vec3 normal=normalize(n);
            vec2 uv=vec2(abs(normal.x)>abs(normal.z)?p.z:p.x,p.y)*.18;
            float masonry=y709(texture2D(brick,uv).rgb);
            vec2 bump=texture2D(relief,uv).rg-.5;
            float l=max(0.,dot(normalize(normal+.91*vec3(bump,masonry)),sun));
            float lit=cloudsAbove(p);
            vec3 tint=mix(mix(silver,vec3(1.,.72,.58),mood.y),vec3(3.4,2.1,1.3),dawn);
            vec3 albedo=vec3(.002,.004,.008)+block*tint*(.038+(.073+.227*lit)*l)*(.27+4.31*masonry);
            gl_FragColor=vec4(throughMist(albedo,p,lit),1.);
          }
        `,
      });
      source.dispose();
    });
  }
  for (const [x, y, z, h, r, k] of [
    [-86, -22, -27, 41, 15, 0],
    [-81, -18, 36, 26, 19, 1],
    [-48, -25, -69, 57, 28, 0],
    [-28, -24, -106, 37, 24, 1],
    [47, -22, -93, 60, 29, 0],
    [105, -18, 14, 32, 17, 0],
    [41, -21, 78, 38, 22, 0],
    [-27, -24, 68, 39, 28, 1],
    [-99, -38, 31, 89, 40, 0],
    [128, -39, -44, 63, 21, 0],
  ]) {
    const building = (k ? cloister : minster).clone();
    const scale = r * 0.001;
    place(building, x, y, z, random() * pi, [scale, h * 0.001, scale]);
    building.rotation.z = (random() - 0.5) * 0.178;
    w.scene.add(building);
  }
}

function viaducts(w: Workshop) {
  const random = randomSequence(15821);
  // A free-standing arch has a separate silhouette of missing keystones.
  function run(x: number, z: number, y: number, yaw: number, n: number, step: number, broken: number) {
    const a = new Forge(),
      mid = n * 0.5;
    for (let j = 0; j <= n; j++) {
      const u = (j - mid) * step,
        h = j === broken ? 1 : 4 + random() * 10;
      a.block([u, -12, 0], [1.92, 24, 2.72], slate);
      for (const k of [-5.44, -1.73, -0.08]) a.block([u, k, 0], [2.45, 0.63, 3.06], rock);
      for (const sign of sides) {
        a.tube(
          [
            [u, -16, sign * 1.16],
            [u, -1.12, sign * 1.09],
            [u, 0.33, sign * 1.1],
            [u, h, sign * 1.14],
          ],
          [0.77, 0.43, 0.589, 0.016],
          pitch,
          7,
        );
      }
      if (j === n) continue;
      if (j !== broken) {
        a.block([u + step / 2, -0.61, 0], [step, 1.34, 2.1], slate);
        a.block([u + step / 2, 0.116, 0], [step, 0.189, 2.43], rock);
        for (let p = 0; p < 8; p++)
          if (random() > 0.24) a.block([u + ((p + 0.5) / 8) * step, 0.43, 0.97], [0.49, 0.72, 0.42], pitch);
      }
      for (const sign of sides) {
        const path: P[] = [];
        for (let k = 0; k <= (j === broken ? (sign < 0 ? 5 : 3) : 11); k++) {
          const t = k / 11;
          path.push([
            u + step * (0.5 + 0.5 * sign * (1 - t * t)),
            -8.6 + 8.46 * t + Math.sin(pi * t) * 1.56,
            0,
          ]);
        }
        a.tube(path, 0.88, slate, 7);
        for (const s of sides)
          a.tube(
            path.map(([x, y]): P => [x, y - 0.56, s * 0.44]),
            0.186,
            rock,
            4,
          );
      }
    }
    w.add(a, x, y, z, yaw, false, false);
  }
  run(-17.1, 30, -1.2, pi * 0.37, 5, 9.11, 3);
  run(22, 37, -1.6, -pi * 0.32, 6, 9.66, 2);
  run(58, -7, 1.8, pi * 0.38, 6, 12.47, 2);
  run(-54, -21, -2.2, pi * 0.45, 6, 11.48, 4);
  run(19, -73, 5.9, 0.21, 7, 10.38, 4);
}

// Cords of small paper lanterns, strung between the towers for a festival.
function festoons(w: Workshop) {
  const f = new Forge();
  const string = (start: P, end: P, slack: number, n: number) => {
    const a = new Vector3(...start),
      b = new Vector3(...end);
    const point = (t: number): P => {
      const p = a.clone().lerp(b, t);
      return [p.x, p.y - 4 * t * (1 - t) * slack, p.z];
    };
    f.tube(
      Array.from({ length: 25 }, (_, i) => point(i / 24)),
      0.014,
      pitch,
      4,
    );
    for (let i = 1; i < n; i++) {
      const [x, y, z] = point(i / n);
      const r = i % 3 ? 0.075 : 0.115;
      f.oval([x, y - r * 1.5, z], [r, r * 1.22, r], i % 4 === 1 ? paleRose : paleFire, undefined, 9);
      f.oval([x, y - r * 0.38, z], [r * 0.5, 0.02, r * 0.5], trim, undefined, 7);
    }
  };
  for (const s of sides) {
    string([s * 5.8, 8.6, -7.8], [s * 9.1, 14.3, -25.21], 3.4, 17);
    string([s * 5.8, 8.22, 7.8], [s * 5.86, 6.4, 14.11], 1.4, 8);
    for (const [a, b] of [
      [14.2, 30.9],
      [30.9, 47.6],
    ])
      string([s * 5.9, 6.7, a], [s * 5.9, 6.7, b], 2.5, 17);
  }
  for (const z of [14.2, 30.9]) string([-5.9, 7.1, z], [5.9, 7.1, z], 1.5, 13);
  w.add(f, 0, 0, 0, 0, true, false);
}

export function horizon(w: Workshop) {
  skyline(w);
  city(w);
  viaducts(w);
  festoons(w);
}
