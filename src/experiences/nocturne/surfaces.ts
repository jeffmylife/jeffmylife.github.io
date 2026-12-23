import {
  BackSide,
  DoubleSide,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Uniform,
  type Scene,
  type Texture,
} from "three";
import type { Art } from "./art";
import { mirrorLayer, type Lighting } from "./lighting";

// Linear-light colours stay in the HDR target until the final lens pass.
export const air = /*glsl*/ `
  uniform float hour, indoors;
  uniform vec3 mood;
  uniform sampler2D noise;
  const vec3 silver=vec3(.55,.74,1.0);
  const vec3 sun=vec3(.365,.583,-.725);
  const vec3 amber=vec3(1.,.282,.065);
  float square(float a){return a*a;}
  float y709(vec3 c){return dot(c,vec3(.219,.697,.084));}
  vec3 skyColor() {
    vec3 c=mix(vec3(.042,.073,.109),vec3(.026,.093,.137),mood.x);
    c=mix(c,vec3(.197,.054,.027),mood.y);
    return mix(c,vec3(.049,.026,.04),indoors*.66);
  }
  float extinction(float dist){
    return 1.-exp2(-max(0.,dist-3.5)*(.015+.004*indoors));
  }
  vec3 haze(vec3 c, vec3 p) {
    vec3 ray=p-cameraPosition;
    float d=length(ray);
    float nearFloor=1.-smoothstep(-6.,4.,p.y);
    float f=extinction(d);
    vec3 atmosphere=skyColor()*(.62+.35*smoothstep(5.,90.,d));
    float beam=max(0.,dot(ray/max(.01,d),vec3(.412,.346,-.842)));
    atmosphere+=vec3(.084,.092,.11)*pow(beam,7.);
    float mist=smoothstep(6.,54.,d)*nearFloor*.3;
    f=clamp(f+mist,0.,.968);
    f=mix(f,1.,1.-smoothstep(-22.,-3.,p.y));
    return mix(c,atmosphere,f);
  }
`;

const masonryVertex = /*glsl*/ `
  attribute vec3 color,finish;
  varying vec3 p,n,albedo,metal;
  varying vec2 paper;
  void main(){
    mat4 m=modelMatrix;
    #ifdef USE_INSTANCING
      m*=instanceMatrix;
    #endif
    vec4 v=m*vec4(position,1.);
    p=v.xyz;
    mat3 a=mat3(m);
    n=normalize(a*(normal/vec3(dot(a[0],a[0]),dot(a[1],a[1]),dot(a[2],a[2]))));
    albedo=color;
    metal=finish;
    paper=uv;
    gl_Position=projectionMatrix*viewMatrix*v;
  }
`;

