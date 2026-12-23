import { BackSide, Mesh, ShaderMaterial, SphereGeometry, type Scene } from "three";
import { cloudLight, type Clouds } from "./clouds";
import { mirrorLayer, type Lighting } from "./lighting";
import { air } from "./surfaces";

export function heavens(scene: Scene, clouds: Clouds, lighting: Lighting) {
  const sky = new Mesh(
    new SphereGeometry(1, 42, 22),
    new ShaderMaterial({
      side: BackSide,
      uniforms: { ...lighting.uniforms, ...clouds.uniforms },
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
      ${cloudLight}
      uniform sampler2D layer, wisps;
      // Intersect a curved isobar, so even the near filaments have depth
      // at the horizon and can cross the stars without dragging them.
      vec2 drift(vec3 ray,float altitude,vec2 wind){
        float t=shell(cameraPosition,ray,altitude);
        return cameraPosition.xz+ray.xz*t-wind*hour;
      }
      uniform mat3 viewSky;
      uniform mat4 projectionMatrix;
      float stars(vec3 dir,float density){
        vec3 p=dir*density, cell=floor(p);
        float k=fract(dot(fract(cell*vec3(.31219,.72833,.31947)),vec3(132.39,83.21,48.31)));
        vec3 center=.5+.37*sin(vec3(23.,52.,188.)*k);
        vec3 s=fract(p)-center;
        return (1.-smoothstep(.0,.015,dot(s,s)))*step(.72,k)*k;
      }
      // In the west, a pair of folded curtains of light stand behind
      // the cloud deck. Sweep their length across the magnetic meridian.
      vec3 northLight(vec3 d,float offset){
        float meridian=atan(d.z,-d.x);
        float x=meridian+hour*.016+offset;
        float phase=hour*.11+offset;
        float f=sin(x*3.8+.66*sin(phase));
        float bend=.29*sin(x*5.2-.84*f-phase);
        float u=x+.068*f-.039*sin(x*12.+.31*phase);
        float lift=.555+.115*f+.113*sin(2.*u-.61*phase)+.174*bend;
        vec2 flow=vec2(u*.326+offset,phase*.061);
        vec3 wave=texture2D(wisps,flow).rgb;
        lift+=.129*(wave.r-.5);
        float y=d.y-lift;
        vec3 comb=texture2D(wisps,vec2(3.31*u-.113*y,phase*.13)).rgb;
        float shade=.50+.82*wave.r+.56*(comb.b-.53);
        float r=y-.054*(comb.r-.49);
        float edge=smoothstep(-.067,.012,r);
        float silk=exp(-max(0.,r)*12.5)*edge;
        float pleat=sin(112.*u+12.*comb.g+phase);
        float ripple=.2+.71*comb.r+.08*pleat;
        vec3 green=vec3(.032,.43,.406);
        vec3 violet=vec3(.125,.105,.386);
        vec3 glow=mix(green,violet,smoothstep(.017,.183,y));
        return glow*silk*shade*shade*ripple*(.67+.39*sin(u*8.+phase));
      }
      void main(){
        vec3 dir=normalize(ray);
        float h=max(0.,dir.y);
        float burn=mood.y;
        float rim=pow(1.-h,4.);
        vec3 hazeTint=mix(skyColor()*2.15,vec3(.45,.089,.021),burn);
        vec3 c=vec3(.001,.004,.012)+hazeTint*rim*.61;
        float gap=length(dir-axis);
        if(gap<.96){
          vec3 east=normalize(cross(axis,vec3(0.,1.,0.)));
          vec3 north=cross(east,axis);
          float angle=atan(dot(dir,north),dot(dir,east));
          float r=.081, d=gap-r;
          vec2 limb=vec2(cos(angle),sin(angle));
          vec3 prominences=texture2D(wisps,limb*.46+hour*vec2(-.011,.002)).rgb;
          float flare=dot(prominences,vec3(2.11,.34,.45))-1.35;
          float corona=smoothstep(.018,.45,flare)*smoothstep(-.002,.008,d);
          vec3 hot=mix(vec3(1.17,.726,.372),vec3(1.47,.262,.075),burn);
          float fade=1.-smoothstep(.59,.96,gap);
          c+=hot*fade*(.37*exp(-max(d,0.)*(26.+5.*flare))+.021*exp(-max(d,0.)*6.));
          c+=fade*vec3(.22,.37,.59)*exp(-max(d,0.)*7.6);
          c=mix(vec3(.002,.004,.008)+.033*c,c,smoothstep(-.00075,.00075,d));
          c+=hot*max(.31,.71+.72*flare)*(1.42*exp(-abs(d)*325.)+4.8*exp(-abs(d)*920.));
          c+=hot*corona*(.31+.31*prominences.g)*exp(-abs(d)*58.);
          c+=hot*pow(max(0.,cos(angle+2.15+.29*sin(hour*.073))),51.)*exp(-abs(d)*114.)*4.26;
        }
        float openSky=smoothstep(.06,.49,h)*smoothstep(.09,.34,gap);
        // A distant band of stars stays fixed as the vapour crosses it.
        vec3 ortho=normalize(vec3(.61,.181,-.784));
        vec2 chart=vec2(dot(dir,vec3(.784,0.,.61)),dir.y)+dir.x*vec2(.2,.39);
        vec3 dust=texture2D(wisps,chart*.52).rgb;
        float tail=dot(dir,ortho)+.23*(dust.r-.4);
        float band=exp2(-13.*abs(tail));
        float grains=texture2D(wisps,chart*1.76+dust.rg*.11).r;
        float current=smoothstep(.22,.61,dust.b*.36+.64*grains);
        float west=smoothstep(.05,.68,-dir.x)*(1.-smoothstep(.78,.962,h));
        if(west>.001){
          vec3 bow=northLight(dir,0.)+.71*northLight(dir,3.941);
          c+=bow*west*(.46+1.22*mood.x);
        }
        c+=openSky*(silver*.018*dust.r+
          vec3(.24,.26,.43)*band*current*(.066+.15*dust.g));
        c+=vec3(.76,.91,1.)*openSky*(stars(dir,66.)+.56*stars(dir,104.)+
          (.093+band*.65)*stars(dir,188.));
        vec3 local=viewSky*dir;
        vec2 fieldUV=.5+.5*(projectionMatrix*vec4(local,0.)).xy/max(.01,-local.z);
        vec2 co=drift(dir,middle,prevailing);
        vec4 tide=texture2D(wisps,co*.00142);
        vec4 rip=texture2D(wisps,co*.0044-.087*tide.gb-vec2(.002,-.003)*hour);
        float ridges=(tide.r-.507)+.51*(rip.g-.504)+.41*(tide.b-.47);
        vec4 field=texture2D(layer,fieldUV);
        float phase=max(0.,dot(dir,axis));
        float exposure=pow(phase,6.);
        float body=field.a+(.52+.36*field.a)*ridges;
        float opacity=mix(field.a,smoothstep(-.03,.69,body),.83);
        float front=clamp(field.a*(1.-field.a)*4.,0.,1.);
        float crest=exp(-abs(body-.51)*18.)*front;
        vec3 cold=mix(vec3(.29,.56,1.),vec3(1.61,.32,.116),burn);
        vec3 white=mix(vec3(.61,.81,1.),vec3(1.96,.83,.33),burn);
        vec3 glow=vec3(.008,.016,.039)*(.49*field.a+.16*field.r);
        float scattering=clamp(.73-5.2*ridges,.11,2.)*smoothstep(-.29,.227,body);
        float fine=exp(-abs(body-.48)*4.)*front;
        glow+=(white*(crest*.38+fine*.359)+cold*front*.128)*
            (.048+.74*exposure)*(.29+1.25*field.r);
        glow+=cold*(.079+.30*exposure)*field.r*scattering;
        glow+=white*(.28+.64*pow(phase,3.)+1.5*pow(phase,25.))*field.b*scattering;
        float cloudFade=smoothstep(.0,.115,h);
        c=c*(1.-opacity*cloudFade)+glow*cloudFade;

        // Fast ribbons of vapour in front of the cirrocumulus.
        vec2 lower=drift(dir,123.,vec2(9.6,2.83));
        vec2 lanes=vec2(lower.x*.84,.43*lower.x+lower.y*1.67);
        vec4 lace=texture2D(wisps,lanes*.00157+vec2(.72,.23));
        vec4 under=texture2D(wisps,lanes*.0032+vec2(.41,-.0028*hour)+lace.gb*.123);
        float billow=lace.r+.42*(under.r-.51)+.24*(lace.b-.47)+.17*(tide.a-.47);
        float smoke=smoothstep(.45,.717,billow)*smoothstep(.05,.16,h)*(1.-smoothstep(.56,.87,h));
        float breaks=exp(-abs(billow-.568)*18.);
        float light=(.063+.31*exposure)*(1.-field.a*.68);
        float cover=smoke*(.91-.05*exposure);
        c=mix(c,cold*(.016+light*breaks*.69),cover);
        c+=white*smoke*breaks*light*(.25+1.27*lace.b)*smoothstep(.055,.107,gap);
        float oblique=max(0.,dot(dir,source));
        // The sun's rays through a thin lower shelf converge at the
        // source. Project that fan onto the moving layer in world space.
        vec2 reach=dir.xz-dir.y*axis.xz/axis.y;
        float radius=length(reach);
        vec2 tangent=reach/max(radius,.0001);
        vec2 wind=prevailing*hour;
        vec2 screen=cameraPosition.xz-cameraPosition.y*axis.xz/axis.y-wind*.27;
        float finger=texture2D(wisps,(screen+tangent*121.)*.00641).r;
        float comb=texture2D(wisps,(screen+tangent*84.)*.0141).b;
        float streak=smoothstep(.40,.71,finger*.72+comb*.33);
        float rays=.21*pow(field.g,2.7)+(.026+.19*pow(field.g,2.1))*streak;
        rays*=1.-.55*field.a;
        float dusk=smoothstep(.068,.188,radius)*smoothstep(.08,.162,gap);
        c+=mix(vec3(.34,.61,1.),vec3(1.21,.33,.12),burn)*
           (rays*pow(oblique,6.)*dusk);
        // Light from the city catches on the underside of the lowest bank.
        float glowBand=exp2(-14.*abs(dir.y-.058));
        c+=hazeTint*(.26+1.39*lace.r)*glowBand;
        c=mix(skyColor()*.68,c,smoothstep(-.24,.014,dir.y));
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
