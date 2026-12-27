import { DoubleSide, ShaderMaterial, Uniform, type Texture } from "three";
import { cloudLight } from "./clouds";
import type { Lighting } from "./lighting";

// Linear-light colours stay in the HDR target until the final lens pass.
export const air = /*glsl*/ `
  uniform float hour, indoors, dawn, joy;
  uniform vec3 mood;
  uniform sampler2D noise;
  const vec3 silver=vec3(.55,.74,1.0);
  const vec3 sun=vec3(.365,.583,-.725);
  const vec3 amber=vec3(1.,.282,.065);
  float square(float a){return a*a;}
  float y709(vec3 c){return dot(c,vec3(.219,.697,.084));}
  vec3 skyColor() {
    vec3 c=mix(vec3(.042,.073,.109),vec3(.026,.093,.137),mood.x);
    c=mix(c,vec3(.115,.074,.108),mood.y);
    c=mix(c,vec3(.036,.034,.058),indoors*.66);
    return mix(c,mix(vec3(.25,.24,.38),vec3(.23,.15,.12),indoors),dawn);
  }
  float extinction(float dist){
    return 1.-exp2(-max(0.,dist-3.5)*(.013+.004*indoors-.0072*dawn));
  }
  vec3 haze(vec3 c, vec3 p) {
    vec3 ray=p-cameraPosition;
    float d=length(ray);
    float nearFloor=1.-smoothstep(-6.,4.,p.y);
    float f=extinction(d);
    vec3 atmosphere=skyColor()*(.62+.35*smoothstep(5.,90.,d));
    float beam=max(0.,dot(ray/max(.01,d),mix(vec3(.412,.346,-.842),vec3(.228,.209,-.951),dawn)));
    atmosphere+=mix(vec3(.084,.092,.11),vec3(1.02,.5,.17),dawn)*pow(beam,mix(7.,4.,dawn));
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
  ${cloudLight}
  varying vec3 p,n,albedo,metal;
  varying vec2 paper;
  uniform sampler2D brick, paving, relief, stone, shadowDepth, irradiance, reflection;
  uniform mat4 sunProjection, toMirror;
  uniform float waterLevel, reflectionStrength;
  uniform vec3 waves[4], sunrise;
  uniform sampler2D trail;
  uniform vec4 ring;
  uniform float lit[8];

  float shade(vec3 world,vec3 norm){
    vec3 point=(sunProjection*vec4(world+.046*norm,1.)).xyz*.5+.5;
    if(any(greaterThan(abs(point-.5),vec3(.5))))return 1.;
    // Weight the four nearest texels, so an edge ramps instead of stepping.
    float ref=point.z-.00023, texel=1./float(textureSize(shadowDepth,0).x);
    vec2 at=point.xy/texel-.5, f=smoothstep(0.,1.,fract(at));
    vec2 q=(floor(at)+.5)*texel;
    vec4 clear=step(vec4(ref),vec4(texture2D(shadowDepth,q).r,texture2D(shadowDepth,q+vec2(texel,0.)).r,
                      texture2D(shadowDepth,q+vec2(0.,texel)).r,texture2D(shadowDepth,q+texel).r));
    return mix(mix(clear.x,clear.y,f.x),mix(clear.z,clear.w,f.x),f.y);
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
    vec3 tone=mix(silver,vec3(1.14,.79,.67),mood.y);
    tone=mix(tone,vec3(1.95,1.16,.66),dawn);
    vec4 woken=texture2D(trail,(p.xz+vec2(64.,70.))/128.);
    float wave=exp(-abs(length(p.xz-ring.xy)-ring.z)*1.15)*ring.w;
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
      base=mix(base,vec3(.038,.034,.021)*(.19+1.0*dirt)+.16*base,earth);
      wet*=1.-earth*smoothstep(.12,.63,dirt)*.984;
      // Moss follows the joints between the stones. The light of a recent
      // footstep runs along the same cracks before it fades.
      float grown=smoothstep(.2,.8,woken.r+.5*(grain.r-.5)+.34*(ripples.r-.5))*(1.-water)*(1.-earth);
      float joint=1.-smoothstep(.008,.05,y709(tile));
      base=mix(base,vec3(.021,.062,.034)*(.6+grain.g),grown*(.2+.62*joint));
      wet*=1.-.45*grown;
      float vein=1.-smoothstep(.0,.055,abs(grain.b-.5)+.21*abs(ripples.g-.5));
      vec3 pale_=mix(vec3(.26,.8,1.08),vec3(1.2,.74,.32),clamp(mood.y+mood.z+dawn,0.,1.));
      spec+=pale_*woken.g*woken.g*(.022+.37*joint*(.35+grain.g)+.3*vein)*(1.-.6*dawn);
      spec+=vec3(1.3,.86,.42)*wave*(.05+.34*joint+.32*vein);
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
    float visibleSun=shade(p,N)*(.48+1.47*cloudsAbove(p));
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
    ambient+=dawn*mix(vec3(.13,.12,.21),vec3(.36,.33,.43),side)*(1.-.35*indoors);
    float morning=max(0.,dot(N,normalize(sunrise+vec3(0.,.22,0.))));
    ambient+=dawn*vec3(1.75,.86,.34)*morning*(1.-.7*indoors);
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
      vec3 holy=mix(vec3(.62,.44,.42),vec3(3.1,1.85,.84),max(lit[5],dawn))/(1.+.067*r*r);
      glass*=mix(.42,1.15,lit[4]);
      glass=mix(glass,vec3(1.9,1.12,.6)*lancet,dawn);
      direct+=glass+holy;
      spec+=(holy+glass)*(.019+.21*f+wet*.055);
    }
    float verdure=1.-smoothstep(1.,16.,length(p.xz-vec2(-35.,-11.)));
    direct+=vec3(.13,.66,.92)*verdure*mix(.3,.86,lit[2])*(1.-.7*dawn);
    direct+=vec3(1.55,.93,.44)*woken.b*woken.b*2.1/(1.+.2*square(max(0.,up-1.6)));
    direct+=vec3(1.2,.86,.5)*wave*.42*(1.-smoothstep(0.,7.,up));
    vec3 c=base*(ambient+direct)*mix(1.,.57,f);
    c+=spec*mix(vec3(1.),.24+albedo,f);
    c*=mix(.17,1.,ao)*smoothstep(-14.,-.12,p.y+3.);
    #ifdef BELL
      c*=.46+.58*max(0.,N.y);
      c+=vec3(1.1,.71,.32)*(.05+.5*lit[6]+.044*sin(hour*1.57))*pow(1.-abs(dot(N,V)),3.);
      c+=base*vec3(1.5,.96,.44)*lit[6]*.42*(.3+.7*max(0.,-N.y));
    #endif
    float life=1.;
    #ifdef TIMBER
      life=mix(.2,1.25,lit[2])*(1.-.4*dawn);
      c+=albedo*vec3(.3,.62,.86)*lit[2]*.085*variation;
    #endif
    c+=albedo*metal.z*(.95+.13*flicker)*life;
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
      uniform float power, lit[8];
      varying vec3 p;
      varying vec2 vUv;
      void main(){
        vec3 c=texture2D(art,vUv).rgb;
        #ifdef GLASS
          float nave=smoothstep(-24.,-26.,p.z);
          float woke=mix(joy,mix(lit[4],lit[5],smoothstep(-58.,-60.5,p.z)*(1.-smoothstep(5.4,6.,abs(p.x)))),nave);
          c*=power*mix(.5,1.22,max(woke,dawn))*(.99+.05*sin(hour*.78));
          // Light travels up through the leaded panes as they wake.
          c+=c*1.1*exp(-abs(p.y-4.-woke*22.)*.5)*woke*(1.-woke)*4.;
          c*=1.+vec3(1.1,.66,.3)*dawn;
          c+=vec3(.003,.003,.011);
        #else
          float gradient=texture2D(noise,p.xz*.28+p.y*.092).r;
          vec4 area=texture2D(irradiance,(p.xz+vec2(64.,70.))/128.);
          vec3 illum=silver*(.28+.35*gradient)+amber*(.08+1.65*area.r*area.r)+dawn*vec3(.85,.55,.38);
          #ifdef RELIEF
            float value=y709(c);
            vec3 bump=normalize(vec3(dFdx(value)*5.,dFdy(value)*5.,1.));
            illum*=.37+.82*max(0.,dot(bump,vec3(.33,.73,.62)));
            c*=.48;
          #endif
          #ifdef PAINT
            float woke=lit[3];
            illum=vec3(1.,.87,.72)*(.42+.3*gradient)*mix(.75,1.14,woke);
            illum+=vec3(.83,.5,.27)*square(1.-vUv.y);
            // The gold leaf catches first, then the constellations stir.
            float leaf=smoothstep(.1,.34,c.r-c.b)*smoothstep(.12,.5,c.g);
            float twinkle=texture2D(noise,vUv*vec2(9.,4.)+hour*vec2(.021,.013)).r;
            float glint=pow(twinkle,5.)*9.;
            float sweep=exp(-abs(vUv.x*1.2-.1-woke*1.35)*9.)*woke*(1.-woke)*4.;
            illum+=vec3(1.7,1.16,.56)*leaf*(woke*(.36+.95*glint)+sweep*2.);
            illum+=vec3(.12,.3,.62)*woke*(.35+.65*sin(vUv.x*8.-hour*.4+gradient*4.))*step(.0,c.b-c.r);
          #endif
          #ifdef CLOTH
            float edge=.07*texture2D(noise,vec2(vUv.x*1.7,vUv.y*.05)).r;
            if(vUv.y<edge+.039*abs(sin(13.*vUv.x)))discard;
            illum+=vec3(.5,.47,.4)*(.47+.44*sin(vUv.x*23.+.35*sin(hour*1.43+p.y)));
          #endif
          c*=illum*power;
        #endif
        gl_FragColor=vec4(haze(c,p),1.);
      }
    `,
  });
}