const masonryFragment = /*glsl*/ `
  ${air}
  varying vec3 p,n,albedo,metal;
  varying vec2 paper;
  uniform sampler2D brick, paving, relief, stone, shadowDepth, irradiance, reflection;
  uniform mat4 sunProjection, toMirror;
  uniform float waterLevel, reflectionStrength;
  uniform vec3 waves[4];

  float shade(vec3 world,vec3 norm){
    vec3 point=(sunProjection*vec4(world+.046*norm,1.)).xyz*.5+.5;
    if(any(greaterThan(abs(point-.5),vec3(.5))))return 1.;
    vec2 offset=vec2(.00022,.00009);
    vec2 b=offset.yx*vec2(-1.,1.);
    float ref=point.z-.00023;
    vec4 depths=vec4(texture2D(shadowDepth,point.xy+offset).r,texture2D(shadowDepth,point.xy-offset).r,
                      texture2D(shadowDepth,point.xy+b).r,texture2D(shadowDepth,point.xy-b).r);
    return dot(step(vec4(ref),depths),vec4(.25));
  }

  void main(){
    vec3 V=cameraPosition-p;
    float d=max(length(V),.01);
    V/=d;
    vec3 N=normalize(n);
    float f=clamp(metal.x,0.,1.);
    float rough=metal.y;
    vec3 base=albedo;
    float wet=0.;
    vec3 spec=vec3(0.);
    vec2 uv=p.xz*.19;
    float pavement=1.-smoothstep(11.6,12.,length(p.xz));
    vec3 tone=mix(silver,vec3(1.23,.51,.32),mood.y);
    #ifdef FLOOR
      vec4 ripples=texture2D(noise,p.xz*.114);
      vec3 tile=texture2D(paving,uv).rgb;
      float court=pavement*(1.-smoothstep(.12,.6,abs(p.y)));
      vec3 inlay=texture2D(stone,p.xz*vec2(.0415,-.0415)+.5).rgb;
      base=mix(tile,inlay,court);
      base*=vec3(.81,.885,.96)*(.53+.87*ripples.r);
      vec3 grain=texture2D(noise,p.xz*.71).xyz;
      vec2 grad=texture2D(relief,uv*.71).rg-.5;
      float water=1.-smoothstep(7.3,8.9,length(p.xz-vec2(-35.,-11.)));
      wet=mix(.23+.74*smoothstep(.36,.61,ripples.r+.11*grain.r),.93,water);
      vec2 slopes=texture2D(noise,p.xz*.48+hour*vec2(-.018,.013)).gb-.5;
      float cut=1.-smoothstep(8.,37.,d);
      vec2 bump=(ripples.gb-.5)*.039+(grain.gb-.5)*.068+grad*.27;
      bump*=cut*(1.-.83*water);
      bump+=slopes*(.018+.14*water);
      float eddy=0.;
      if(d<10.&&water>.01){
        for(int i=0;i<4;i++){
          float age=hour-waves[i].z;
          vec2 v=p.xz-waves[i].xy;
          float l=length(v), wake=l-age*1.81;
          float envelope=(1.-smoothstep(.073,.46,abs(wake)))*(1.-smoothstep(.18,2.2,age));
          bump+=v/max(.01,l)*sin(35.*wake)*envelope*.084;
          eddy+=envelope*.039;
        }
        float phi=length(p.xz-vec2(-35.,-11.))*7.8-hour*2.5;
        bump+=vec2(sin(phi),cos(phi*.43))*.011;
      }
      bump+=.009*(texture2D(noise,p.xz*1.14+vec2(hour*.015,.083)).gb-.5);
      N=normalize(vec3(bump.x,1.,bump.y));
      base=mix(base,vec3(.009,.043,.066)*(.52+ripples.r)+eddy*silver,water);
      float earth=1.-smoothstep(10.83,12.14,length(p.xz-vec2(35.,-11.)));
      float dirt=grain.r*.72+.28*ripples.r;
      base=mix(base,vec3(.049,.021,.014)*(.19+1.0*dirt)+.22*base,earth);
      wet*=1.-earth*smoothstep(.12,.63,dirt)*.984;
      spec+=vec3(1.,.145,.018)*earth*.19*smoothstep(.66,.84,dirt)*smoothstep(.47,.67,grain.g);
      float F=pow(1.-abs(dot(N,V)),3.);
      vec4 q=toMirror*vec4(p,1.);
      vec2 mirror=q.xy/max(.01,q.w)*.5+.5;
      mirror+=bump*vec2(.21,.46);
      float visible=smoothstep(.0,.05,min(min(mirror.x,1.-mirror.x),min(mirror.y,1.-mirror.y)));
      visible*=reflectionStrength*(1.-smoothstep(.015,.185,abs(p.y-waterLevel)));
      vec3 image=texture2D(reflection,clamp(mirror,vec2(.002),vec2(.998))).rgb;
      spec+=image*(.037+.44*F+.29*water)*wet*visible;
      rough=.47-.26*wet;
      f=.15;
      base*=.63-.26*wet;
    #else
      vec3 an=abs(N);
      uv=(an.y>max(an.x,an.z)?p.xz:vec2(an.z>an.x?p.x:p.z,p.y))*.237;
      vec3 tile=texture2D(brick,uv).rgb;
      vec3 reliefN=texture2D(relief,uv).rgb*2.-1.;
      float stoneWeight=(1.-smoothstep(.3,.7,f))*(1.-step(.15,metal.z));
      float grit=texture2D(noise,p.xz*.26+p.y*.113).r;
      float variation=mix(.51+.92*grit,.095+4.55*y709(tile),stoneWeight);
      reliefN*=.14+.86*stoneWeight;
      #ifdef TIMBER
        vec3 wood=texture2D(noise,vec2(.68*p.x+.74*p.z+.09*p.y,.047*p.y)+.017*grit).rgb;
        variation=(.35+wood.r*wood.r*2.3)*(.62+.59*grit);
        reliefN=vec3(wood.g-.5,0.,wood.b-.5)*1.4;
      #endif
      base*=variation;
      vec3 bump=an.y>max(an.x,an.z)?reliefN.xzy:an.z>an.x?reliefN:reliefN.zyx;
      N=normalize(N+(bump-N*dot(bump,N))*(.15+.51*stoneWeight));
      wet=.22*grit;
    #endif
    vec4 baked=texture2D(irradiance,(p.xz+vec2(64.,70.))/128.);
    vec2 delta=(baked.gb-.5)*16.;
    float height=(p.z<-25.&&abs(p.x)<15.)?3.2:
               p.z<-31.?3.2:p.x<-19.?-.96:p.x>18.?1.6:0.;
    float up=p.y-height;
    float ao=mix(baked.a,1.,smoothstep(.12,2.3,up));
    float visibleSun=shade(p,N);
    float facing=clamp(dot(N,V),0.,1.);
    vec3 H=normalize(sun+V);
    float fresnel=pow(1.-facing,3.);
    float side=clamp(.45+N.y*.42,.06,1.);
    float exponent=mix(183.,9.,rough);
    float down=clamp(dot(N,sun),0.,1.);
    vec3 reflectionVector=reflect(-V,N);
    float edge=pow(max(0.,dot(reflectionVector,normalize(vec3(-.75,.29,.39)))),16.);
    vec3 direct=tone*(.16+.95*visibleSun)*down;
    vec3 ambient=mix(vec3(.081,.073,.082),tone*.36,side);
    ambient*=1.-indoors*.32;
    float moon=pow(max(0.,dot(N,H)),exponent);
    spec+=tone*(.15+f*.88+fresnel*.42)*(.044+.93*visibleSun)*moon;
    spec+=tone*fresnel*(.017+.132*visibleSun+f*.38)*(.39+side);
    spec+=silver*edge*f*.68;
    // Pools of reflected firelight, modulated at the phase of the nearest lamp.
    float phase=p.x+delta.x+1.9*(p.z+delta.y);
    float flicker=1.+.066*sin(7.*hour+phase)+.04*sin(13.4*hour+1.73*phase);
    float strength=6.*square(baked.r)*flicker/(1.+.29*square(up-1.05));
    vec3 L=normalize(vec3(delta.x,1.42-up,delta.y));
    float diffuse=max(0.,dot(N,L));
    direct+=amber*strength*(.33+1.65*diffuse);
    float a=max(0.,dot(N,normalize(V+L)));
    spec+=amber*strength*(1.42+3.*wet)*(.031+.65*f+wet*.2)*pow(a,exponent*.56);
    // The pilgrim carries a hooded lamp below eye level.
    vec3 light=V*d+vec3(.19,-.64,0.);
    float lantern=.82/(.93+dot(light,light));
    direct+=vec3(1.,.52,.256)*lantern*max(0.,dot(normalize(light),N));
    spec+=vec3(1.,.58,.23)*lantern*pow(max(0.,dot(N,normalize(normalize(light)+V))),30.)*(.22+f);
    if(p.z< -24.&&abs(p.x)<11.7){
      float slit=pow(max(0.,cos((p.z+.48*p.x+1.5)*.898)),3.);
      float lancet=slit*smoothstep(.5,8.,abs(p.x))*(1.-smoothstep(5.,16.,up));
      vec3 glass=vec3(.154,.318,1.18)*lancet;
      float r=length((p.xz-vec2(0.,-56.))*vec2(1.1,.91));
      vec3 holy=vec3(2.4,.42,.11)/(1.+.067*r*r);
      direct+=glass+holy;
      spec+=(holy+glass)*(.019+.21*f+wet*.055);
    }
    float verdure=1.-smoothstep(1.,16.,length(p.xz-vec2(-35.,-11.)));
    direct+=vec3(.13,.66,.92)*verdure;
    vec3 c=base*(ambient+direct)*mix(1.,.57,f);
    c+=spec*mix(vec3(1.),.24+albedo,f);
    c*=mix(.17,1.,ao)*smoothstep(-14.,-.12,p.y+3.);
    #ifdef BELL
      c*=.46+.58*max(0.,N.y);
      c+=vec3(.94,.39,.128)*(.072+.044*sin(hour*1.57))*pow(1.-abs(dot(N,V)),3.);
    #endif
    c+=albedo*metal.z*(.95+.13*flicker);
    gl_FragColor=vec4(haze(c,p),1.);
  }
`;

