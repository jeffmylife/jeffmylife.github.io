import { floodlights } from "./lighting";

// Rain is generated from the vertex ID. A drop follows the same slanted
// trajectory in world space even when the camera turns or time dilates.
export const rainVertex = `#version 300 es
uniform vec3 eye, right, up, forward;
uniform vec4 lens, effects;
uniform vec4 ball, arcade;
${floodlights}
uniform vec2 texel;
out vec2 uv;
out vec4 light;
flat out float plume;
const vec2 corner[6] = vec2[6](
  vec2(-1.,0.),vec2(1.,0.),vec2(1.,1.),
  vec2(1.,1.),vec2(-1.,1.),vec2(-1.,0.)
);
vec3 random3(uint i) {
  uvec3 x = (i+1u) * uvec3(1597334677u,3812015801u,2798796415u);
  x ^= x >> 16u;
  x *= 2246822519u;
  x ^= x >> 13u;
  return vec3(x) / 4294967296.;
}
void main() {
  uv = corner[gl_VertexID%6];
  int id = gl_VertexID/6;
  vec3 seed = random3(uint(id));
  plume = 0.;
  if(id<4) {
    float side = id%2==0 ? -1. : 1.;
    vec3 a=fixture(side), b=landing(side);
    vec3 edge=cross(a-b,eye-b);
    edge=edge*inversesqrt(max(dot(edge,edge),.00001));
    bool lensGlow=id>1;
    vec3 p=lensGlow ? a+(right*uv.x+up*(uv.y*2.-1.))*1.47
                    : mix(a,b,uv.y)+edge*(.35+uv.y*2.72)*uv.x;
    vec3 d=p-eye;
    vec3 v=vec3(dot(d,right),dot(d,up),dot(d,forward));
    gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z,1.0006252*v.z-.1000313,v.z);
    plume=lensGlow ? -2. : -1.;
    light=vec4(beamTint(side),smoothstep(1.8,6.6,v.z));
    return;
  }
  id-=4;
  if(id<8){
    // Steam curls up from the two cooling banks and the outer grates.
    plume = float(id+1);
    bool intake = id<2;
    float side = (id%2==0 ? 1. : -1.);
    vec3 p = intake ? vec3(6.*side,.61,-14.33)
                    : vec3(8.81*side,1.55,float(id/2-1)*8.-9.);
    p += right*uv.x*(1.4+1.5*uv.y) + vec3(-.89,3.82,0.)*uv.y;
    vec3 d=p-eye;
    vec3 v=vec3(dot(d,right),dot(d,up),dot(d,forward));
    gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z,1.0006252*v.z-.1000313,v.z);
    light=vec4(intake ? vec3(1.,.3,.18) : vec3(.23,.66,.89),smoothstep(1.,5.,v.z)*.58);
    return;
  }
  float h = fract(seed.y-effects.x*(.87+.43*seed.z))*14.;
  float extent = (.13+.28*seed.y)*(1.-.59*effects.y);
  float y = h + extent*uv.y;
  vec3 p = vec3(seed.x*27.-13.9-y*.14, y, seed.z*35.-19.+y*.031);
  vec3 d = p-eye;
  vec3 v = vec3(dot(d,right),dot(d,up),dot(d,forward));
  v.x += uv.x * (.0023 + .94*texel.x*v.z/lens.x);
  gl_Position=vec4(v.xy*lens.xy+lens.zw*v.z,1.0006252*v.z-.1000313,v.z);
  float fade = smoothstep(.37,1.6,v.z)*(1.-smoothstep(12.,28.,v.z));
  float heat = smoothstep(5.,14.,-p.z)*(1.-smoothstep(3.,8.,abs(p.x)));
  float side=p.x<0.?-1.:1.;
  vec2 spot=p.xz-mix(landing(side),fixture(side),clamp(p.y/7.36,0.,1.)).xz;
  vec3 tint=mix(vec3(.49,.76,1.),vec3(1.,.52,.4),heat);
  float lit=1.-smoothstep(.7,3.4,length(spot));
  tint+=vec3(.2,.86,1.)*step(.0001,ball.w)*exp(-0.55*length(p-ball.xyz));
  tint=mix(tint,tint.brg,.34*sin(arcade.x*1.34)*sin(arcade.x*1.34));
  light=vec4(tint+lit*beamTint(side)*.36,fade*(.14+.33*seed.y+.37*lit));
}`;

