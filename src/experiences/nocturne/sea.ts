import { BufferGeometry, Float32BufferAttribute, Mesh, ShaderMaterial } from "three";
import { tau } from "../vespers/forge";
import { cloudLight } from "./clouds";
import { mirrorLayer } from "./lighting";
import { air } from "./surfaces";
import type { Workshop } from "./workshop";

// The ruins stand in an ocean of low cloud. Rings grow with distance, so
// a few thousand vertices reach past the last roofs to the horizon.
export function cloudSea(w: Workshop) {
  const rings = 74,
    spokes = 150;
  const xyz: number[] = [],
    faces: number[] = [];
  for (let j = 0; j <= rings; j++) {
    const r = 3 + 1150 * (j / rings) ** 2.7;
    for (let i = 0; i <= spokes; i++) {
      const a = (tau * (i + (j % 2) * 0.5)) / spokes;
      xyz.push(r * Math.sin(a), 0, r * Math.cos(a) - 18);
      if (!j || !i) continue;
      const k = xyz.length / 3 - 1,
        b = k - spokes - 1;
      faces.push(k, b, k - 1, k - 1, b, b - 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(xyz, 3));
  geometry.setIndex(faces);
  const swell = /*glsl*/ `
    precision highp sampler3D;
    uniform sampler3D billows;
    // Heaped, rounded cloud. Large heads carry smaller ones, and the third
    // coordinate turns them over slowly as they drift.
    float tide(vec2 p,float fine){
      vec2 drift=hour*vec2(.78,.26);
      float a=textureLod(billows,vec3((p-drift)*.0031,.17+hour*.0011),0.).g;
      vec4 b=textureLod(billows,vec3((p-drift*1.4)*.0107,.6-hour*.0023),0.);
      float h=smoothstep(.34,.82,a)*.66+smoothstep(.3,.86,b.g)*.34;
      if(fine>.0)h+=(textureLod(billows,vec3((p-drift*1.9)*.031,.3+hour*.004),0.).b-.55)*.17*fine;
      return h;
    }
  `;
  const sea = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: w.lighting.uniforms,
      vertexShader: /*glsl*/ `
        ${air}
        ${swell}
        varying vec3 p;
        void main(){
          p=position;
          float reach=smoothstep(45.,230.,length(p.xz+vec2(0.,18.)));
          float last=1.-smoothstep(190.,330.,length(p.xz));
          p.y=-15.+mix(7.,17.,reach)*(tide(p.xz,0.)-.1*reach)*(.25+.75*last);
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader: /*glsl*/ `
        ${air}
        ${cloudLight}
        ${swell}
        uniform vec3 sunrise;
        varying vec3 p;
        void main(){
          vec3 ray=p-cameraPosition;
          float d=length(ray);
          ray/=d;
          float reach=smoothstep(45.,230.,length(p.xz+vec2(0.,18.)));
          float near=1.-smoothstep(120.,420.,d);
          float e=mix(6.,1.6,near);
          float h=tide(p.xz,near);
          vec2 slope=vec2(tide(p.xz+vec2(e,0.),near)-h,tide(p.xz+vec2(0.,e),near)-h)/e;
          vec3 N=normalize(vec3(-slope.x*mix(13.,26.,reach),1.,-slope.y*mix(13.,26.,reach)));
          vec3 L=normalize(mix(source,sunrise+vec3(0.,.1,0.),dawn));
          float facing=dot(N,L);
          float light=smoothstep(-.1,.8,facing);
          float crest=smoothstep(.34,.82,h);
          // Thin crests glow when the light is behind them.
          float through=pow(max(0.,dot(ray,L)),5.)*crest;
          float shadow=.45+.75*cloudsAbove(p);
          vec3 night=mix(vec3(.012,.022,.04),vec3(.13,.19,.28)*shadow,light*(.35+.65*crest));
          night+=vec3(.25,.34,.46)*through*shadow*.7;
          vec3 day=mix(vec3(.13,.15,.36),vec3(1.5,.86,.62),light*(.22+.78*crest));
          day+=vec3(1.7,.82,.32)*through*.9;
          vec3 c=mix(night,day,dawn);
          float far=smoothstep(60.,305.,d);
          far*=far*(2.-far);
          vec3 rim=skyColor()*mix(.68,1.1,dawn);
          rim+=dawn*vec3(1.2,.55,.2)*pow(max(0.,dot(ray,normalize(vec3(sunrise.x,0.,sunrise.z)))),5.);
          c=mix(c,rim,far);
          gl_FragColor=vec4(c,1.);
        }
      `,
    }),
  );
  sea.frustumCulled = false;
  sea.layers.enable(mirrorLayer);
  sea.renderOrder = 4;
  w.scene.add(sea);
}
