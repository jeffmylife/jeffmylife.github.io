import { cloudLight } from "./clouds";

// Integrate in world space against the same moon shadow and light maps
// used for the stone. Only a small texture is marched. Geometry depth
// terminates each ray, so pillars can cut through the moving haze.
export const scattering = /*glsl*/ `
  ${cloudLight}
  varying vec2 st;
  uniform sampler2D depth,noise,shadowDepth,irradiance;
  uniform mat4 inverseClip, cameraWorld, sunProjection;
  uniform vec3 mood;
  uniform float hour, indoors;
  float sq(float v){return v*v;}
  void main(){
    float z=texture2D(depth,st).x;
    vec4 view=inverseClip*vec4(st*2.-1.,z*2.-1.,1.);
    vec3 ray=mat3(cameraWorld)*view.xyz/view.w;
    float span=min(78.,length(ray));
    ray=normalize(ray);
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    vec3 origin=cameraWorld[3].xyz;
    vec3 sun=normalize(vec3(.44,.417,-1.));
    float phase=pow(max(0.,dot(ray,sun)),21.);
    vec3 cold=mix(vec3(.065,.103,.162),vec3(.078,.226,.252),mood.x);
    cold=mix(cold,vec3(.246,.048,.024),mood.y);
    vec3 beam=mix(vec3(.382,.508,.658),vec3(.828,.218,.101),mood.y);
    vec3 sum=vec3(0.);
    float through=1.;
    float stepSize=span/14.;
    for(int j=0;j<14;j++){
      float d=(float(j)+dither)*stepSize;
      vec3 p=origin+ray*d;
      vec3 shadow=(sunProjection*vec4(p,1.)).xyz*.5+.5;
      float sunlit=step(shadow.z-.0001,textureLod(shadowDepth,shadow.xy,0.).r)*(.41+1.91*cloudsAbove(p));
      vec2 uv=p.xz*.041+vec2(p.y*.008-.012*hour,.016*p.y+.0031*hour);
      float cloud=textureLod(noise,uv,.75).r;
      float wisps=textureLod(noise,uv*2.72+vec2(-.003*hour,.038*p.y),1.).r;
      cloud=smoothstep(.194,.81,.61*cloud+.49*wisps);
      float church=smoothstep(24.,27.,-p.z)*(1.-smoothstep(10.,12.,abs(p.x)));
      float level= p.z<-30.?3.2:p.x<-20.?-.96:p.x>20.?1.6:0.;
      float y=p.y-level;
      float bank=exp2(-1.17*abs(y-.48))*.024+.027*(1.-smoothstep(-9.,-1.,p.y));
      float volume=(.0037+bank*cloud)*(.28+cloud);
      vec3 light=cold*.54;
      light+=beam*(.095+.74*phase)*sunlit*(.41+cloud)*(1.-.73*church);
      vec4 map=textureLod(irradiance,(p.xz+vec2(64.,70.))/128.,0.);
      light+=vec3(1.,.225,.034)*1.41*sq(map.r)*exp2(-.59*abs(y-1.34));
      if(church>.05){
        // Rose and side windows cut the incense into individual shafts.
        float u=p.z-.32*p.x-.42*y;
        float band=sq(sq(.5+.5*cos((u-.56)*.898)));
        float gap=(1.-smoothstep(0.,3.,abs(abs(p.x)-7.7+y*.37)));
        float radial=length(vec2(p.x+.22*(p.z+58.),y-10.+(p.z+59.)*.4));
        float apse=1.-smoothstep(3.,6.,radial);
        float x=atan(y-10.+(p.z+59.)*.4,p.x+.22*(p.z+58.));
        float flutes=.36+.64*sq(.5+.5*cos(x*12.));
        light+=vec3(.183,.255,.871)*(1.66*gap*band+.24)*church;
        light+=vec3(1.47,.52,.164)*apse*flutes*church;
      }
      float opacity=clamp(stepSize*volume,0.,.58)*smoothstep(.36,2.9,d);
      sum+=through*light*opacity;
      through*=1.-opacity;
    }
    float umbra=smoothstep(.071,.233,length(ray-normalize(vec3(.464,.371,-1.))));
    sum*=mix(.084,1.,umbra+indoors*(1.-umbra));
    gl_FragColor=vec4(sum,1.-through);
  }
`;
