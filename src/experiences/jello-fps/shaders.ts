// Camera basis is shared by the room, the reflected scene and the gel.
// passKind: 0 = planar reflection, 1 = world, 2 = first-person instrument.
export const vertex = `#version 300 es
layout(location=0) in vec3 position;
layout(location=1) in vec3 normal;
layout(location=2) in float material;
layout(location=3) in vec3 attributes;
uniform vec3 eye, right, up, forward;
uniform vec4 lens, effects, instrument;
uniform int passKind;
out vec3 pos, norm, data;
flat out float mat;
void main() {
  pos = position;
  norm = normal;
  data = attributes;
  mat = material;
  vec3 p;
  vec4 projection = lens;
  if (passKind == 2) {
    float recoil = effects.z * effects.z;
    float angle = recoil * .085 + instrument.y * .4;
    mat2 tilt = mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
    p = position;
    p.yz = tilt * p.yz;
    norm.yz = tilt * norm.yz;
    p.x += .245 + p.z * .069 + instrument.x;
    p.y += -.228 - p.z * .044 + instrument.y;
    p.z += recoil * .053;
    pos = p;
    p.z = -p.z;
    projection = vec4(min(1.35, 1.51 * lens.x / lens.y), 1.51, 0., 0.);
  } else {
    vec3 relative = pos - eye;
    if (passKind == 0) relative.y = -pos.y - eye.y;
    p = vec3(dot(relative, right), dot(relative, up), dot(relative, forward));
  }
  gl_Position = vec4(p.xy * projection.xy + projection.zw * p.z,
                     1.0006252 * p.z - .1000313, p.z);
}`;

const common = `#version 300 es
precision highp float;
precision highp int;
in vec3 pos, norm, data;
flat in float mat;
uniform vec3 eye, right, up, forward;
uniform vec4 effects, instrument;
uniform vec2 texel;
uniform int passKind;
uniform bool dark;
out vec4 color;
float sat(float x) { return clamp(x, 0., 1.); }
float square(float x) { return x*x; }
float pow5(float x) { return x*x*x*x*x; }
float stroke(float dist, float width) {
  float a = max(fwidth(dist)*.55, .0001);
  return 1. - smoothstep(width-a, width+a, abs(dist));
}
vec3 view() {
  if (passKind == 2) return normalize(-pos);
  vec3 camera = eye;
  if (passKind == 0) camera.y *= -1.;
  return normalize(camera-pos);
}
vec3 grade(vec3 value) {
  vec2 screen = gl_FragCoord.xy * texel - .5;
  float edge = dot(screen, screen);
  value *= 1.02 - edge * (0.24 + .88 * effects.y);
  value = mix(value, value * vec3(.65,1.,1.14) + vec3(.015,.035,.06), effects.y * .6);
  value += vec3(.86,.108,.024) * effects.w * edge * 1.5;
  return value;
}
`;