export function masonry(lighting: Lighting, floor = false) {
  const material = new ShaderMaterial({
    uniforms: lighting.uniforms,
    defines: floor ? { FLOOR: 1 } : {},
    vertexShader: masonryVertex,
    fragmentShader: masonryFragment,
  });
  Object.assign(material.defaultAttributeValues, { finish: [0, 0.77, 0] });
  return material;
}

export function painting(
  lighting: Lighting,
  tex: Texture,
  kind: "glass" | "paint" | "cloth" | "relief",
  value = 1,
) {
  return new ShaderMaterial({
    side: DoubleSide,
    defines: { [kind.toUpperCase()]: 1 },
    uniforms: { ...lighting.uniforms, art: new Uniform(tex), power: new Uniform(value) },
    vertexShader: /*glsl*/ `
      varying vec3 p;
      varying vec2 vUv;
      uniform float hour;
      void main(){
        vUv=uv;
        vec4 world=modelMatrix*vec4(position,1.);
        #ifdef CLOTH
          float w=hour*1.45+world.x*1.7+world.z*.44;
          float k=1.-uv.y;
          float wave=.27*sin(w+world.y*2.)+.087*sin(2.64*w+world.y);
          world.z+=k*(wave+.32)+sin(world.x*11.)*.036;
          world.x+=k*k*(.45+.27*sin(.74*w+world.y*.49));
          world.y+=k*k*(.093*sin(1.7*w)+.18);
        #endif
        p=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }
    `,
    fragmentShader: /*glsl*/ `
      ${air}
      uniform sampler2D art, irradiance;
      uniform float power;
      varying vec3 p;
      varying vec2 vUv;
      void main(){
        vec3 c=texture2D(art,vUv).rgb;
        #ifdef GLASS
          c=c*power*(.99+.05*sin(hour*.78));
          c+=vec3(.003,.003,.011);
        #else
          float gradient=texture2D(noise,p.xz*.28+p.y*.092).r;
          vec4 area=texture2D(irradiance,(p.xz+vec2(64.,70.))/128.);
          vec3 lit=silver*(.28+.35*gradient)+amber*(.08+1.65*area.r*area.r);
          #ifdef RELIEF
            float value=y709(c);
            vec3 bump=normalize(vec3(dFdx(value)*5.,dFdy(value)*5.,1.));
            lit*=.37+.82*max(0.,dot(bump,vec3(.33,.73,.62)));
            c*=.48;
          #endif
          #ifdef PAINT
            lit=vec3(1.,.823,.615)*(.8+.42*gradient);
            lit+=vec3(.83,.41,.19)*square(1.-vUv.y);
          #endif
          #ifdef CLOTH
            float edge=.07*texture2D(noise,vec2(vUv.x*1.7,vUv.y*.05)).r;
            if(vUv.y<edge+.039*abs(sin(13.*vUv.x)))discard;
            lit+=vec3(.59,.36,.22)*(.47+.44*sin(vUv.x*23.+.35*sin(hour*1.43+p.y)));
          #endif
          c*=lit*power;
        #endif
        gl_FragColor=vec4(haze(c,p),1.);
      }
    `,
  });
}

