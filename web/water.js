import * as T from 'three';
import { optics, skyLight, waterHaze } from './light-field.js';

// Swell is visual only. The mean plane remains the simulation's vertical datum.
export function createOcean(coast,mirror){
  const near=Array.from({length:129},(_,i)=>-256+i*4);
  const far=[350,500,700,1000,1400,2000,3000,4500,6500,10000,16000,26000,40000];
  const axis=[...far.map(x=>-x).reverse(),...near,...far],n=axis.length,positions=[],indices=[];
  for(const z of axis)for(const x of axis)positions.push(x,0,z);
  for(let r=0;r<n-1;r++)for(let c=0;c<n-1;c++){
    const a=r*n+c;indices.push(a,a+n,a+1,a+n,a+n+1,a+1);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setIndex(indices);
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,fog:true,
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...optics,...mirror,
      coastEnabled:{value:coast?1:0},ship:{value:new T.Vector3()},beam:{value:14},loa:{value:45}},
    vertexShader:`
    #include <fog_pars_vertex>
    uniform float marineTime;
    varying vec3 p;
    void main(){
      p=position;
      float fade=1.-smoothstep(160.,350.,length(p.xz));
      p.y=fade*(.12*sin(dot(p.xz,vec2(.075,.04))-marineTime*.9)
            +.075*sin(dot(p.xz,vec2(-.045,.11))-marineTime*.7)
            +.055*sin(dot(p.xz,vec2(.25,-.12))-marineTime*1.27));
      vec4 mvPosition=modelViewMatrix*vec4(p,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
    fragmentShader:`
    #include <fog_pars_fragment>
    ${skyLight}
    ${waterHaze}
    uniform sampler2D mirrorMap;
    uniform mat4 mirrorVP;
    uniform float marineTime,coastEnabled,beam,loa;
    uniform vec3 ship;
    varying vec3 p;
    void main(){
      float t=marineTime;
      vec3 view=normalize(cameraPosition-p);
      float dist=length(cameraPosition-p);
      mat2 rot=mat2(.8,.6,-.6,.8);
      vec2 uv=rot*p.xz;
      vec4 waves=texture2D(fieldMap,uv*vec2(.0037,.0061)-vec2(.001,.005)*t);
      vec4 chop=texture2D(fieldMap,p.xz*vec2(.014,.029)+vec2(.009,-.013)*t+.13*waves.rg);
      vec4 ripples=texture2D(fieldMap,uv*.108-vec2(.022,.031)*t+.12*chop.rg);
      vec4 offshore=texture2D(fieldMap,p.xz*vec2(.00055,.0012)-t*.0007);
      vec2 slope=(waves.rg-.5)*rot*.32+(chop.rg-.5)*.25+(ripples.rg-.5)*.2*rot+(offshore.rg-.5)*.12;
      vec3 normal=normalize(vec3(slope.x,1.,slope.y));
      float nv=clamp(abs(dot(normal,view)),.02,1.);
      float fresnel=.025+.945*pow(1.-nv,4.5);
      vec3 reflected=reflect(-view,normal);
      float underwater=1.-smoothstep(-.25,.25,cameraPosition.y);
      vec3 surface;
      float alpha;
      if(cameraPosition.y>-.25){
        vec3 sky=daylight(reflected);
        vec4 mp=mirrorVP*vec4(p.x,0.,p.z,1.);
        vec2 tc=.5+.5*mp.xy/max(.001,mp.w);
        tc+=slope*vec2(.045,.18)*mix(.38,1.,smoothstep(0.,.38,nv));
        float edge=smoothstep(.0,.04,min(min(tc.x,1.-tc.x),min(tc.y,1.-tc.y)));
        vec4 m=texture2D(mirrorMap,tc);
        float coverage=m.a*edge*smoothstep(.25,.8,cameraPosition.y);
        vec3 light=mix(sky*vec3(.48,.63,.78),m.rgb,coverage);
        float shore=3000.+45.*sin(-p.z/280.)+20.*sin(-p.z/95.)-4.-p.x;
        float shoal=coastEnabled*(1.-smoothstep(0.,140.,shore));
        float variation=.52*offshore.b+.34*waves.b+.14*chop.b;
        vec3 sea=mix(vec3(.003,.042,.089),vec3(.008,.163,.171),variation);
        sea=mix(sea,vec3(.024,.25,.223),shoal*.75);
        float spec=pow(max(dot(lightDir,reflected),0.),440.);
        surface=mix(sea,light,clamp(fresnel*.43+.045+coverage*.26,0.,1.));
        surface+=vec3(1.,.92,.75)*spec*(1.-coverage)*1.9;
        // Only a small wash at the waterline of the stationary hull and piles.
        vec2 localPos=(p.xz-ship.xz)/vec2(beam,loa);
        float bow=clamp((-localPos.y-.25)/.284,0.,1.);
        vec2 q=abs(localPos+vec2(0.,.03333))*vec2(beam,loa)-vec2(beam*.5*(1.-bow*bow*bow),.5*loa)+vec2(.8);
        float hull=length(max(q,vec2(0.)))+min(max(q.x,q.y),0.)-.8;
        float pile=length(p.xz)-3.;
        float wash=1.-smoothstep(0.,1.3,min(abs(hull),abs(pile)));
        float foam=wash*smoothstep(.43,.8,chop.a*.42+ripples.a*.58);
        float breakup=texture2D(fieldMap,p.xz*.007+vec2(.02*t,0.)).a;
        float breaker=.5+.5*sin(shore*1.12+t*.9+chop.b*3.+waves.b*4.+breakup*5.);
        float surf=abs(shore+2.5*(waves.b-.5)+1.3*(chop.b-.5));
        foam+=coastEnabled*(1.-smoothstep(1.,12.,surf))*smoothstep(.19,.93,breaker)*(.07+.62*chop.a)*(.4+.8*breakup);
        surface=mix(surface,vec3(.68,.82,.80),clamp(foam*.63,0.,1.));
        float haze=1.-exp(-.000078*dist);
        surface=mix(surface,vec3(.29,.52,.72),haze);
        alpha=mix(.8+.18*fresnel,.998,smoothstep(60.,550.,dist));
      } else {surface=vec3(0.);alpha=1.;}
      if(underwater>0.){
        float windowLight=smoothstep(.61,.71,nv);
        float shimmer=.28*waves.a+.34*chop.a+.38*ripples.a;
        float glow=pow(max(0.,dot(normalize(-view+vec3(slope.x,0.,slope.y)),lightDir)),18.);
        vec3 underside=mix(vec3(.003,.089,.131),vec3(.15,.48,.58),windowLight);
        underside*=.19+shimmer*1.19+nv*.58+dot(slope,vec2(.9,1.3));
        underside+=vec3(.15,.30,.34)*glow;
        surface=mix(surface,underside,underwater);
        alpha=mix(alpha,.975,underwater);
      }
      gl_FragColor=vec4(surface,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #ifdef USE_FOG
        if(underwater>0.){
          float f=smoothstep(fogNear,fogFar,vFogDepth);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,deepLight(-view),f*underwater);
          gl_FragColor.a*=1.-smoothstep(.82,1.,f)*underwater;
        }
      #endif
    }`
  });
  material.forceSinglePass=true;
  const water=new T.Mesh(geometry,material);water.name='multi-scale-ocean';return water;
}
