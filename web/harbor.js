// Renderer coordinates in metres. The origin is the coastal operations centre,
// with the sea to the west (-X) and the landfall joint bay 70 m to the west.
import * as T from 'three';
import { heightAt } from './seabed-surface.js';

const deck = .24;
const paint = '#e8e5cf', amber = '#edb94d', steel = '#607684', dark = '#344954';
const wall = '#e3e1d8', white = '#f6f4e9', rust = '#ba6744', teal = '#367586';
const glass = '#275367', charcoal = '#263338', silver = '#abb7b8';
const green = '#57694b';
const surfaceMaterial = (color,extra={})=>new T.MeshStandardMaterial({color,roughness:.79,...extra});

function pavement(random) {
  const c=document.createElement('canvas');
  c.width=2048;c.height=1408;
  const p=c.getContext('2d');
  p.scale(c.width/280,c.height/185);p.translate(200,100);
  const rect=(x,z,w,d,col)=>{p.fillStyle=col;p.fillRect(x,z,w,d);};
  const stroke=(x,z,w,d,col,thick=.17)=>{p.lineWidth=thick;p.strokeStyle=col;p.strokeRect(x,z,w,d);};
  function road(x,z,w,d){
    rect(x,z,w,d,'#60686b');
    if(w>d){
      for(const y of [z+.35,z+d-.5]) rect(x,y,w,.16,paint);
      for(let i=x+2;i<x+w-3;i+=7) rect(i,z+d/2,3,.16,paint);
    } else {
      for(const a of [x+.35,x+w-.5]) rect(a,z,.16,d,paint);
      for(let i=z+2;i<z+d-3;i+=7)rect(x+w/2,i,.16,3,paint);
    }
  }
  rect(-200,-100,280,185,'#a2a297');
  // Expansion joints are part of the texture. This avoids floating strips
  // and the moiré they used to produce from the high coastal viewpoint.
  for(let x=-200;x<80;x+=8)for(let z=-100;z<86;z+=8){
    const shade=Math.round((x< -88?162:141)+10*random());
    rect(x,z,8,8,'rgb('+shade+','+(shade+1)+','+(shade-4)+')');
    stroke(x,z,8,8,'#4f56533f',.095);
    rect(x+.12,z+.12,7.7,.09,'#ffffff29');
  }
  road(-112,-99,12,183);road(-84,-98,12,180);road(49,-100,12,182);
  road(-186,-9,108,12);road(-185,63,240,12);road(-186,-96,242,12);
  road(-72,-49,120,10);road(-72,15,122,10);
  road(-39,-39,9,54);
  for(const z of [-90,-3,69])for(const x of [-106,-78])rect(x-6,z-6,12,12,'#60686b');
  for(const z of [-90,-44,20,69])rect(49,z-5,12,10,'#60686b');
  for(const z of [-44,20])rect(-84,z-5,12,10,'#60686b');
  for(const z of [-37,10])for(let x=-38;x<-30;x+=1.1)rect(x,z,.52,3,paint);
  for(let z=-99;z<85;z+=3.6)rect(-199.85,z,1.05,1.7,'#2e3938');
  for(let z=-97.3;z<85;z+=3.6)rect(-199.85,z,1.05,1.7,amber);
  for(const x of [-188,-186.9,-119])rect(x,-98,.18,181,amber);
  // Stacking bays, painted edge clearances and a clear lifting zone.
  for(const z of [-81,-54,8,35])for(let x=-176;x< -120;x+=14){
    stroke(x,z,13.2,23.5,'#e5e2c3',.2);
    for(let j=1;j<=8;j++)rect(x,z+2.85*j,13.2,.12,'#efe1bf');
  }
  for(const z of [-21,9])for(let i=0;i<10;i++)rect(-183+i*1.8,z,1.05,.33,amber);
  for(const z of [28,47]) for(let x=-68;x< -21;x+=3.05){
    stroke(x,z,3.05,5.9,'#ebe8d6',.15);rect(x+.48,z+.5,2.1,.23,'#474948');
  }
  rect(-70,36,52,9,'#63696a');
  for(let x=-68;x< -20;x+=6)rect(x,40.45,2.5,.13,paint);
  for(const x of [-69,-58,-47,-36,-25,-14,-3,8,19,30,41])rect(x,-51,7,.14,amber);
  for(const x of [-62,-49,-36,-23])for(let i=0;i<8;i++){
    p.beginPath();p.moveTo(x+i,-55);p.lineTo(x+i+2,-52);
    p.strokeStyle=amber;p.lineWidth=.22;p.stroke();
  }
  // Rubber tracks, aggregate and oil-darkened patches.
  for(let i=0;i<600;i++){
    const x=-190+random()*260,z=-95+random()*170;
    const r=1+8*random(),grad=p.createRadialGradient(x,z,0,x,z,r);
    grad.addColorStop(0,'#272b2a16');grad.addColorStop(1,'#272b2a00');
    rect(x-r,z-r,r*2,r*2,grad);
  }
  for(const x of [-106,-78,55])for(const s of [-4,-2,2,4]){
    rect(x+s,-94,.39,167,'#17222116');rect(x+s+.04,-76,.13,140,'#17222110');
  }
  p.font='bold 3.2px sans-serif';p.fillStyle='#fbe7b0';p.textAlign='center';
  for(const [i,z] of [-66,-36,20,51].entries())p.fillText('0'+(i+1),-183,z);
  const pixels=p.getImageData(0,0,c.width,c.height);
  for(let i=0;i<pixels.data.length;i+=4){
    const v=(random()-.5)*16;
    for(let k=0;k<3;k++)pixels.data[i+k]+=v;
  }
  p.putImageData(pixels,0,0);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8;
  return map;
}

