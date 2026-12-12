import { createOcean } from './water.js';
import * as T from 'three';
import { mergeVertices } from './vendor/BufferGeometryUtils.js';
import { optics, clock, waterHaze } from './light-field.js';
export {clock};
export {createOcean as ocean};
const textures=new Map();
export function pbr(kind,repeat=1){
 const loader=new T.TextureLoader(), result={};
 for(const [key,suffix] of [['map','diff'],['normalMap','nor_gl'],['roughnessMap','rough']]){
  const id=`${kind}-${suffix}-${repeat}`;
  if(!textures.has(id)){const t=loader.load(`/assets/${kind}_${suffix}_2k.jpg`);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(repeat,repeat);t.anisotropy=8;if(key==='map')t.colorSpace=T.SRGBColorSpace;textures.set(id,t);}
  result[key]=textures.get(id);
 }
 return result;
}
export function wetMaterial(kind,repeat=1){return new T.MeshStandardMaterial({color:kind==='rock_ground'?'#a6b9a4':'#b8c5b7',...pbr(kind,repeat),normalScale:new T.Vector2(.8,.8),roughness:.88});}
export function rock(obj){let geo=new T.IcosahedronGeometry(1,4);geo.deleteAttribute('normal');geo=mergeVertices(geo);const p=geo.attributes.position;const seed=Number(obj.id.split('-')[1]);for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i);const r=.80+.12*Math.sin(x*6.8+seed)*Math.cos(y*4.3-z*3.1)+.06*Math.sin(z*9+y*7);p.setXYZ(i,x*r,y*r*.8,z*r);}geo.computeVertexNormals();const m=wetMaterial('rock_boulder_dry',1);m.color.offsetHSL((seed%5)*.006,0,-(seed%4)*.025);const o=new T.Mesh(geo,m);o.scale.setScalar(obj.radius);o.position.set(obj.a[0],obj.a[2],-obj.a[1]);o.rotation.y=seed*2.4;o.castShadow=true;o.receiveShadow=true;return o;}
// Marine materials use scene-linear absorption before tone mapping and blend
// the same view-dependent backscatter as the sky after colour conversion.
const terrainColor=`
  vec2 place=marinePos.xz;
  vec4 broad=texture2D(fieldMap,place*.002);
  vec4 local=texture2D(fieldMap,place*.016);
  float soilVariation=.66*broad.b+.34*local.b;
  vec3 soil=diffuseColor.rgb;
  if(marinePos.y<-.8){
    float sand=smoothstep(.24,.69,.65*local.b+.35*texture2D(fieldMap,place*.045).b);
    vec3 khaki=vec3(.36,.29,.185);
    vec3 slate=vec3(.067,.094,.104);
    diffuseColor.rgb=mix(slate,khaki,sand)*(.32+soil.g*5.2)*(.64+.9*soilVariation);
    diffuseColor.rgb*=.60+.40*smoothstep(3.,10.,length(place));
  } else {
    vec3 grass=mix(vec3(.034,.094,.053),vec3(.207,.251,.093),smoothstep(.24,.79,soilVariation));
    vec3 beach=mix(vec3(.21,.157,.095),vec3(.63,.53,.32),smoothstep(.02,2.6,marinePos.y));
    diffuseColor.rgb=mix(beach,grass,smoothstep(2.7,4.,marinePos.y+.7*(local.b-.5)));
    diffuseColor.rgb*=.58+soil.g*2.3+.29*local.a;
  }`;
const absorption=`
  if(marinePos.y<0.){
    float depth=-marinePos.y;
    vec2 at=marinePos.xz+lightDir.xz*(depth/lightDir.y);
    vec4 a=texture2D(fieldMap,at*.033+vec2(.006,-.003)*marineTime);
    vec4 b=texture2D(fieldMap,at*.058-.105*a.rg+vec2(.002,.003)*marineTime);
    float convergence=abs(a.a*.67+b.a*.33-.5);
    float focus=exp(-convergence*31.)+.34*exp(-abs(a.b-b.b)*22.);
    vec3 worldNormal=inverseTransformDirection(normal,viewMatrix);
    float direct=max(dot(lightDir,worldNormal),0.);
    float fade=exp(-depth*.032);
    vec3 daylightTint=mix(vec3(.53,.76,.86),vec3(1.),fade);
    #ifdef ROV_LIGHTING
      vec3 eye=normalize(cameraPosition-marinePos);
      float rim=pow(1.-abs(dot(worldNormal,eye)),3.);
      float front=max(0.,dot(worldNormal,normalize(eye+vec3(.1,.48,.08))));
      outgoingLight+=vec3(.96,.87,.72)*diffuseColor.rgb*(.042+.62*front)*(1.-.69*metalnessFactor)+rim*vec3(.058,.11,.14);
      daylightTint=mix(daylightTint,vec3(1.),.62);
    #endif
    outgoingLight*=daylightTint*(.71+.39*a.b+.19*b.b);
    outgoingLight+=vec3(.64,.98,1.)*fade*direct*focus*(.038+diffuseColor.rgb*.52);
    float fraction=depth/(depth+max(cameraPosition.y,0.));
    float path=length(cameraPosition-marinePos)*fraction;
    vec3 trans=exp(-vec3(.029,.010,.008)*path);
    outgoingLight=outgoingLight*trans+vec3(.0015,.039,.054)*(1.-trans);
  }`;
