import * as T from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
// Deterministic procedural presentation; simulation coordinates stay authoritative.
const mat=(color,extra={})=>new T.MeshStandardMaterial({color,roughness:.55,...extra});
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
export { vessel } from './workboat.js';
export { turbine, pileDetails } from './facilities.js';
export { shoreBase } from './harbor.js';
function mesh(g,geo,m,x=0,y=0,z=0){const o=new T.Mesh(geo,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;}
function box(g,s,p,m){return mesh(g,new RoundedBoxGeometry(...s,2,Math.min(...s)*.12),m,...p);}
function rod(g,a,b,r,m){const av=new T.Vector3(...a),bv=new T.Vector3(...b),d=bv.clone().sub(av);const o=mesh(g,new T.CylinderGeometry(r,r,d.length(),10),m);o.position.copy(av.add(bv).multiplyScalar(.5));o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());return o;}
function brushedMetal(){const c=document.createElement('canvas');c.width=c.height=512;const ctx=c.getContext('2d');ctx.fillStyle='#aaaaaa';ctx.fillRect(0,0,512,512);let seed=482;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};for(let i=0;i<2400;i++){ctx.strokeStyle=`rgba(20,25,26,${rand()*.22})`;const x=rand()*512,y=rand()*512;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+rand()*48,y+.3);ctx.stroke();}const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;return t;}
export function rov(){
 const g=new T.Group(),yellow=mat('#ffbd18',{metalness:.35,roughness:.38}),frame=mat('#6e7b81',{metalness:.76,roughness:.25}),black=mat('#101c23',{metalness:.3}),silver=mat('#b9c7cc',{metalness:.9,roughness:.19}),blue=mat('#163d76',{metalness:.55}),lens=mat('#0b2731',{metalness:.85,roughness:.08});
 const wear=brushedMetal();for(const m of [frame,silver,yellow]){m.roughnessMap=wear;m.bumpMap=wear;m.bumpScale=.004;}
 // Soft halo around the worklights. A small camera-facing sprite alone
 // supplies the lens scatter. The lamps still illuminate the seabed.
 const lensMap=document.createElement('canvas');
 lensMap.width=lensMap.height=96;
 const panel=lensMap.getContext('2d'),glow=panel.createRadialGradient(48,48,0,48,48,48);
 for(const [r,a] of [[0,1],[.18,.6],[.35,.15],[.66,.043],[1,0]])glow.addColorStop(r,'rgba(187,233,255,'+a+')');
 panel.fillStyle=glow;panel.fillRect(0,0,96,96);
 const scatter=new T.SpriteMaterial({map:new T.CanvasTexture(lensMap),transparent:true,
   blending:T.AdditiveBlending,depthWrite:false,fog:true,toneMapped:false,opacity:.76});
 // Work-class cage, exposed pressure housings and hydraulic equipment.
 for(const x of [-.68,.68])for(const z of [-.67,.67]){box(g,[.065,1.9,.065],[x,0,z],frame);for(const y of [-.9,-.5,.35,.9]){const bolt=mesh(g,new T.SphereGeometry(.026,8,6),silver,x,y,z-.04);}}
 for(const y of [-.9,-.5,.35,.9]){for(const x of [-.68,.68])box(g,[.065,.065,1.4],[x,y,0],frame);for(const z of [-.67,.67])box(g,[1.42,.065,.065],[0,y,z],frame);}
 for(let x=-.57;x<.6;x+=.085)box(g,[.025,.024,1.2],[x,-.89,0],frame);
 box(g,[1.24,.14,1.23],[0,.65,0],yellow);box(g,[1.24,.075,1.23],[0,-.37,0],yellow);
 for(const x of [-.43,.43]){box(g,[.22,.32,1.1],[x,.47,0],yellow);for(let z=-.5;z<.6;z+=.14)box(g,[.25,.015,.025],[x,.64,z],black);}
 for(const x of [-.38,0,.38]){const c=mesh(g,new T.CylinderGeometry(.135,.135,.78,24),x===0?silver:blue,x,.02,.19);for(const y of [-.35,.37])mesh(g,new T.CylinderGeometry(.145,.145,.055,24),silver,x,y,.19);rod(g,[x,.43,.19],[x,.57,-.12],.025,black);}
 for(const x of [-.5,.5])for(const z of [-.45,.45]){const t=mesh(g,new T.CylinderGeometry(.22,.22,.30,24,1,true),black,x,-.16,z);t.rotation.x=Math.PI/2;const rim=mesh(g,new T.TorusGeometry(.22,.025,8,24),silver,x,-.16,z-.16);for(let j=0;j<5;j++){const blade=box(g,[.035,.34,.025],[x,-.16,z-.13],frame);blade.rotation.z=j*Math.PI/5;}}
 for(let x=-.48;x<.55;x+=.16){mesh(g,new T.CylinderGeometry(.045,.045,.28,12),silver,x,-.62,.35);rod(g,[x,-.78,.35],[x,-.80,-.15],.015,black);}
 const hose=(points,r=.018)=>{const curve=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));return mesh(g,new T.TubeGeometry(curve,24,r,6,false),black);};
 for(let i=0;i<7;i++){const x=-.5+i*.16;hose([[x,.6,-.2],[x+.1,.27,-.58],[x-.1,-.1,-.65],[x,-.4,.05]]);}
 for(const x of [-.43,.43]){const base=[x,-.48,-.52],elbow=[x*1.45,-.72,-.92],tip=[x*.9,-.85,-1.3];rod(g,base,elbow,.075,black);rod(g,elbow,tip,.05,silver);rod(g,[x,-.42,-.54],[x*1.45,-.65,-.92],.025,silver);mesh(g,new T.SphereGeometry(.10,16,10),frame,...elbow);hose([[x,-.38,-.3],[x*1.5,-.4,-.8],tip],.022);for(const sign of [-1,1]){rod(g,tip,[tip[0]+sign*.09,-.87,-1.4],.025,frame);rod(g,[tip[0]+sign*.09,-.87,-1.4],[tip[0]+sign*.04,-.89,-1.48],.022,silver);}}
 for(const [x,y]of [[-.52,.28],[.52,.28],[-.28,-.08],[.28,-.08]]){const can=mesh(g,new T.CylinderGeometry(.11,.11,.16,24),frame,x,y,-.7);can.rotation.x=Math.PI/2;const l=mesh(g,new T.CircleGeometry(.085,24),mat('#efffff',{emissive:'#ceffff',emissiveIntensity:3}),x,y,-.79);l.rotation.y=Math.PI;const rim=mesh(g,new T.TorusGeometry(.1,.015,8,24),silver,x,y,-.80);const light=new T.SpotLight('#b6edff',12,16,.48,.7,1.5);light.position.set(x,y,-.82);light.target.position.set(x,y>0?-1.2:-2.6,-9);g.add(light,light.target);
   const halo=new T.Sprite(scatter);
   halo.name='lamp-halo';halo.scale.set(.84,.84,1);halo.position.set(x,y,-.824);
   halo.renderOrder=4;g.add(halo);
 }
 const camera=mesh(g,new T.CylinderGeometry(.12,.13,.2,24),silver,0,.22,-.65);camera.rotation.x=Math.PI/2;mesh(g,new T.SphereGeometry(.095,20,12),lens,0,.22,-.77);
 const name=document.createElement('canvas');name.width=512;name.height=128;const ctx=name.getContext('2d');ctx.fillStyle='#eebe30';ctx.fillRect(0,0,512,128);ctx.fillStyle='#343c39';for(const x of [-5,19,449,473,497]){ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+14,0);ctx.lineTo(x+38,128);ctx.lineTo(x+24,128);ctx.fill();}ctx.fillStyle='#15272c';ctx.font='bold 66px sans-serif';ctx.fillText('ROV – 01',78,88);const tx=new T.CanvasTexture(name);tx.colorSpace=T.SRGBColorSpace;const plate=mesh(g,new T.PlaneGeometry(.85,.22),mat('#ffffff',{map:tx}),0,.65,-.626);plate.rotation.y=Math.PI;
 // Front camera bulkhead, lamp bezels and retaining screws.
 for(const x of [-.52,.52]){
   box(g,[.27,.09,.29],[x,.355,-.597],black);
   rod(g,[x,.63,-.49],[x,.32,-.685],.032,frame);
   for(const y of [-.17,.18,.49]){
     box(g,[.029,.11,.98],[Math.sign(x)*.638,y,.02],frame);
     for(const z of [-.39,.37])rod(g,[Math.sign(x)*.646,y,z],[Math.sign(x)*.67,y,z],.032,silver);
   }
   const side=Math.sign(x);
   // Side strain reliefs and ribbed hydraulic umbilicals.
   for(let i=0;i<3;i++){
     const h=.69-.08*i;
     hose([[side*.34,h,.38],[side*.69,h-.06,.16],[side*.72,.03,-.03*i],[side*.57,-.26,-.4]],.023);
     rod(g,[side*.34,h,.38],[side*.445,h-.016,.319],.039,silver);
   }
   for(const z of [-.455,.455]){
     const hub=mesh(g,new T.CylinderGeometry(.058,.066,.095,16),blue,x,-.16,z-.126);
     hub.rotation.x=Math.PI/2;
     for(let i=0;i<3;i++){
       const a=2*i*Math.PI/3;
       rod(g,[x,-.16,z-.18],[x+.219*Math.cos(a),-.16+.219*Math.sin(a),z-.18],.012,black);
     }
   }
   for(const z of [-.42,.42]){
     box(g,[.12,.07,.19],[side*.57,-.93,z],black);
     for(const dx of [-.06,.06])rod(g,[side*.57+dx,-.89,z],[side*.57+dx,-.815,z],.017,silver);
   }
   rod(g,[side*.63,.82,-.50],[side*.63,.82,.50],.035,yellow);
   for(const z of [-.48,.48])rod(g,[side*.63,.82,z],[side*.63,.7,z],.031,yellow);
 }
 for(const [x,y] of [[-.52,.28],[.52,.28],[-.28,-.08],[.28,-.08],[0,.22]]){
   const r=x===0?.13:.118;
   mesh(g,new T.TorusGeometry(r,.012,8,32),black,x,y,-.793);
   for(let i=0;i<6;i++){
     const a=i*Math.PI/3;
     const dx=x+r*Math.cos(a),dy=y+r*Math.sin(a);
     rod(g,[dx,dy,-.789],[dx,dy,-.807],.009,silver);
   }
 }
 for(const [r,z,m] of [[.11,-.798,silver],[.077,-.84,black],[.063,-.847,blue]]){
   mesh(g,new T.TorusGeometry(r,.01,8,32),m,0,.22,z);
 }
 for(const x of [-.172,.172]){
   rod(g,[x,.19,-.68],[x,.19,-.8],.032,black);
   rod(g,[x,.19,-.80],[x,.19,-.816],.021,mat('#6dd385',{emissive:'#2b8937'}));
 }
 // Latch pins, elbow pivots and a short spiral abrasion sleeve.
 for(const sign of [-1,1]){
   const x=.43*sign;
   rod(g,[x*1.45-.108,-.72,-.92],[x*1.45+.108,-.72,-.92],.061,blue);
   rod(g,[x*1.45-.12,-.72,-.92],[x*1.45+.12,-.72,-.92],.036,silver);
   const elbow=new T.Vector3(x*1.45,-.72,-.92),tip=new T.Vector3(x*.9,-.85,-1.3);
   for(let i=0;i<6;i++){
     const a=elbow.clone().lerp(tip,.19+i*.118),b=elbow.clone().lerp(tip,.247+i*.118);
     rod(g,a.toArray(),b.toArray(),.059,i%3===0?yellow:black);
   }
   for(const z of [-.675,.675])for(const y of [-.895,.9]){
     const stud=mesh(g,new T.CylinderGeometry(.038,.038,.017,6),silver,sign*.718,y,z);
     stud.rotation.z=Math.PI/2;
   }
 }
 // Batch the fixed parts by finish. Lights and their targets stay independent.
 const sets=new Map();
 for(const o of [...g.children]){
   if(!o.isMesh)continue;
   o.updateMatrix();
   if(!sets.has(o.material))sets.set(o.material,[]);
   const part=o.geometry.index?o.geometry.toNonIndexed():o.geometry;
   sets.get(o.material).push(part.applyMatrix4(o.matrix));
   g.remove(o);
 }
 for(const [finish,parts] of sets){
   mesh(g,mergeGeometries(parts),finish);
   for(const p of parts)p.dispose();
 }
 // All visible rigid geometry stays inside the simulation's 0.7 m spherical envelope.
 g.scale.setScalar(.385);return g;
}