export function heavens(scene: Scene, art: Art, lighting: Lighting) {
  const sky = new Mesh(
    new SphereGeometry(1, 42, 22),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { ...lighting.uniforms, north: new Uniform(art.north), south: new Uniform(art.south) },
      vertexShader: /*glsl*/ `
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 v=projectionMatrix*vec4(mat3(viewMatrix)*ray,1.);
        gl_Position=v.xyww;
      }
    `,
      fragmentShader: /*glsl*/ `
      ${air}
      varying vec3 ray;
      uniform sampler2D north,south;
      float stars(vec3 dir,float density){
        vec3 p=dir*density, cell=floor(p);
        float k=fract(dot(fract(cell*vec3(.31219,.72833,.31947)),vec3(132.39,83.21,48.31)));
        vec3 center=.5+.37*sin(vec3(23.,52.,188.)*k);
        vec3 s=fract(p)-center;
        return (1.-smoothstep(.0,.015,dot(s,s)))*step(.72,k)*k;
      }
      void main(){
        vec3 dir=normalize(ray);
        float a=atan(dir.x,-dir.z)+.134;
        a-=6.2831853*floor((a+3.14159265)*.159154943);
        float b=a-sign(a)*3.14159265;
        float h=asin(clamp(dir.y,-1.,1.));
        vec2 uv=vec2(.5+.294*a,.352+h*.924);
        vec2 back=vec2(.5+.294*b,.46+h*.91);
        vec3 c=mix(texture2D(north,uv).rgb,texture2D(south,back).rgb,smoothstep(1.46,1.66,abs(a)));
        float l=y709(c);
        c=mix(c,vec3(l),.33)*vec3(.51,.644,.882);
        float burn=mood.y;
        c=mix(c,vec3(1.45,.226,.103)*l+vec3(1.5,.71,.19)*l*l,burn*.94);
        c+=c*l*.51;
        c*=1.-smoothstep(.44,.69,h);
        c+=vec3(.002,.005,.012);
        c=mix(c,skyColor()*.79,1.-smoothstep(-.16,.026,h));

        // The suspended solar disc can be sighted from every exposed span.
        vec3 axis=normalize(vec3(.464,.371,-1.));
        float gap=length(dir-axis);
        if(gap<.62){
          float angle=atan(dir.y-axis.y,dir.x-axis.x);
          float r=.081, d=gap-r;
          float flare=sin(angle*13.+hour*.25)*cos(angle*24.-hour*.38);
          vec3 hot=mix(vec3(1.13,.776,.482),vec3(1.47,.262,.075),burn);
          c+=hot*(.52*exp(-max(d,0.)*(16.+3.*flare))+.064*exp(-max(d,0.)*5.));
          c=mix(vec3(.002,.004,.008)+.033*c,c,smoothstep(-.00075,.00075,d));
          c+=hot*(.79+.28*flare)*(1.36*exp(-abs(d)*315.)+4.8*exp(-abs(d)*920.));
          c+=hot*pow(max(0.,cos(angle+2.15)),51.)*exp(-abs(d)*114.)*4.26;
        }
        float openSky=smoothstep(.22,.68,h)*smoothstep(.09,.34,gap);
        vec2 vault=dir.xz/max(.1,dir.y+.07);
        vec4 cloud=texture2D(noise,vault*.12+vec2(hour*.0013,0.));
        float veil=.5+.5*sin(10.*dir.y+5.*cloud.r+hour*.086+dir.z);
        vec3 curtain=mix(vec3(.016,.092,.131),vec3(.074,.255,.229),cloud.r)*pow(veil,3.);
        c+=openSky*(curtain*(.115+1.23*mood.x)+silver*.025*cloud.r);
        c+=vec3(.76,.91,1.)*openSky*(stars(dir,66.)+.42*stars(dir,104.));
        gl_FragColor=vec4(c,1.);
      }
    `,
    }),
  );
  sky.frustumCulled = false;
  sky.layers.enable(mirrorLayer);
  sky.renderOrder = 5;
  scene.add(sky);
}
