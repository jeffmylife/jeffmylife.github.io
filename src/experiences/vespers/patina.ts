import { Mesh, MeshStandardMaterial, type Group, type Texture, type Uniform } from "three";
import type { Role } from "./armour";

type Finish = Role | "bone" | "burden" | "poleaxe";

// Evaluate pitting and inlaid metal in the bind pose. With meshopt's
// quantized vertex buffers the decompression scale is on the mesh itself.
// Undo it here once per vertex so the engraving never swims over the skin.
export function patina(group: Group, kind: Finish, grain: Texture, heat: Pick<Uniform<number>, "value">) {
  group.traverse((node) => {
    if (!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial)) return;
    const mat = node.material;
    mat.customProgramCacheKey = () => "patina-" + kind;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.restScale = { value: node.scale };
      shader.uniforms.restOrigin = { value: node.position };
      shader.uniforms.speckle = { value: grain };
      shader.uniforms.ardor = heat;
      shader.vertexShader =
        "varying vec3 localPoint; uniform vec3 restOrigin,restScale;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          `
        #include <begin_vertex>
        localPoint=restOrigin+position*restScale;
      `,
        );
      shader.fragmentShader =
        "#define FINISH_" +
        kind.toUpperCase() +
        "\nvarying vec3 localPoint; uniform sampler2D speckle; uniform float ardor;\n" +
        shader.fragmentShader
          .replace(
            "#include <roughnessmap_fragment>",
            `
          #include <roughnessmap_fragment>
          vec3 p=localPoint;
          vec2 texel=(p.xy+p.z*vec2(.52,-.8))*.033;
          vec3 wear=texture2D(speckle,texel).rgb;
          float highlights=smoothstep(.53,.83,wear.g);
          float stain=texture2D(speckle,texel*.19).r;
          float age=clamp(.55+.65*wear.r+.26*stain,.36,1.18);
          diffuseColor.rgb*=age;
          roughnessFactor=clamp(roughnessFactor+.10*(wear.g-.48),.29,.83);
          #if defined(FINISH_BONE)
            float crown=smoothstep(-21.,6.,p.y);
            float bridge=1.-smoothstep(2.2,10.7,abs(p.x));
            vec2 location=p.xy+vec2(.11,.04)*sin(vec2(1.6,3.9)*p.yx);
            float fissure=abs(location.x+.24*sin(location.y*1.63)+.086*sin(location.y*4.7));
            float dark=1.-smoothstep(.024,.113+.03*sin(p.y*.8),fissure);
            float etch=1.-smoothstep(.03,.16,abs(fissure-.47));
            float pigment=step(-18.,p.y)*smoothstep(18.,19.2,p.z);
            diffuseColor.rgb*=.83+.41*crown+.24*bridge;
            diffuseColor.rgb*=mix(vec3(.54,.49,.42),vec3(1.04,1.,.91),smoothstep(.15,.66,stain));
            diffuseColor.rgb*=1.-pigment*(.78*dark+.39*etch);
            roughnessFactor=clamp(.57+.42*wear.g,.44,.95);
          #elif defined(FINISH_BURDEN)
            float blade=smoothstep(28.,36.,p.y);
            float width=8.05*(1.-.988*smoothstep(111.,128.,p.y));
            float bevel=smoothstep(.54,.94,abs(p.x)/max(.02,width));
            float groove=1.-smoothstep(.12,.46,abs(abs(p.x)-1.42));
            float flute=groove*(1.-smoothstep(88.,106.,p.y));
            vec3 forged=mix(vec3(.153,.183,.211),vec3(.87,.907,.97),bevel);
            forged*=.64+wear.r*.4+stain*.38;
            forged=mix(forged,vec3(.51,.244,.061),flute);
            diffuseColor.rgb=mix(diffuseColor.rgb,forged,blade*.89);
            roughnessFactor=mix(roughnessFactor,.45-.17*bevel+(wear.r-.5)*.26,blade);
          #elif defined(FINISH_POLEAXE)
            float blade=smoothstep(170.,207.,p.y);
            float copper=smoothstep(.025,.067,diffuseColor.b-diffuseColor.r);
            diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.062,.014),copper);
            diffuseColor.rgb+=blade*vec3(.037,.033,.021);
          #elif defined(FINISH_SAINT)
            diffuseColor.rgb*=vec3(1.4,1.31,1.16);
            roughnessFactor=max(.29,roughnessFactor);
          #elif defined(FINISH_MAGE)
            diffuseColor.rgb*=vec3(1.4,1.47,1.23);
          #else
            diffuseColor.rgb=diffuseColor.rgb*1.37+vec3(.013,.016,.023);
          #endif
        `,
          )
          .replace(
            "#include <normal_fragment_maps>",
            `
          #include <normal_fragment_maps>
          normal=normalize(normal+vec3(.077,.072,.06)*(wear-.51));
        `,
          )
          .replace(
            "#include <opaque_fragment>",
            `
          vec3 dir=normalize(vViewPosition);
          float NdotV=clamp(dot(normal,dir),0.,1.);
          float rim=pow(1.-NdotV,3.);
          float lighter=smoothstep(-.69,.69,normal.y);
          vec3 back=mix(vec3(.90,.46,.19),vec3(.47,.77,1.),smoothstep(-.5,.5,normal.x));
          vec3 shine=back*(.045+lighter*.65)*(.25+wear.b);
          #if defined(FINISH_BONE)
            outgoingLight+=diffuseColor.rgb*vec3(.19,.21,.21)*(.4+.6*lighter);
            outgoingLight+=shine*rim*.32;
          #elif defined(FINISH_BURDEN)
            float line=smoothstep(.7,.89,bevel);
            vec3 glow=mix(vec3(.049,.079,.112),vec3(.91,1.,1.37),line);
            outgoingLight+=blade*(.19*glow+vec3(1.,.26,.024)*max(0.,ardor-1.)*(flute*.8+line*.62));
            outgoingLight+=shine*rim*.88;
          #elif defined(FINISH_POLEAXE)
            outgoingLight+=shine*rim*.47;
            outgoingLight+=vec3(1.,.062,.009)*copper*(.31+.88*max(0.,ardor-1.));
          #else
            outgoingLight+=shine*rim*.48;
            outgoingLight+=diffuseColor.rgb*(.115+.24*lighter);
          #endif
          #include <opaque_fragment>
        `,
          );
    };
  });
}