export function shoreBase(surface){
  const group=new T.Group();
  group.name='shore-operations-centre';
  group.position.set(3150,4,-800);
  let seed=113;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const bottom=(x,z)=>heightAt(surface,3150+x,-800+z)-4;
  const materials=new Map(),batches=new Map();
  const neutral=surfaceMaterial('#ffffff'),glazed=surfaceMaterial('#ffffff',{roughness:.19,metalness:.41});
  function material(color){
    if(!materials.has(color))materials.set(color,surfaceMaterial(color));
    return materials.get(color);
  }
  const cube=new T.BoxGeometry(1,1,1),tube=new T.CylinderGeometry(1,1,1,10);
  const oval=new T.IcosahedronGeometry(1,1),disk=new T.CylinderGeometry(1,1,1,20);
  const cursor=new T.Object3D(),up=new T.Vector3(0,1,0);
  // CameraGuard tests primary volumes individually. Small pieces are batched
  // by geometry/material, never given one bounding box over the entire port.
  function bulk(name,x,y,z,w,h,d,col){
    const o=new T.Mesh(new T.BoxGeometry(w,h,d),material(col));
    o.position.set(x,y+deck,z);
    o.name=name;o.receiveShadow=o.castShadow=true;group.add(o);return o;
  }
  function part(geometry,x,y,z,w,h,d,col,rot=null,finish=neutral){
    cursor.position.set(x,y+deck,z);cursor.scale.set(w,h,d);
    if(rot?.isQuaternion)cursor.quaternion.copy(rot);else cursor.rotation.set(...(rot||[0,0,0]));
    cursor.updateMatrix();
    const key=geometry.uuid+finish.uuid;
    if(!batches.has(key))batches.set(key,{geometry,finish,items:[]});
    batches.get(key).items.push([cursor.matrix.clone(),new T.Color(col)]);
  }
  const box=(x,y,z,w,h,d,col,rot)=>part(cube,x,y,z,w,h,d,col,rot);
  const windowPane=(x,y,z,w,h,d,col=glass)=>part(cube,x,y,z,w,h,d,col,null,glazed);
  const cylinder=(x,y,z,r,h,col)=>part(disk,x,y,z,r,h,r,col);
  function strut(a,b,r,col){
    const u=new T.Vector3(...a),v=new T.Vector3(...b),delta=v.clone().sub(u);
    const center=u.lerp(v,.5);
    part(tube,center.x,center.y,center.z,r,delta.length(),r,col,new T.Quaternion().setFromUnitVectors(up,delta.normalize()));
  }
  function sign(text,x,y,z,w,h,rotation){
    const c=document.createElement('canvas');c.width=1024;c.height=128;
    const p=c.getContext('2d');p.fillStyle='#163c50';p.fillRect(0,0,c.width,c.height);
    p.fillStyle='#f0efe6';p.textAlign='center';p.textBaseline='middle';
    p.font='bold 80px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';
    p.fillText(text,512,59,980);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
    const mesh=new T.Mesh(new T.PlaneGeometry(w,h),surfaceMaterial('white',{map}));
    mesh.rotation.y=rotation;mesh.position.set(x,y+deck,z);mesh.userData.cameraIgnore=true;group.add(mesh);
  }
  // A filled quay, with a continuous shaft wall meeting the depth-dependent
  // shore slope. No water-filled gap between the terminal and the campus.
  let toe=-6;
  for(let z=-100;z<=85;z+=5)toe=Math.min(toe,bottom(-201,z)-.7);
  bulk('quay-wall',-60,(toe-deck)/2,-7.5,280,deck-toe,185,'#7b817e');
  const slab=new T.Mesh(new T.PlaneGeometry(280,185),surfaceMaterial('#fff',{map:pavement(random),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
  slab.rotation.x=-Math.PI/2;slab.position.set(-60,deck,-7.5);slab.receiveShadow=true;slab.userData.cameraIgnore=true;group.add(slab);
  box(-200.12,-3.6,-7.5,.26,2.3,185,'#435955');
  box(-200.16,-.37,-7.5,.32,.74,185,'#a3a39a');
  for(let z=-98;z<85;z+=3.8)box(-200.17,-3.5,z,.4,6.8,.32,'#646e6c');
  for(let z=-94;z<83;z+=12){
    box(-200.52,-2.65,z,.8,3.8,1.46,charcoal);
    box(-200.95,-2.52,z,.1,3.2,1.1,'#3b4549');
    cylinder(-198.15,.27,z,.32,.54,dark);
    cylinder(-198.15,.57,z,.46,.13,amber);
  }
  for(const z of [-73,38,80]){
    for(const dz of [-.3,.3])strut([-200.55,-5,z+dz],[-200.55,.78,z+dz],.05,amber);
    for(let y=-4.9;y<.8;y+=.3)strut([-200.55,y,z-.3],[-200.55,y,z+.3],.045,amber);
  }
  // Glazed command floor faces the water. The high, narrow eastern volume
  // encloses the lift, stairs and service shafts.
  bulk('operations-centre',3,7.85,-8,43,15.7,27,wall);
  bulk('service-core',21,9,-13,10,18,12,'#74858b');
  box(3,.34,-8,45,.68,29,'#a8afa9');
  for(const y of [1,5,9,13.25,15.75]){
    box(3,y,-8,44.3,.34,28.3,white);
    box(3,y-.26,-8,43.6,.17,27.6,dark);
  }
  for(const y of [3,7,11.1]){
    for(const x of [-18.54,24.54]){
      windowPane(x,y,-8,.14,2.98,26.8);
      for(let z=-21;z<6;z+=2.2)box(x+Math.sign(x)*.125,y,z,.16,3.3,.125,silver);
    }
    for(const z of [-21.54,5.54]){
      windowPane(3,y,z,42.8,2.98,.14);
      for(let x=-18.45;x<24.6;x+=2.25)box(x,y,z+Math.sign(z)*.13,.11,3.3,.17,silver);
    }
  }
  for(let x=7;x<17;x+=.72)box(x,7.16,5.91,.25,11.94,.48,'#ae875d');
  for(let z=-20;z<5;z+=4.2)box(-19.05,7.13,z,.72,12.3,.19,white);
  box(-19.03,14.45,-8,.66,2.15,27.7,dark);
  sign('岸 基 专 家 中 心',-19.38,14.42,-8,17,2.05,-Math.PI/2);
  sign('海 上 风 电 运 维',-4,14.45,5.58,16.4,2.02,0);
  // Front steps slope from the door sill to the paved pedestrian walk.
  box(-22,4.3,-8,7.5,.36,12,dark);
  for(const z of [-13,-3])cylinder(-25,2.1,z,.13,4.2,silver);
  for(let j=0;j<4;j++)box(-19.4-j*.6,.32-j*.08,-8,2,.64-j*.16,10,'#c7c6bb');
  box(-25,.04,-8,8,.08,15,'#bebeb6');
  // Roof-mounted photovoltaic panels, fan units and communications mast.
  box(3,15.94,-8,43.6,.18,27.6,'#657679');
  for(let x=-15;x<20;x+=4.1)for(const z of [-6.5,-2.8,.9]){
    box(x,16.22,z,3.91,.48,2.65,dark);
    part(cube,x,16.5,z,3.87,.1,2.69,'#244762',[.13,0,0],glazed);
    box(x,16.57,z,.06,.055,2.72,silver,[.13,0,0]);
  }
  for(const x of [-10,-4,2,8]){
    box(x,16.79,-15,4.9,1.52,3.8,silver);
    for(const dx of [-1,1])cylinder(x+dx,17.6,-15,.88,.14,dark);
    for(let j=0;j<6;j++)box(x,16.4+j*.17,-13.07,4.6,.075,.11,dark);
  }
  for(const s of [-1,1])strut([21+s*1.35,18,-13],[21,30,-13],.105,white);
  for(let i=0;i<6;i++)strut([21-1.35*(1-i/6),18+i*2,-13],[21+1.35*(1-(i+1)/6),20+i*2,-13],.06,silver);
  strut([21,18,-13],[21,33,-13],.08,silver);
  for(const y of [26,29]){
    box(21,y,-13,3,.09,.09,steel);
    for(const s of [-1,1])box(21+s*1.4,y,-13,.3,1.9,.38,white);
  }
  cylinder(-15,17,-17,.28,2,silver);
  const dish=new T.SphereGeometry(2.8,24,10,0,2*Math.PI,0,.83);
  // Pivot is the reflector vertex. The concave side points offshore and up.
  dish.translate(0,-2.8,0);
  part(dish,-15,17.9,-17,1,1,1,white,[0,0,-2.4],surfaceMaterial('#fff',{side:T.DoubleSide}));
  strut([-15,17.9,-17],[-16.15,19.15,-17],.07,dark);
  // Fabrication hall and ROV service shed. Each loading bay has a paved
  // approach, protective posts, a rolling door and a strip of high windows.
  function hall(x,z,w,d,h,north){
    const face=z+(north?1:-1)*d/2;
    const side=north?1:-1;
    bulk('maintenance-hall',x,h/2,z,w,h,d,'#b6c3c5');
    for(const s of [-1,1]){
      const pitch=s*.135;
      box(x,h+d*.034,z+s*d*.25,w+1.3,.27,d*.52+1,'#58778b',[pitch,0,0]);
      for(let i=-w/2+4;i<w/2-2;i+=7)box(x+i,h+.23+d*.034,z+s*d*.25,1.45,.19,d*.38,'#b3c7cc',[pitch,0,0]);
      // Fill the pitched roof gables.
      const shape=new T.Shape();
      shape.moveTo(-d/2,0);shape.lineTo(d/2,0);shape.lineTo(0,d*.068);shape.closePath();
      part(new T.ShapeGeometry(shape),x+s*w/2,h,z,1,1,1,'#a3b6bd',[0,s*Math.PI/2,0]);
    }
    box(x,h+d*.069,z,w+1.4,.4,.47,silver);
    box(x,1,z,w+.14,2,d+.14,teal);
    for(let i=-w/2+5;i<w/2-2;i+=10){
      box(x+i,3,face+side*.14,7,6,.22,steel);
      box(x+i,2.76,face+side*.29,6.2,5.52,.13,'#79909a');
      for(let y=.25;y<5.45;y+=.35)box(x+i,y,face+side*.38,6.16,.045,.05,silver);
      windowPane(x+i,4.06,face+side*.42,5.5,.67,.05);
      for(const dx of [-3.5,3.5])cylinder(x+i+dx,.57,face+side*.85,.13,1.14,amber);
    }
    windowPane(x,h-1.6,face+side*.13,w-.6,1.5,.16);
    for(let i=0;i<w;i+=2.5)box(x-w/2+i,h-1.6,face+side*.25,.13,1.72,.15,white);
    for(let j=1;j<d;j+=1.4)box(x-w/2-.07,h/2,z-d/2+j,.18,h,.115,silver);
    box(x-w/2-.17,h*.65,z,.12,1.42,d-.5,glass);
  }
  hall(-32,-68,70,26,10,true);
  hall(19,44,46,26,8.8,false);
  // Modular 40-foot stores, with alternating paint and visible corner castings.
  const containerColors=['#a9553f','#467386','#bb703e','#6e8885','#325670','#b9b9aa'];
  function container(x,z,tier){
    const y=tier*2.61+1.305,col=containerColors[Math.floor(random()*containerColors.length)];
    box(x,y,z,12.15,2.61,2.44,col);
    const shadow=new T.Color(col).multiplyScalar(.68);
    for(const s of [-1,1]){
      for(let j=-5.65;j<6;j+=.57)box(x+j,y,z+s*1.232,.12,2.29,.06,shadow);
      for(const dz of [-.89,-.2,.2,.89])box(x+s*6.1,y,z+dz,.052,2.27,.045,silver);
      box(x,y+1.23,z+s*1.23,12.21,.13,.1,shadow);
    }
  }
  for(const z of [-81,-54,8,35])for(let i=0;i<4;i++){
    const x=-169.4+i*14;
    if((z===-54&&i<2)||(z===8&&i===0)||(z===35&&i===3))continue;
    const rows=2+Math.floor(random()*3);
    for(let j=0;j<rows;j++){
      const slots=1+Math.floor(random()*2.1);
      for(let tier=0;tier<slots;tier++)container(x,z+1.55+j*2.85,tier);
    }
  }
  // Drum storage on timber cradles, two mounted flanges per winding.
  for(const origin of [[-163,-46],[-173,15],[14,-65]])for(let i=0;i<3;i++)for(let j=0;j<2;j++){
    const x=origin[0]+4.25*j,z=origin[1]+5.4*i;
    for(const dz of [-1.35,1.35])box(x,.19,z+dz,3.6,.38,.38,'#95714f');
    for(const dx of [-1.45,1.45])part(disk,x+dx,2,z,2,.2,2,'#ac8653',[0,0,Math.PI/2]);
    part(disk,x,2,z,1.68,2.82,1.68,'#2f3e43',[0,0,Math.PI/2]);
    part(disk,x,2,z,.42,3.2,.42,dark,[0,0,Math.PI/2]);
  }
  // Pedestal crane. The trussed boom and cable reach beyond the coping.
  function crane(x,z,s){
    const orange='#d78333', half=.96;
    for(const a of [-1,1])for(const b of [-1,1]){
      box(x+a*3.8,.32,z+b*3.8,2.1,.64,2.1,dark);
      strut([x+a*3.8,.64,z+b*3.8],[x+a*1.3,7,z+b*1.3],.41,amber);
    }
    cylinder(x,7.3,z,2.95,.81,dark);
    bulk('port-crane',x,9.24,z,7.5,3.12,5.3,orange);
    box(x+4,9.6,z,2.3,3.8,6.05,steel);
    box(x-3.1,9.2,z+3.38,2.8,2.8,2.05,wall);
    windowPane(x-3.1,9.55,z+3.4,2.92,1.58,2.14);
    for(const dz of [-1.9,1.9]){
      strut([x-2,10,z+dz],[x+2,25,z+dz*.45],.19,orange);
      strut([x+4.5,10,z+dz],[x+2,25,z+dz*.45],.18,orange);
      strut([x+2,25,z+dz*.45],[x-27,22,z+7*s+dz*.45],.045,charcoal);
    }
    strut([x+2,25,z-.95],[x+2,25,z+.95],.23,orange);
    const rail=(i,a,b)=>[x-3-3*i,10+1.5*i+a*half,z+.875*i*s+b*half];
    for(let i=0;i<8;i++)for(const side of [-1,1]){
      for(const k of [-1,1])strut(rail(i,k,side),rail(i+1,k,side),.11,orange);
      strut(rail(i,-1,side),rail(i,1,side),.09,amber);
      strut(rail(i,-1,side),rail(i+1,1,side),.09,orange);
      strut(rail(i,side,-1),rail(i+1,side,1),.075,orange);
    }
    for(const dz of [-.5,.5])strut([x-27,22,z+s*7+dz],[x-27,9,z+s*7+dz],.044,charcoal);
    box(x-27,8.55,z+s*7,1.08,1.12,1.63,amber);
    const hook=new T.TorusGeometry(.48,.11,6,14,Math.PI*1.56);
    part(hook,x-27,7.66,z+s*7,1,1,1,dark,[0,0,1.05]);
  }
  crane(-188,-25,-1);
  // A small catamaran alongside the quay, with launch rails, twin hulls and
  // spring lines to real bollards. Its waterline is at local Y = -4.24.
  const boatX=-206,boatZ=4,sea=-4-deck;
  for(const dx of [-2.65,2.65]){
    const shape=new T.Shape();shape.moveTo(-.94,11);shape.lineTo(-.94,-7.6);
    shape.quadraticCurveTo(-.87,-9.6,0,-12.5);shape.quadraticCurveTo(.89,-9,.94,-7.6);
    shape.lineTo(.94,11);shape.closePath();
    const hull=new T.ExtrudeGeometry(shape,{depth:3.25,bevelEnabled:false,curveSegments:7});
    hull.rotateX(Math.PI/2);
    const o=new T.Mesh(hull,material('#1c485a'));o.position.set(boatX+dx,-2.45,boatZ);
    o.castShadow=o.receiveShadow=true;group.add(o);
    box(boatX+dx,sea+1.12,boatZ+.86,2,.33,19.9,'#cd6d32');
  }
  bulk('crew-transfer-craft',boatX,sea+1.66,boatZ+1,7.42,.5,19.5,'#556d73');
  bulk('wheelhouse',boatX,sea+3.21,boatZ-1.6,5.88,2.66,8.5,white);
  windowPane(boatX,sea+3.68,boatZ-1.6,6,1.05,8.64);
  box(boatX,sea+4.65,boatZ-1.6,6.4,.27,9.07,white);
  box(boatX,sea+4.92,boatZ-2,2.45,.48,3.72,amber);
  for(const s of [-1,1]){
    for(let i=0;i<6;i++)box(boatX+s*2.99,sea+3.68,boatZ-5.82+i*1.63,.15,1.23,.13,white);
    for(let j=3;j<11;j+=1.35)strut([boatX+3.5*s,sea+1.9,boatZ+j],[boatX+3.5*s,sea+2.92,boatZ+j],.042,white);
    strut([boatX+3.5*s,sea+2.92,boatZ+3],[boatX+3.5*s,sea+2.92,boatZ+10.8],.05,white);
    strut([boatX+3.5,sea+1.97,boatZ+s*7],[-198.15,.41,2+s*12],.044,'#b09268');
  }
  cylinder(boatX,sea+6.48,boatZ,.079,3.74,white);
  box(boatX,sea+7.5,boatZ,2.35,.16,.24,white);
  // The landfall cover and high voltage yard coincide with the stored route.
  box(-70,.14,0,5,.28,7,wall);
  box(-70,.32,0,3,.1,5,dark);
  for(let z=-2;z<3;z++)box(-70,.38,z,2.92,.04,.08,steel);
  bulk('transformer-yard',50,-.36,-250,80,.72,72,'#939994');
  bulk('yard-access-road',55,-.37,-157,12,.74,114,'#626b6e');
  for(let z=-209;z< -101;z+=7)box(55,.02,z,.14,.025,3,paint);
  for(const x of [49.5,60.5])box(x,.02,-157,.17,.025,114,paint);
  bulk('switch-building',77,4.1,-252,17,8.2,45,'#d4d4cc');
  box(77,8.32,-252,18,.3,46,steel);
  for(const z of [-267,-248,-236])box(68.44,2.5,z,.2,5,7,dark);
  for(const x of [24,48]){
    bulk('transformer',x,3.45,-258,12,6.9,12,'#688380');
    box(x,.32,-258,15,.64,15,'#c6c4b7');
    for(const side of [-1,1])for(let j=0;j<19;j++)box(x-5.25+j*.58,3.6,-258+side*6.6,.19,5.6,1.32,steel);
    for(const z of [-265,-240,-226]){
      for(const side of [-1,1])strut([x+side*7,0,z],[x+side*7,13,z],.19,silver);
      box(x,13,z,14.4,.36,.38,steel);
      for(const dx of [-4.5,0,4.5]){
        cylinder(x+dx,11.95,z,.135,2.1,dark);
        for(let j=0;j<7;j++)cylinder(x+dx,11.13+.25*j,z,.27,.12,glass);
      }
    }
    for(const dx of [-4.5,0,4.5]){
      for(const [start,end] of [[-265,-240],[-240,-226]]){
        const point=t=>[x+dx,11-1.1*Math.sin(t*Math.PI),start+(end-start)*t];
        for(let i=0;i<8;i++)strut(point(i/8),point((i+1)/8),.045,dark);
      }
    }
  }
  for(const x of [10,90]){
    for(let z=-286;z<=-214;z+=4)cylinder(x,1.25,z,.07,2.5,steel);
    for(const y of [.4,1.5,2.5])box(x,y,-250,.07,.055,72,dark);
  }
  for(const z of [-286,-214]){
    for(let x=10;x<=90;x+=4)if(z===-286||x<49||x>61)cylinder(x,1.25,z,.07,2.5,steel);
    for(const y of [.4,1.5,2.5])for(const [a,b] of z===-286?[[10,90]]:[[10,49],[61,90]])box((a+b)/2,y,z,b-a,.06,.07,dark);
  }
  function van(x,z,col){
    box(x,.79,z,2,1.05,4.94,col);
    windowPane(x,1.52,z+.11,1.91,.67,3.78);
    box(x,1.93,z+.11,1.97,.19,3.82,col);
    box(x,1.48,z+1.11,2,.78,1.88,col);
    for(const side of [-1,1]){
      for(const dz of [-1.45,1.45]){
        part(disk,x+side*.96,.36,z+dz,.36,.26,.36,charcoal,[0,0,Math.PI/2]);
        part(disk,x+side*1.10,.36,z+dz,.18,.03,.18,silver,[0,0,Math.PI/2]);
      }
      box(x+side*.7,.84,z-2.49,.45,.24,.06,white);
      box(x+side*.7,.84,z+2.49,.32,.24,.06,rust);
    }
  }
  for(const z of [31,50])for(let j=0;j<15;j++)if(random()>.45)van(-66.48+3.05*j,z,[white,steel,'#a7b2ae',teal,white][j%5]);
  van(-91,-24,amber);van(-91,-33,white);van(65,8,teal);
  for(const z of [-85,-17,36,76])for(const x of [-115,-86,66]){
    cylinder(x,6,z,.11,12,steel);cylinder(x,.44,z,.43,.88,'#b6b9ad');
    box(x,12,z,3,.13,.16,dark);
    for(const s of [-1,1])box(x+1.4*s,12,z,.74,.25,.64,white);
  }
  // Shelter belts, in planted islands inside the campus and on the natural
  // terrain outside. Asymmetric overlapping crowns avoid identical ball trees.
  function tree(x,z,base,size){
    strut([x,base-.08,z],[x+.18,base+size*1.58,z],size*.084,'#655740');
    const tint=random()*.04;
    for(let k=0;k<7;k++){
      const a=2.4*k,r=size*(k?.37+.4*random():.08);
      const col=new T.Color().setHSL(.212+tint,.25+random()*.13,.228+random()*.115);
      part(oval,x+r*Math.sin(a),base+size*(k?1.25+random()*.68:2.1),z+r*Math.cos(a),size*(.54+random()*.4),size*.82,size*.65,col,[.2,a,.15]);
    }
  }
  for(const x of [-62,-49,-25,38]){
    for(const z of [-27,1]){
      if(x===-62&&z===1)continue;
      box(x,.15,z,7,.3,17,'#c4c3b8');box(x,.3,z,6.35,.12,16.35,green);
      for(const dz of [-5,4])tree(x+random()-.5,z+dz,.35,2.1+random()*.7);
    }
  }
  for(let i=0;i<110;i++){
    const x=i<42?74+5*random():i<76?24+17*random():67+16*random();
    const z=i<42?-94+168*random():-107-97*random();
    tree(x,z,i<42?0:bottom(x,z)-deck,1.6+random()*1.9);
  }
  for(const {geometry,finish,items} of batches.values()){
    const mesh=new T.InstancedMesh(geometry,finish,items.length);
    for(const [i,[matrix,color]] of items.entries()){mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);}
    mesh.castShadow=mesh.receiveShadow=true;
    mesh.userData.cameraIgnore=true;group.add(mesh);
  }
  return group;
}