// The deck is the only horizontal reflector. The mirrored camera feeds
// a lower-resolution texture, disturbed by puddles and expanding rings.
export const room =
  common +
  `
uniform sampler2D reflection, atlas, grain;
const vec3 cyan = vec3(.12,.89,1.);
const vec3 ember = vec3(1.,.19,.049);
const vec3 rose = vec3(1.,.075,.295);
float noise(vec2 p) {
  vec3 q=fract(p.xyx*vec3(.1031,.103,.0973));
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
vec3 smog(vec3 ray) {
  vec3 horizon = dark ? vec3(.054,.113,.173) : vec3(.078,.179,.255);
  vec3 zenith = dark ? vec3(.014,.016,.056) : vec3(.041,.059,.124);
  float bank = exp(-abs(ray.y-.155)*3.46);
  vec3 c=mix(horizon,zenith,smoothstep(.19,.9,abs(ray.y)));
  c += vec3(.064,.27,.32)*bank*smoothstep(.12,.96,ray.x);
  c += vec3(.294,.039,.123)*bank*smoothstep(.02,.93,-ray.x*.88-ray.z*.24);
  return c;
}
vec3 highrise(vec3 N) {
  vec2 coord = abs(N.x)>.5 ? pos.zy : pos.xy;
  float block=noise(floor((pos.xz+N.xz*.02)*abs(N.xz)*9.));
  vec2 p=coord*vec2(1.93+block*.87,1.33+block*.49);
  vec2 f=fract(p);
  vec2 cell=floor(p);
  float row=noise(vec2(block,cell.y));
  float room=noise(cell+block);
  vec2 aa=fwidth(p);
  vec2 tile=1.-smoothstep(vec2(.37,.183)-aa*.45,vec2(.37,.183)+aa*.45,abs(f-.5));
  float windows=tile.x*tile.y * smoothstep(.43,.83,room*.61+row*.45);
  float story=step(.11,fract(p.y*.2));
  float girder=step(.075,fract(p.x*.25));
  vec3 metal=mix(vec3(.023,.036,.06),vec3(.094,.132,.17),block*.61+.22*N.x);
  metal *= .46+.54*story*girder;
  metal += .033*row*(.47+.53*tile.x);
  vec3 tint=mix(vec3(.12,.66,.86),vec3(1.,.48,.29),smoothstep(.64,.97,row+block*.14));
  if(block<.26) tint=vec3(.3,.41,.87);
  if(room>.89) tint=mix(tint,vec3(.85,.93,1.),.44);
  metal += tint*windows*(.17+.63*room)*story*girder;
  metal += cyan*.24*stroke(fract(.119*p.x)-.04,.005)*story*step(.58,block);
  return metal;
}
vec3 roadway(vec2 p, float roughness) {
  vec2 joint = abs(fract((p+vec2(1.25,0.))/2.5+.5)-.5)*2.5;
  float seam = min(joint.x,joint.y);
  float x=abs(p.x);
  float pipe=stroke(x-8.86,.36);
  vec3 base=vec3(.063,.087,.127)*(.72+roughness*.6);
  float grating=stroke(fract(p.y*6.5)-.5,.27);
  base*=1.-pipe*(.45+.54*grating);
  // Narrow inset studs, broken lane dividers and chevrons at the gate.
  float lane=stroke(x-4.95,.025)+stroke(x-8.41,.061);
  float dash=stroke(x-4.83,.046)*step(.45,fract(p.y*.56));
  float arrow=stroke(mod(p.y+1.-x*.56,5.)-.54,.069)*(1.-step(.62,x));
  float scuff=smoothstep(.05,.46,roughness);
  base = mix(base,vec3(.284,.39,.43),scuff*max(arrow,lane));
  base = mix(base,vec3(.83,.28,.065),scuff*dash);
  base *= 1.-.82*stroke(seam,.012);
  base += vec3(.061,.095,.119)*stroke(seam-.024,.006);
  float bolt = length(joint-.061);
  base*=1.-.91*stroke(bolt,.022);
  base+=cyan*(.87*stroke(x-8.21,.027)*step(.86,fract(p.y*.657))+.09*exp(-abs(x-9.58)*2.));
  float gate=p.y-9.5;
  base=mix(base,vec3(.014,.06,.092),stroke(gate,.42));
  base+=cyan*(stroke(gate,.053)+.58*exp(-abs(gate)*3.1)+
    .28*stroke(abs(gate)-.29,.10)*step(.49,fract(p.x*1.53+gate*1.4)));
  return base;
}
vec3 wetFloor(vec3 V) {
  vec2 p=pos.xz;
  float grit=texture(grain,p*.318).r;
  float water=texture(grain,p*.007).r*.7+texture(grain,p*.029).r*.3;
  float puddle=smoothstep(.32,.62,water);
  vec2 cell=p*1.43;
  float seed=noise(floor(cell));
  vec2 delta=fract(cell)-.5+vec2(.57*(seed-.5),.53*(fract(29.*seed)-.5));
  float time=fract(effects.x*(1.1+seed)+seed*68.);
  float r=length(delta);
  float splash=(1.-time)*smoothstep(.018,.077,time)*stroke(r-.28*time,.009);
  splash+=.42*(1.-time)*stroke(r-.28*time+.086,.008);
  float ripple=splash*(1.-smoothstep(6.,17.,length(pos-eye)));
  vec2 bump=vec2(grit-.5,texture(grain,p*vec2(.072,.31)).r-.5);
  bump*=mix(vec2(.018,.058),vec2(.006,.021),puddle);
  vec2 uv=gl_FragCoord.xy * texel+bump+delta*ripple*.11;
  vec2 dy=vec2(0.,.002+.012*(1.-puddle));
  vec3 image=texture(reflection,uv).rgb*.40
            +(texture(reflection,uv+dy).rgb+texture(reflection,uv-dy).rgb)*.21
            +(texture(reflection,uv+dy*2.3).rgb+texture(reflection,uv-dy*2.3).rgb)*.09;
  float gloss=.32+.31*puddle+.35*pow5(1.-abs(V.y));
  vec3 base=roadway(p,grit);
  base+=image*gloss*(.62+grit*.68);
  base+=vec3(.36,.71,.89)*ripple*(.19+.58*puddle);
  base+=ember*exp(-abs(pos.z+14.8)*.71)*.31;
  base+=cyan*.09*exp(-abs(abs(pos.x)-9.78)*1.7);
  vec3 origin=eye+forward*1.7+right*.25;
  vec3 toFloor=pos-origin;
  base+=mix(ember,cyan,instrument.w)*effects.z*effects.z*.67/(1.+dot(toFloor,toFloor));
  return base;
}
vec3 screen(int id) {
  int i=id-30;
  vec2 st=vec2(data.x,1.-data.y);
  vec2 uv=(vec2(i%4,i/4)+st)*.25;
  float ink=texture(atlas,uv).a;
  if(id<40) {
    if(ink<.28) discard;
    if(id==37) return data.y>.69 ? vec3(.88,1.,1.) : (data.x<instrument.z ? cyan : vec3(.12,.23,.28));
    if(id==36) return vec3(.71,.83,.88);
    if(id==30 || id==31) return mix((id==30 ? ember : cyan),vec3(1.),.59);
    if(id==35) return ember*.84;
    return vec3(.37,.56,.63);
  }
  vec3 tint=id==40 ? cyan : id==41 ? rose : id==42 ? vec3(.34,.32,1.) : ember;
  float scan=.95+.05*sin(400.*st.y-11.*effects.x);
  float pulse=exp(-abs(fract(st.y+effects.x*.18)-.5)*21.);
  float bevel=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
  vec3 face=vec3(.017,.026,.054)+tint*(.1+.11*st.y+.13*pulse);
  return face+scan*(tint+.165)*(ink*.96+.43*stroke(bevel-.022,.005));
}
vec3 field(bool exitGate) {
  vec3 tint=exitGate ? cyan : ember;
  vec2 uv=data.xy;
  float d=min(min(uv.x,1.-uv.x)*1.81,1.-uv.y);
  float slats=step(.66,fract(uv.x*77.));
  float stream=fract(uv.y+effects.x*.37+noise(floor(uv.xx*77.)));
  float beam=pow(stream,11.)*slats;
  float slit=stroke(abs(uv.x-.5)-.486,.0026);
  float sweep=exp(-abs(fract(uv.y*.77+effects.x*.25)-.5)*57.);
  return vec3(.024,.014,.048)+tint*(.062+.11*beam+.082*sweep+.94*exp(-max(d,0.)*14.)+slit);
}
void main() {
  int id=int(mat);
  vec3 N=normalize(norm), V=view(), R=reflect(-V,N);
  vec3 fog=smog(-V);
  bool tool=passKind==2;
  if(id==22) {
    vec2 q=V.xz/(.13+abs(V.y));
    float cloud=texture(grain,q*.006+vec2(.00007*effects.x,0.)).r;
    color=vec4(grade(fog*(.78+.52*cloud)),1.);
    return;
  }
  if(id==10) {
    color=vec4(grade(wetFloor(V)),1.);
    return;
  }
  vec3 result;
  if(id==28) result=highrise(N);
  else if(id==29) result=rose*(1.03+.38*sin(4.*effects.x+pos.z));
  else if(id==44) result=mix(vec3(.025,.027,.063),vec3(.93,.34,.07),.69*step(.5,fract(pos.x*1.57-pos.y*1.8)));
  else if(id>=30) result=screen(id);
  else if(id==23 || id==24) result=field(id==24);
  else {
    vec2 coord=abs(N.y)>.65 ? pos.xz : abs(N.x)>.65 ? pos.zy : pos.xy;
    float grit=texture(grain,coord*(tool?7.:.41)).r;
    float marks=texture(grain,coord*vec2(.117,.014)).r;
    vec3 base=vec3(.144,.183,.23);
    vec3 emission=vec3(0.);
    float polished=.21;
    if(id==11){
      vec2 q=abs(fract(coord*vec2(.444,.61))-.5);
      base*=.79+.29*marks+.21*grit-.43*stroke(max(q.x,q.y)-.5,.006);
      polished=.06;
    }
    else if(id==12) { base=vec3(.31,.34,.37); polished=.37; }
    else if(id==13) base=vec3(.097,.17,.254);
    else if(id==14) base=vec3(.092,.122,.161);
    else if(id==15) { base=vec3(.031,.042,.055); polished=.082; }
    else if(id==16) { base=vec3(.75,.183,.054); polished=.45; }
    else if(id==17) base=vec3(.043,.457,.32);
    else if(id==18) base=vec3(.43,.254,.15);
    else if(id==19) emission=vec3(.62,.89,1.);
    else if(id==20) emission=vec3(1.1,.219,.054);
    else if(id==21) emission=cyan;
    else if(id==25) { base=vec3(.114,.16,.215); polished=.46; }
    else if(id==26) { base=vec3(.33,.397,.46); polished=.47; }
    else if(id==27) emission=mix(ember,cyan,instrument.z)*(.82+.27*effects.z);
    vec3 L=normalize(vec3(-.57,1.,-.35));
    float diffuse=sat(dot(N,L));
    float rim=pow5(1.-sat(dot(N,V)));
    float spec=pow(sat(dot(R,L)),64.);
    vec3 light=vec3(.27,.43,.62)+.22*N.y+vec3(.47,.53,.66)*diffuse;
    vec3 strip=mix(rose,cyan,.5+.5*R.x)*smoothstep(.74,.98,cos(R.z*16.+R.y*6.));
    if(tool) {
      light+=.17*vec3(.94,.84,.73);
      light*=1.-.43*smoothstep(-.49,-.16,pos.z);
      light+=vec3(.14,.26,.34)*.38*marks;
      emission+=mix(ember,cyan,instrument.w)*(.074+.43*effects.z)*smoothstep(.47,.81,-pos.z);
      emission+=cyan*exp(-76.*abs(pos.x))*.24;
      strip+=vec3(.19,.28,.38)*smoothstep(.43,.77,R.y);
    } else {
      light*=.49+.51*smoothstep(0.,1.1,pos.y);
      float side=exp(-abs(abs(pos.x)-9.81)*1.59);
      float end=exp(-abs(abs(pos.x)-4.29)*2.4);
      float intake=exp(-abs(pos.z+14.7)*.85);
      float gate=exp(-abs(pos.z-11.78)*.72);
      emission+=(intake*ember+gate*cyan)*(.033+.31*end+.28*exp(-abs(pos.y-4.65)*3.));
      emission+=side*cyan*(.16*exp(-abs(pos.y-.3)*3.6)+.088*exp(-abs(pos.y-2.92)*4.2));
      emission+=cyan*.18*exp(-abs(pos.z-9.5)*5.)*side;
    }
    result=base*(.77+.28*grit+.19*marks)*light*data.z+emission;
    result+=polished*(.36*spec+.18*strip+.17*rim);
  }
  if(!tool) {
    float dist=length(pos-eye);
    float haze=1.-exp(-.021*max(0.,dist-6.));
    result=mix(result,fog,haze*(dark?.81:.96));
    result+=fog*.14*smoothstep(3.,16.,dist);
  }
  color=vec4(grade(result),1.);
}`;