export function applyUnderwater(root){
  root.traverse(o=>{
    if(!o.isMesh)return;
    for(const m of Array.isArray(o.material)?o.material:[o.material]){
      if(!m?.isMeshStandardMaterial||m.userData.marine)continue;
      m.userData.marine=true;
      const original=m.onBeforeCompile, key=m.customProgramCacheKey(), terrain=o.name==='continuous-seabed', rov=root.name==='rov-01';
      m.onBeforeCompile=function(s,renderer){
        original.call(this,s,renderer);
        Object.assign(s.uniforms,optics);
        s.vertexShader='varying vec3 marinePos;\n'+s.vertexShader.replace('#include <worldpos_vertex>',`
          #include <worldpos_vertex>
          vec4 marineVertex=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            marineVertex=instanceMatrix*marineVertex;
          #endif
          marinePos=(modelMatrix*marineVertex).xyz;`);
        s.fragmentShader=`uniform float marineTime;
          uniform sampler2D fieldMap;
          uniform vec3 lightDir;
          varying vec3 marinePos;
          ${waterHaze}\n`+s.fragmentShader;
        if(terrain)s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+terrainColor);
        s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',(rov ? '#define ROV_LIGHTING\n' : '')+absorption+'\n#include <opaque_fragment>')
          .replace('#include <fog_fragment>',`
            #include <fog_fragment>
            #ifdef USE_FOG
              float wet=1.-smoothstep(-.4,.2,cameraPosition.y);
              gl_FragColor.rgb+=(deepLight(normalize(marinePos-cameraPosition))-fogColor)*fogFactor*wet;
            #endif`);
      };
      m.customProgramCacheKey=()=>key+'-marine-'+terrain+rov;
    }
  });
}
export function environment(renderer){const s=new T.Scene();s.background=new T.Color('#709d9d');const sphere=new T.Mesh(new T.SphereGeometry(100,32,16),new T.ShaderMaterial({side:T.BackSide,vertexShader:'varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying vec3 pos;void main(){float h=normalize(pos).y;vec3 c=mix(vec3(.025,.10,.12),vec3(.55,.76,.8),smoothstep(-.5,.7,h));gl_FragColor=vec4(c,1.);}'}));s.add(sphere);for(const [x,y,z,w,h]of [[-30,50,10,35,20],[20,30,-30,20,40],[0,70,0,18,18]]){const p=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:'#e1ffff',side:T.DoubleSide}));p.position.set(x,y,z);p.lookAt(0,0,0);s.add(p);}const gen=new T.PMREMGenerator(renderer),target=gen.fromScene(s,.04);gen.dispose();s.traverse(o=>{o.geometry?.dispose();o.material?.dispose();});return target;}
// A small volume of marine snow, advected around the camera. The density
// smoothly falls to zero at the edges and at the waterline.
export function atmosphere(){
  let seed=719;
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const points=Float32Array.from({length:4800*3},()=>rnd()*28);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.BufferAttribute(points,3));
  const m=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{time:clock},
    vertexShader:`uniform float time;
      varying float fade;
      void main(){
        vec3 offset=vec3(time*.082+.15*sin(time*.4+position.y),-time*.019,time*.04);
        vec3 delta=mod(position+offset-cameraPosition+14.,28.)-14.;
        vec4 mv=viewMatrix*vec4(cameraPosition+delta,1.);
        fade=(1.-smoothstep(3.,14.,length(delta)))*smoothstep(.15,1.,-mv.z);
        fade*=smoothstep(0.,1.,-cameraPosition.y-delta.y)*(.25+.75*fract(position.y));
        gl_PointSize=clamp(9./max(.1,-mv.z),1.,4.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying float fade;
      void main(){
        float strength=1.-smoothstep(.08,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.64,.88,.9,strength*fade*.39);
      }`
  });
  const volume=new T.Points(geo,m);
  volume.frustumCulled=false;volume.renderOrder=3;return volume;
}
