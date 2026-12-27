import {
  DoubleSide,
  Float32BufferAttribute,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  ShaderMaterial,
} from "three";
import { randomSequence, tau, type P } from "../vespers/forge";
import { air } from "./surfaces";
import { sides, type Workshop } from "./workshop";

// A flight of white swallows circles the causeway. Shoulder and wrist
// rotations have separate phases, with long glides between downstrokes.
export function flight(w: Workshop) {
  const body: number[] = [],
    faces: number[] = [];
  function point([x, y, z]: P) {
    body.push(x, y, z);
    return body.length / 3 - 1;
  }
  function fan(c: P, rim: P[]) {
    const center = point(c);
    const indices = rim.map(point);
    indices.forEach((v, i) => faces.push(center, v, indices[(i + 1) % indices.length]));
  }
  for (const s of sides) {
    fan(
      [s * 0.067, 0, -0.045],
      [
        [0, 0.069, 0.067],
        [0, 0.02, 0.246],
        [0, -0.049, 0.149],
        [0, -0.074, -0.037],
        [0, 0.017, -0.217],
      ],
    );
    fan(
      [s * 0.246, 0.078, 0.018],
      [
        [0, 0, 0.106],
        [s * 0.386, 0.075, 0.126],
        [s * 0.44, 0.065, -0.12],
        [s * 0.126, 0.028, -0.171],
        [0, 0, -0.156],
      ],
    );
    fan(
      [s * 0.509, 0.065, 0.048],
      [
        [s * 0.347, 0.074, 0.118],
        [s * 0.527, 0.061, 0.112],
        [s * 0.719, 0.024, 0.061],
        [s * 0.621, 0.039, 0.029],
        [s * 0.745, 0.021, -0.038],
        [s * 0.617, 0.036, -0.026],
        [s * 0.714, 0.009, -0.132],
        [s * 0.579, 0.021, -0.078],
        [s * 0.639, 0.019, -0.155],
        [s * 0.393, 0.048, -0.12],
      ],
    );
  }
  fan(
    [0, 0, -0.153],
    [
      [-0.048, 0.009, -0.082],
      [-0.118, -0.024, -0.316],
      [0, -0.026, -0.36],
      [0.118, -0.024, -0.316],
      [0.048, 0.009, -0.082],
    ],
  );
  const shape = new InstancedBufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute(body, 3));
  shape.setIndex(faces);
  const random = randomSequence(8191);
  const count = 47;
  const flock = new Float32Array(count * 4);
  for (let i = 0; i < count; i++)
    flock.set([random() - 0.5, random() - 0.5, random() - 0.5, random() * tau], i * 4);
  shape.setAttribute("seed", new InstancedBufferAttribute(flock, 4));
  shape.instanceCount = count;
  const material = new ShaderMaterial({
    side: DoubleSide,
    uniforms: w.lighting.uniforms,
    vertexShader: /*glsl*/ `
      ${air}
      attribute vec4 seed;
      varying vec3 color;
      void main(){
        float t=hour;
        float phi=t*.182+seed.x*.72+.19*sin(seed.w+t*.46)-.88;
        float radius=26.1+seed.z*6.4+1.43*sin(seed.w+t*.31);
        float a=sin(phi), b=cos(phi);
        float k=.41+.58*smoothstep(-.5,.89,sin(seed.w+t*.95));
        float phase=t*(11.67+seed.z*3.1)+seed.w;
        float wing=.23+k*.83*sin(phase);
        float wrist=.34*k*sin(phase-.83)-.132;
        vec3 pos=position;
        float tip=max(0.,abs(pos.x)-.375);
        float arm=min(.375,abs(pos.x));
        pos.x=sign(pos.x)*(arm*cos(wing)+tip*cos(wing+wrist));
        pos.y+=arm*sin(wing)+tip*sin(wing+wrist);
        pos.y+=pos.x*(.168+.11*sin(t*.57+seed.w));
        vec3 course=normalize(vec3(b,0.,a*.63));
        vec3 sky=vec3(0.,1.,0.);
        vec3 start=vec3(a*radius,17.29+seed.y*6.54+1.6*sin(phi*2.+seed.z)+.43*sin(t*1.36+seed.w),10.7-b*.64*radius);
        vec3 p=start+mat3(cross(sky,course),sky,course)*pos*(.76+seed.y*.36);
        color=haze(mix(vec3(.3,.42,.6),vec3(1.5,1.02,.68),dawn)*(.5+.5*tip+.35*max(0.,sin(wing))),p);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /*glsl*/ `
      varying vec3 color;
      void main(){gl_FragColor=vec4(color,1.);}
    `,
  });
  const birds = new Mesh(shape, material);
  birds.frustumCulled = false;
  w.scene.add(birds);
}