// The live scene behind each body is refracted only in the main pass.
// Embedded air bubbles track rest-space coordinates through deformation.
export const gel =
  common +
  `
uniform sampler2D backdrop;
vec3 hash3(vec3 p) {
  p = fract(p * vec3(.1031,.1030,.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
vec2 bubbles(vec3 p, float scale) {
  vec3 cell = floor(p*scale);
  vec3 seed = hash3(cell);
  vec3 q = fract(p*scale)-.2-.6*seed;
  float r = .042 + seed.y*seed.z*.216;
  float d = length(q)/r;
  float shine = 1.-smoothstep(.22,.71,length(q/r-vec3(-.23,.4,.17)));
  float edge = 1.-smoothstep(.82,1.08,d);
  return vec2(shine+.73*edge*pow(sat(1.-abs(d-.65)),12.),edge);
}
// Cast a refracted ray into an animated core. Its position comes from the
// actual lattice center and the bending ray follows the deformed shell.
uniform vec4 bodies[12];
mat2 spin(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }
vec3 core(vec4 body, vec3 V, vec3 N, vec3 hue, float flash) {
  vec3 origin=(pos-body.xyz)/body.w;
  vec3 dir=refract(-V,N,.855);
  float theta=effects.x*.6+body.x*.24;
  mat2 turn=spin(theta+.49);
  mat2 tilt=spin(.58+.14*sin(theta+.47));
  origin.xz=turn*origin.xz;
  dir.xz=turn*dir.xz;
  origin.xy=tilt*origin.xy;
  dir.xy=tilt*dir.xy;
  float r=.312+.015*sin(theta*5.)+.064*flash;
  vec3 reciprocal=sign(dir)/max(abs(dir),vec3(.00001));
  vec3 near=(-sign(dir)*r-origin)*reciprocal;
  vec3 far=(sign(dir)*r-origin)*reciprocal;
  float t0=max(max(near.x,near.y),near.z);
  float t1=min(min(far.x,far.y),far.z);
  vec3 p=abs(origin+t0*dir)/r;
  float edge=min(min(max(p.x,p.y),max(p.y,p.z)),max(p.x,p.z));
  float d=length(origin-dir*dot(origin,dir));
  float corona=exp(-2.8*d);
  float a=smoothstep(-.04,.06,t1-t0);
  float bars=stroke(edge-.91,.043)+.44*stroke(edge-.73,.019);
  float cycle=1.-smoothstep(.05,.11,abs(edge-fract(theta*.47)));
  float heart=1.-smoothstep(.036,.139,d);
  float sparks=exp(-d*17.);
  vec3 plasma=hue*(corona*.29+sparks*.65)+vec3(1.,.89,.78)*sparks*.35;
  vec3 circuitry=hue*(.08+.17*cycle+.53*bars+.63*heart);
  circuitry+=vec3(.86,.93,1.)*(.26*bars+.42*heart);
  return plasma+a*circuitry;
}
vec3 lightbox(vec3 r) {
  // Long cyan ribbons, distant office windows and the red checkpoint.
  vec2 q=r.xz/max(.15,r.y);
  float ribbon=smoothstep(.91,.97,cos(q.y*6.8+.42));
  float roof=smoothstep(.3,.82,r.y)*(1.-smoothstep(.72,1.38,abs(q.x)));
  float mask=smoothstep(.63,.78,abs(r.x))*(1.-smoothstep(.12,.26,abs(r.y-.18)));
  float windows=mask*smoothstep(.41,.62,cos(r.z*44.))*smoothstep(.18,.41,cos(r.y*72.));
  vec3 sign=mix(vec3(1.,.18,.13),vec3(.16,.76,1.),smoothstep(-.85,.46,r.x));
  float bar=smoothstep(.7,.93,abs(r.x))*(1.-smoothstep(.028,.043,abs(r.y-.42)));
  return vec3(.51,.88,1.)*(.42*roof*ribbon+.72*windows)
        +sign*(.73*bar+.26*mask+.31*smoothstep(.82,.95,-r.z));
}
void main() {
  int id = int(mat)%10;
  if (id==8) {
    vec2 q = (data.xy-.5)*2.;
    float r = dot(q,q);
    float alpha = (.54*exp(-4.7*r)+.34*exp(-2.2*r)) * data.z;
    vec2 d = q-vec2(.15,.16);
    float pool = exp(-dot(d,d)*5.) * smoothstep(-.18,.51,d.y+d.x);
    float caustic = pow(sat(1.-abs(dot(d,d)-.12)),21.)*pool*data.z;
    int tint = int(fract(mat)*10.+.5);
    vec3 dye = tint==1 ? vec3(1.,.063,.049) : tint==2 ? vec3(.03,1.,.56)
             : tint==3 ? vec3(.26,.16,1.) : vec3(.25,1.,1.);
    vec3 shadow = vec3(.026,.041,.056) + dye * (.74*caustic+.3*pool);
    color = vec4(shadow,alpha*(1.-smoothstep(.64,1.,r)));
    return;
  }
  if (id==5 || id==6) {
    float edge = abs(data.x*2.-1.);
    float intensity = exp(-edge*edge*6.);
    vec3 beam = id==5 ? vec3(1.,.45,.1) : vec3(.29,.94,1.);
    color = vec4(beam+.62*pow(intensity,6.),intensity*data.z);
    return;
  }
  if (id==7) {
    color = vec4(1.,.94,.69,1.);
    return;
  }
  vec3 N = normalize(norm);
  vec3 V = view();
  float facing = sat(dot(N,V));
  float edge = 1.-facing;
  vec3 R = reflect(-V,N);
  vec3 glass = lightbox(R);
  float sun = sat(dot(R,normalize(vec3(-.61,1.,-.39))));
  float sheen = .16*pow(sun,23.) + 1.14*pow(sun,324.);
  vec2 nScreen = vec2(dot(N,right),dot(N,up));
  vec2 uv = gl_FragCoord.xy * texel;
  vec2 offset = vec2(texel.x/texel.y,1.)*nScreen*(.053+.089*facing);
  vec3 behind = vec3(.15,.22,.29);
  if (passKind==1) {
    behind = texture(backdrop,uv-offset).rgb;
    behind.r = texture(backdrop,uv-offset*1.06).r;
    behind.b = texture(backdrop,uv-offset*.94).b;
  }
  float flash = fract(mat);
  if (id==4 || id==9) {
    vec3 reflection = vec3(.13,.56,.72) * (.32+.6*abs(N.y)+.24*R.x);
    vec3 ice = mix(behind.bgr,reflection,.62)+glass*.42+sheen;
    ice += vec3(.31,1.,.91) * (.13+.67*edge*edge+.5*flash);
    if (id==4) {
      vec3 bevel = smoothstep(vec3(0.), fwidth(data)*1.25, data);
      float rim = 1.-min(bevel.x,min(bevel.y,bevel.z));
      float facet = dot(data,vec3(.15,.6,.35));
      ice += vec3(.49,.96,1.)*(rim*.55+.31*facet);
      ice += vec3(.18,.37,.5)*smoothstep(.57,.81,cos(R.y*28.+R.x*17.));
    }
    color = vec4(grade(ice),1.);
    return;
  }
  vec3 pigment=id==1 ? vec3(.94,.019,.051) :
               id==2 ? vec3(.006,.82,.596) : vec3(.25,.099,.94);
  vec3 light=id==1 ? vec3(1.,.183,.048) :
             id==2 ? vec3(.017,.94,.866) : vec3(.377,.318,1.);
  vec3 absorption=id==1 ? vec3(.18,2.34,1.93) :
                  id==2 ? vec3(3.1,.52,1.06) : vec3(1.46,2.63,.32);
  float thickness=.22+1.38*pow(facing,.79);
  float key=sat(dot(N,normalize(vec3(-.64,.96,.31))));
  float inner=sat(.52-.37*data.y+.19*data.z);
  float caustic=pow(sat(.49+.49*sin(5.*data.y+2.*R.z+2.4*N.x)),6.);
  float rim=pow(1.-abs(facing-.47),7.);
  vec3 jelly=behind*exp(-absorption*thickness)*.73;
  jelly+=pigment*(.153+.18*key+.073*inner);
  jelly+=light*(inner*.052+.105*caustic+.18*edge*key);
  jelly*=(1.-.47*pow(edge,1.6))*(1.-.59*rim);
  jelly+=light*.19*pow(sat(-N.y+.22),4.)*(.32+.74*caustic);
  int slot=int(mat)/10;
  if(slot>0){
    jelly+=core(bodies[slot-1],V,N,light,flash);
    vec3 q=data-.22*normalize(data)+.071*R;
    vec2 air=bubbles(q,4.51)+bubbles(q*.84+vec3(.4,.8,.5),9.8)*.71;
    jelly*=1.-.64*air.y;
    jelly+=air.x*mix(light,vec3(1.),.59)*.61;
    // A buried, broken wire lattice gives the membranes scale.
    vec3 cell=abs(fract((q+R*.032)*3.7)-.5);
    float seam=min(min(cell.x,cell.y),cell.z);
    jelly+=light*stroke(seam,.009)*smoothstep(.18,.78,sin(q.y*12.+effects.x))*.138;
  } else jelly+=pigment*.39;
  float fresnel=.052+.948*pow5(edge);
  jelly+=glass*(.67+.8*fresnel)+sheen*vec3(.63,.88,1.);
  jelly+=mix(light,vec3(1.),.27)*(.79*fresnel+.47*pow(1.-abs(facing-.18),22.));
  jelly+=flash*(light*.36+vec3(.33,.27,.25))*(.51+.49*facing);
  color=vec4(grade(jelly),1.);
}`;