export const rain = `#version 300 es
precision highp float;
in vec2 uv;
in vec4 light;
flat in float plume;
uniform sampler2D grain;
uniform vec4 effects;
out vec4 color;
void main(){
  if(plume==-2.) {
    vec2 q=vec2(uv.x,uv.y*2.-1.);
    float halo=exp(-dot(q,q)*6.);
    float line=exp(-dot(q,q*vec2(3.,176.)));
    color=vec4(light.rgb,light.a*(.46*halo+.35*line));
    return;
  }
  if(plume==-1.) {
    vec2 q=uv*vec2(.019,.041)+vec2(.00073,-.0023)*effects.x;
    float vapor=texture(grain,q).r*.59+texture(grain,q*2.71).r*.27+texture(grain,q*7.1).r*.14;
    float shape=1.-smoothstep(.14,1.,abs(uv.x));
    float beam=shape*(.15+.69*exp(-uv.y*6.));
    float start=smoothstep(0.,.024,uv.y);
    color=vec4(light.rgb,light.a*beam*start*(.55+.86*vapor));
    return;
  }
  if(plume>0.){
    vec2 q=uv*vec2(.012,.016)+vec2(plume*.074,-effects.x*.0031);
    float vapor=texture(grain,q).r*.53+texture(grain,q*2.87).r*.29+texture(grain,q*6.8).r*.18;
    float mask=exp(-uv.x*uv.x*6.)*(1.-uv.y)*(1.-uv.y);
    color=vec4(light.rgb,light.a*mask*smoothstep(.22,.82,vapor));
    return;
  }
  float weight=(1.-abs(uv.x))*(1.-uv.y*uv.y);
  color=vec4(light.rgb,light.a*weight);
}`;

// A quarter-size highlight pyramid diffuses light from actual visible
// lamps, tracers and cores. The HUD stays crisp on top.
export const screenVertex = `#version 300 es
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
export const bloom = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D scene, highlights;
uniform int passKind;
uniform vec2 texel;
in vec2 uv;
out vec4 color;
// An edge-aligned two-tap filter keeps thin rain streaks and luminous
// lettering sharp while softening high-contrast diagonal silhouettes.
float luma(vec2 offset) {
  return dot(texture(scene, uv+texel*offset).rgb, vec3(.299,.587,.114));
}
vec3 resolveEdges() {
  vec3 pixel=texture(scene,uv).rgb;
  float nw=luma(vec2(-1.,1.)), ne=luma(vec2(1.,1.));
  float sw=luma(vec2(-1.,-1.)), se=luma(vec2(1.,-1.));
  float lo=min(min(nw,ne),min(sw,se)), hi=max(max(nw,ne),max(sw,se));
  vec2 edge=vec2(nw+ne-sw-se, nw+sw-ne-se);
  float len=max(abs(edge.x),abs(edge.y));
  vec2 along=.7*texel*edge/max(len,.04);
  vec3 avg=.5*(texture(scene,uv+along).rgb+texture(scene,uv-along).rgb);
  return mix(pixel,avg,.71*smoothstep(.063,.23,hi-lo));
}
vec3 bright(vec2 sampleAt) {
  vec3 pixel=texture(scene,sampleAt).rgb;
  return pixel*smoothstep(.48,.95,max(max(pixel.r,pixel.g),pixel.b));
}
void main(){
  if(passKind==0){
    vec2 dx=texel*vec2(1.,1.);
    vec2 dy=texel*vec2(1.,-1.);
    color=vec4(.25*(bright(uv+dx)+bright(uv-dx)+bright(uv+dy)+bright(uv-dy)),1.);
  } else {
    vec3 fog=textureLod(highlights,uv,.7).rgb*.17
           +textureLod(highlights,uv,1.8).rgb*.27
           +textureLod(highlights,uv,3.4).rgb*.34
           +textureLod(highlights,uv,4.6).rgb*.29;
    color=vec4(resolveEdges()+fog,1.);
  }
}`;
