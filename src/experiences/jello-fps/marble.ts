// Camera cradle, lit pinball and the active board's fixtures. The two
// passes share the same clock, reflections and material response.
export const marble = `
vec3 pearl(vec3 V,vec3 N){
  vec3 R=reflect(-V,N);
  float edge=1.-sat(dot(V,N));
  float t=effects.x;
  vec3 key=normalize(vec3(-.54,.86,.29));
  float glint=pow(sat(dot(R,key)),48.);
  float rail=stroke(R.y-.46,.063)*step(.02,R.x+.74);
  float panes=step(.59,fract(R.x*6.4))*step(.44,fract(R.y*5.))*step(.2,R.y);
  float equator=N.y+.46*N.x+.13*sin(t*2.+N.z);
  float band=stroke(equator,.09);
  float seam=stroke(abs(equator)-.156,.012);
  float swirl=sin(5.*equator+6.*N.z+sin(4.*N.x+t)+t);
  vec3 c=mix(vec3(.009,.018,.067),vec3(.015,.62,1.),.16+.28*swirl+.37*edge);
  c+=vec3(.035,.43,.98)*pow(sat(swirl),4.)*.76;
  c=mix(c,vec3(.91,.19,.016)*(.48+.52*N.z),band);
  c+=vec3(.31,.97,1.)*(.97*seam+.68*rail+.26*panes+1.27*pow(edge,3.));
  c+=vec3(.98,.92,.78)*(glint+.16*pow(sat(dot(R,key)),5.));
  return c;
}
`;

export const radiance = `
vec4 energy() {
  float width=abs(2.*data.x-1.);
  vec2 q=2.*data.xy-1.;
  float r=length(q);
  float theta=atan(q.y,q.x);
  float t=effects.x;
  vec3 cold=vec3(.012,.78,1.);
  vec3 hot=vec3(1.,.067,.26);
  vec3 gold=vec3(1.,.41,.036);
  if(mat==169. || mat==173.) {
    float dir=sign(data.z);
    float spin=theta*dir+3.65*log(.04+r)-2.7*t;
    float fold=pow(.5+.5*sin(spin*5.+cos(spin*7.+t)),4.);
    float ripples=pow(.5+.5*sin(44.*r-9.*t+fold*3.),6.);
    float ring=stroke(r-.912,.013)+.43*stroke(r-.81,.005);
    vec3 rgb=mix(hot,cold,step(0.,dir));
    float opacity=(.22*fold+.19*ripples+.063+ring)*(1.-smoothstep(.87,.99,r));
    if(mat==173.) {
      rgb=mix(gold,vec3(1.,.77,.27),fold);
      opacity*=(.79+.4*q.x)*smoothstep(.22,.44,r);
    }
    return vec4(rgb,opacity);
  }
  float fade=smoothstep(.39,1.58,length(eye-pos));
  if(mat==162. || mat==167. || mat==171. || mat==172.) {
    vec3 rgb=mat==171.?hot:mat==172.?gold:cold;
    bool guide=mat==162.||mat==172.;
    float star=exp(-dot(q,q)*6.) + .67*exp(-q.y*q.y*392.)*exp(-q.x*q.x*2.);
    float pointLight=1.-smoothstep(.15,.41,r);
    float strength=guide ? 1.-smoothstep(.49,.97,r) : star+pointLight;
    if(mat==167.) return vec4(cold,(.51*star+.79*stroke(r-.31,.055))*data.z*fade);
    return vec4(rgb+.76*pointLight,strength*data.z*(guide?1.:fade));
  }
  vec3 tint = mat==161. ? hot : mat==163. || mat==166. ? gold :
              mat==164. ? vec3(.52,.16,1.) : mat==165. || mat==170. ? vec3(.01,1.,.63) :
              mat==168. ? vec3(.79,.52,1.) : cold;
  float beam=exp(-width*width*5.3);
  return vec4(tint+vec3(.75,.74,.65)*pow(beam,4.)*.76,beam*data.z*fade);
}
`;
