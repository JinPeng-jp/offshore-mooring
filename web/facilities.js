// Dimensions in metres, right-handed renderer coordinates (+Y is up). The
// submerged support itself is the simulation's cylinder, not a second shell.
import * as T from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';

const TAU = 2*Math.PI, up = new T.Vector3(0,1,0);
const white = '#e5e9e7', pearl = '#cbd5d6', zinc = '#96a6aa', graphite = '#354650';
const safety = '#e5a725', orange = '#c56129', black = '#1f292d', trim = '#326274';
const metal = color => new T.MeshStandardMaterial({color, roughness:.48, metalness:.24});

function solid(parent, name, geometry, material, x, y, z) {
  const object = new T.Mesh(geometry,material);
  object.name = name;
  object.position.set(x,y,z);
  object.castShadow = object.receiveShadow = true;
  parent.add(object);
  return object;
}

// Handrails, seams and bolts must not turn into one huge solid camera obstacle.
// Vertex colours let these parts share one draw call per assembly, even if they
// have different paint. Large solids retain independent camera bounds.
class Fittings {
  parts = [];
  part(geo, color, x, y, z) {
    if (!geo.index) geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i));
    geo.deleteAttribute('uv');
    if (!geo.attributes.color) {
      const rgb = new T.Color(color);
      const values = new Float32Array(geo.attributes.position.count * 3);
      for (let i=0;i<values.length;i+=3) rgb.toArray(values,i);
      geo.setAttribute('color',new T.BufferAttribute(values,3));
    }
    this.parts.push(geo.translate(x,y,z));
  }
  box(color,w,h,d,x,y,z,yaw=0) {
    this.part(new T.BoxGeometry(w,h,d).rotateY(yaw),color,x,y,z);
  }
  pipe(color,r,a,b,segments=7) {
    const start = new T.Vector3(...a), end = new T.Vector3(...b);
    const delta = end.clone().sub(start), length = delta.length();
    const geo = new T.CylinderGeometry(r,r,length,segments);
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,delta.normalize()));
    this.part(geo,color,...start.lerp(end,.5).toArray());
  }
  band(color,r,y,h,x=0,z=0,sides=48) {
    this.part(new T.CylinderGeometry(r,r,h,sides),color,x,y,z);
  }
  rail(a,b,height=1.12) {
    const [x,y,z] = a, [u,,v] = b;
    const n = Math.ceil(Math.hypot(u-x,v-z)/1.6);
    for (let i=0;i<=n;i++){
      const s=x+(u-x)*i/n,t=z+(v-z)*i/n;
      this.pipe(safety,.035,[s,y,t],[s,y+height,t]);
    }
    for (const dy of [height*.5,height]) this.pipe(safety,.035,[x,y+dy,z],[u,y+dy,v]);
  }
  finish(parent,name) {
    if(!this.parts.length) return;
    const geo = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts.length=0;
    const mesh = solid(parent,name,geo,new T.MeshStandardMaterial({
      vertexColors:true,roughness:.52,metalness:.21
    }),0,0,0);
    mesh.userData.cameraIgnore=true;
    return mesh;
  }
}

function texture(canvas) {
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Wrap the painted markings onto the actual monopile. Only the two measured
// elevations from the scene determine where sea level falls on its UV map.
export function pileMaterial(obj) {
  const top = obj.b[2], bottom = obj.a[2], radius = obj.radius;
  const canvas = document.createElement('canvas');
  const focus = obj.id === 'pile-01';
  const width = canvas.width = focus ? 1024 : 256;
  const height = canvas.height = focus ? 2048 : 1024;
  const ctx = canvas.getContext('2d');
  const sy = height/(top-bottom), sx=width/(TAU*radius);
  const row = y => (top-y)*sy;
  let seed = 631+Number(obj.id.split('-').at(-1) || 1);
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const coating = ctx.createLinearGradient(0,0,0,height);
  for(const [y,c] of [[top,'#b17823'],[top-1.35,'#e6a223'],[1.45,'#f0b73a'],
      [.28,'#c38b2c'],[-.12,'#926f30'],[-1.20,'#574e35'],[-2.30,'#616653'],
      [-5.8,'#858d81'],[bottom+1.6,'#747b72'],[bottom,'#4a5145']]) {
    coating.addColorStop(T.MathUtils.clamp(row(y)/height,0,1),c);
  }
  ctx.fillStyle = coating;
  ctx.fillRect(0,0,width,height);
  // Overlapping translucent patches form a broken tidal band. Periodic terms
  // meet at the back seam, including at oblique, very close ROV viewpoints.
  for(let x=0;x<width;x++){
    const a=TAU*x/width;
    const edge=.07+.11*Math.sin(8*a)+.06*Math.sin(19*a)+.04*Math.sin(47*a)+.075*random();
    const extent=1.6+.36*Math.sin(5*a)+.18*Math.cos(15*a)+.35*random();
    ctx.fillStyle='rgba(40,55,37,.43)';
    ctx.fillRect(x,row(edge),1,sy*(edge+extent));
    ctx.fillStyle='rgba(41,51,39,.30)';
    ctx.fillRect(x,row(edge-.29),1,sy*(.22+random()*.29));
  }
  // Construction joints with interrupted vertical seams and narrow runoff.
  for(let y=6.9,n=0;y>bottom;y-=5,n++){
    ctx.fillStyle='rgba(34,38,37,.43)';
    ctx.fillRect(0,row(y),width,Math.max(1,.04*sy));
    ctx.fillRect((.18+(n%3)*.325)*width,row(y),1,5*sy);
    ctx.fillStyle='rgba(215,221,197,.4)';
    ctx.fillRect(0,row(y)-1,width,1);
    for(let i=0;i<20;i++){
      const x=random()*width, length=sy*(.1+1.1*random());
      ctx.fillStyle='rgba(86,57,33,.14)';
      ctx.fillRect(x,row(y),Math.max(1,random()*.053*sx),length);
    }
  }
  // Multiscale paint and marine growth. Build up the texture with a few small
  // noise tiles instead of running trigonometry per texel, per turbine.
  const tile=document.createElement('canvas');
  tile.width=tile.height=128;
  const t=tile.getContext('2d'), im=t.createImageData(128,128);
  for(let i=0;i<im.data.length;i+=4){
    const v = Math.floor(random()*255);
    im.data.set([v,v,v,255],i);
  }
  t.putImageData(im,0,0);
  ctx.globalCompositeOperation='soft-light';
  for(const [size,opacity] of [[width*3,.28],[width*.7,.20],[128,.19]]){
    ctx.globalAlpha=opacity;
    for (let y=0;y<height;y+=size) for (let x=0;x<width;x+=size) ctx.drawImage(tile,x,y,size,size);
  }
  ctx.globalCompositeOperation='source-over';
  ctx.globalAlpha=1;
  for(let i=0;i<(focus?8500:1800);i++){
    const y=.19-Math.pow(random(),1.5)*4.4;
    const r=(.012+.037*random())*sx;
    ctx.fillStyle=i%4?'rgba(23,41,29,.32)':'rgba(191,184,135,.55)';
    ctx.fillRect(random()*width,row(y),r,r);
  }
  // Irregular colonies below the tidal belt. Small pale rims also catch
  // raking light via the bump map without expanding the collision cylinder.
  for(let i=0;i<(focus?360:96);i++){
    const cx=random()*width, cy=row(-1.8+random()*(bottom+1.8));
    const scale=.08+random()*.27;
    ctx.fillStyle='rgba(40,57,35,.17)';
    ctx.fillRect(cx,cy,scale*sx*.46,scale*sy*.31);
    for(let j=0;j<(focus?22:7);j++){
      const x=cx+(random()-.5)*scale*sx, y=cy+(random()-.5)*scale*sy;
      const r=.015+random()*.046;
      ctx.fillStyle=j%4?'rgba(52,63,36,.26)':'rgba(196,184,139,.55)';
      ctx.fillRect(x,y,r*sx,r*sy);
    }
  }
  // Stencil duplicated around the circumference for both approach directions.
  const id = obj.id.replace(/^pile-/,'');
  for(const u of [.115,.414,.716,.889]){
    ctx.save();
    ctx.translate(width*u,row(4.36));
    ctx.scale(sx/100,sy/100);
    ctx.textAlign='center';
    ctx.font='bold 88px Arial, sans-serif';
    ctx.fillStyle='#253336';
    ctx.fillText(id,0,20);
    ctx.fillRect(-53,35,106,3);
    ctx.font='bold 20px Arial, sans-serif';
    ctx.fillText('WTG',0,62);
    ctx.restore();
  }
  const map=texture(canvas);
  map.wrapS=T.RepeatWrapping;
  return new T.MeshStandardMaterial({map,bumpMap:map,bumpScale:.035,roughness:.74,metalness:.18});
}

// All turbines sharing a port layout can reuse the same boarding assembly.
const landings = new Map();

// Keep the existing ladder footprint underwater. The paired landing fenders,
// steps, gate and exposed J-tube clamps are mounted above mean sea level.
export function pileDetails(obj, sleeves=[]) {
  const [x,y]=obj.a, r=obj.radius, group=new T.Group(), bits=new Fittings();
  group.name='boat-landing-'+obj.id;
  group.position.set(x,0,-y);
  const ports = sleeves.filter(p=>p.id.startsWith(obj.id+'-')).map(path=>{
    const [px,py]=path.points[1];
    return [px-x,y-py];
  });
  const key=JSON.stringify([r,ports],(_,n)=>typeof n==='number'?+n.toFixed(4):n);
  if(landings.has(key)){
    group.add(landings.get(key).clone());
    return group;
  }
  const ladderZ=r+.155;
  for(const s of [-1,1]){
    const x=s*.30;
    bits.pipe(safety,.043,[x,-4.95,ladderZ],[x,6.52,ladderZ]);
    for(let h=-4.6;h<5.5;h+=1.35) bits.pipe(zinc,.036,[x,h,r-.05],[x,h,ladderZ]);
    const f=s*.91;
    bits.pipe(safety,.17,[f,.04,r+.51],[f,5.49,r+.51],12);
    for(const h of [.39,2.42,4.96]){
      bits.pipe(safety,.125,[f,h,r-.25],[f,h,r+.52]);
      bits.pipe(safety,.095,[f,h+.45,r-.25],[f,h,r+.52]);
    }
    for(let i=0;i<4;i++) bits.band(black,.196,.8+i*1.09,1.03,f,r+.51,12);
  }
  for(let h=-4.89;h<=5.41;h+=.30) bits.pipe(safety,.028,[-.31,h,ladderZ],[.31,h,ladderZ]);
  // A U-shaped landing leaves a clear opening over the lower ladder.
  for(const s of [-1,1]){
    bits.box(safety,.77,.16,1.86,s*.83,5.52,r+.73);
    bits.rail([s*1.19,5.60,r-.15],[s*1.19,5.60,r+1.64]);
    bits.rail([s*1.19,5.60,r+1.64],[s*.43,5.60,r+1.64]);
    bits.pipe(safety,.085,[s*1.04,4.62,r+.47],[s*1.04,5.48,r+1.54]);
    bits.pipe(safety,.043,[s*.33,5.6,r+1.41],[s*.33,10.1,r+1.41]);
  }
  bits.box(safety,.9,.16,1.05,0,5.52,r+1.12);
  for (let h=5.8;h<9.27;h+=.30) bits.pipe(safety,.026,[-.33,h,r+1.41],[.33,h,r+1.41]);
  for(const h of [6.1,7.42,8.75]) for (const s of [-1,1]) {
    bits.pipe(safety,.038,[s*.33,h,r-.05],[s*.33,h,r+1.41]);
  }
  // Use recorded ports. The end-of-string turbine has only one riser.
  for(const [tx,tz] of ports) {
    const wallX=Math.sqrt(Math.max(0,r*r-tz*tz))-.12;
    for(const h of [1.36,4.02,6.75]){
      bits.pipe('#836732',.084,[wallX,h,tz],[tx,h,tz]);
      bits.band('#735a36',.415,h,.13,tx,tz,20);
      bits.band(zinc,.417,h+.063,.025,tx,tz,20);
    }
  }
  const assembly = bits.finish(group,'boarding-ladder-and-clamps');
  landings.set(key,assembly.clone());
  return group;
}

// Closed airfoil sections. Blend the circular pitch bearing into a cambered,
// twisted blade, reducing thickness and adding a slight upwind pre-bend.
function bladeGeometry(){
  // Radius, chord, thickness ratio, twist, distance of the leading edge from the pitch axis.
  const sections=[
    [1.40,1.17,1,0,.50],[2.12,1.19,1,0,.50],[2.85,1.43,.75,14,.44],
    [4.3,2.18,.44,15,.39],[6.7,2.96,.32,13,.34],[8.3,3.07,.28,11,.32],
    [10.7,2.92,.26,9,.31],[14.6,2.61,.23,7,.30],[20,2.18,.21,5,.30],
    [25,1.81,.19,3,.30],[30,1.40,.18,2,.30],[34,1.09,.16,1,.30],
    [36.42,.90,.15,.6,.30],[36.43,.90,.15,.6,.30],[38.35,.66,.15,.4,.30],
    [39.4,.45,.15,.2,.30],[39.88,.27,.15,.1,.30],[40,.08,.15,0,.30]
  ];
  const n=24, pos=[],idx=[],colors=[];
  for(const [r,chord,thickness,twist,axis] of sections){
    const a=T.MathUtils.degToRad(twist),col=new T.Color(r>=36.43?'#cf5439':white);
    const round=T.MathUtils.smoothstep(thickness,.38,1);
    for(let i=0;i<n;i++){
      const theta=i*TAU/n,u=.5-.5*Math.cos(theta);
      const foil=5*thickness*(.2969*Math.sqrt(u)-.126*u-.3516*u*u+.2843*u**3-.1036*u**4);
      const v=(i<=n/2?foil:-foil)+.083*u*(1-u);
      const x=(u-axis)*chord,z=chord*T.MathUtils.lerp(v,.5*Math.sin(theta),round);
      pos.push(x*Math.cos(a)-z*Math.sin(a)+.45*(r/40)**3,r,x*Math.sin(a)+z*Math.cos(a)-1.22*(r/40)**2);
      colors.push(col.r,col.g,col.b);
    }
  }
  const tip=(sections.length-1)*n;
  for(let o=0;o<tip;o+=n)for(let k=0;k<n;k++){
    const i=o+k,j=o+(k+1)%n;
    idx.push(i,j,i+n,j,j+n,i+n);
  }
  for(let k=1;k<n-1;k++)idx.push(0,k+1,k,tip,tip+k,tip+k+1);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(idx);geo.computeVertexNormals();
  return geo;
}

function makeTurbine(){
  const g=new T.Group(),bits=new Fittings(),enamel=metal(white);
  const radiusAt = h => 2.32-(h-9.2)/59.4*1.06;
  solid(g,'tapered-tower',new T.CylinderGeometry(1.26,2.32,59.4,48),enamel,0,38.9,0);
  solid(g,'service-deck',new T.CylinderGeometry(4.19,4.19,.34,64),metal(safety),0,9.05,0);
  bits.band(zinc,4.12,9.23,.045,0,0,64);
  bits.band(pearl,2.51,9.38,.26);
  bits.band('#939fa3',2.54,9.29,.07);
  for(let i=0;i<36;i++){
    const a=i*TAU/36;
    bits.band(zinc,.044,9.53,.068,2.43*Math.sin(a),2.43*Math.cos(a),6);
  }
  // Platform outriggers and real gap in railings above the access ladder.
  const onRim=(a,y,r=4.09)=>[Math.sin(a)*r,y,Math.cos(a)*r];
  const halfGate=.122, end=TAU-halfGate,segments=26;
  for(let k=0;k<=segments;k++){
    const a=halfGate+(end-halfGate)*k/segments;
    bits.pipe(safety,.034,onRim(a,9.24),onRim(a,10.37));
    if(k===0)continue;
    const prev=a-(end-halfGate)/segments;
    for(const h of [9.79,10.37])bits.pipe(safety,.034,onRim(prev,h),onRim(a,h));
    if(k%2===0 && !(a>1.30&&a<2.42)) bits.pipe(safety,.095,onRim(a,7.78,2.96),onRim(a,8.94,4.04));
  }
  for (const h of [17.8,29.5,41.3,53.2,65.1]) bits.band('#b5c3c7',radiusAt(h)+.017,h,.049);
  bits.box(graphite,1.03,2.13,.18,0,10.50,2.29);
  bits.box('#9cadb0',.88,1.98,.09,0,10.50,2.37);
  bits.box(graphite,.22,.056,.065,.23,10.39,2.44);
  bits.box(white,1.38,.10,.6,0,11.64,2.49);
  bits.box(safety,.27,.27,.04,0,11.04,2.43);
  for(const s of [-1,1]){
    bits.pipe(zinc,.031,[s*.59,9.53,2.37],[s*.59,11.36,2.37]);
    for(const h of [9.6,11.3])bits.pipe(zinc,.031,[s*.59,h,2.37],[s*.59,h,2.1]);
  }
  bits.box(zinc,1.2,.16,.48,0,9.34,2.73);
  // Slewing collar, nacelle, recessed cooling vents and roof instrumentation.
  bits.band(graphite,1.405,68.07,.15);
  bits.band(pearl,1.46,68.22,.20);
  const body=new RoundedBoxGeometry(3.91,3.63,8.85,3,.62);
  const p=body.attributes.position;
  for(let i=0;i<p.count;i++){
    const z=p.getZ(i),taper=1-.17*T.MathUtils.smoothstep(z,2.3,4.43);
    p.setXYZ(i,p.getX(i)*taper,p.getY(i)*taper,z);
  }
  body.computeVertexNormals();
  solid(g,'nacelle',body,enamel,0,70,.93);
  for(const sign of [-1,1]){
    bits.box(trim,.039,.23,5.9,sign*1.957,69.35,.19);
    bits.box(graphite,.04,.91,2.23,sign*1.963,70.39,1.95);
    for(let j=0;j<12;j++)bits.box(pearl,.07,.872,.055,sign*1.993,70.39,.946+j*.18);
    for(const z of [-1.71,.26])bits.box('#a1b1b6',.018,2.44,.02,sign*1.961,70,z);
    for(let i=0;i<4;i++) bits.pipe(zinc,.024,[sign*1.04,71.7,-.91+i*1.08],[sign*1.04,72.44,-.91+i*1.08]);
    bits.pipe(zinc,.026,[sign*1.04,72.44,-.91],[sign*1.04,72.44,2.33]);
  }
  bits.box(pearl,1.65,.31,2.65,0,71.946,.75);
  for(let i=0;i<11;i++)bits.box(zinc,1.41,.034,.074,0,72.11,-.36+i*.22);
  bits.pipe(zinc,.056,[0,71.52,3.57],[0,73.96,3.57]);
  bits.pipe(zinc,.043,[-.82,73.64,3.57],[.82,73.64,3.57]);
  bits.pipe(zinc,.024,[.76,73.61,3.57],[.76,74.12,3.57]);
  bits.pipe(white,.038,[.76,73.98,3.29],[.76,73.98,3.97]);
  bits.box(orange,.075,.18,.24,.76,73.98,3.94);
  bits.band(graphite,.20,71.97,.32,0,-1.91,12);
  bits.band('#dc4839',.139,72.23,.22,0,-1.91,12);
  bits.finish(g,'tower-fittings');

  const rotor = new T.Group(), hub = new Fittings();
  rotor.name='rotor';
  rotor.position.set(0,70,-4.58);
  g.add(rotor);
  // Keep a stationary collision box for the hub, not the blades' swept disc.
  solid(g,'main-bearing',new T.CylinderGeometry(1.15,1.14,1.84,32).rotateX(Math.PI/2),metal(pearl),0,70,-3.91);
  hub.part(new T.SphereGeometry(1.59,32,16).scale(1,1,1.31),white,0,0,-.22);
  hub.pipe(graphite,1.27,[0,0,.95],[0,0,1.11],32);
  const blade=bladeGeometry();
  for(let i=0;i<3;i++){
    const a=i*TAU/3;
    hub.part(blade.clone().rotateZ(a),white,0,0,0);
    for(const [r,h,y,col] of [[.694,.53,1.52,pearl],[.694,.06,1.78,graphite],[.646,.3,1.96,white]]){
      hub.part(new T.CylinderGeometry(r,r,h,20).translate(0,y,0).rotateZ(a),col,0,0,0);
    }
  }
  blade.dispose();
  hub.finish(rotor,'pitch-bearings-and-blades');
  return g;
}

// Clone the hierarchy so each unit can turn independently, but keep just one
// copy of its mesh data in GPU memory.
let prototype;
export function turbine(x,z,base=0){
  prototype ??= makeTurbine();
  const group=prototype.clone();
  group.position.set(x,base,z);
  const rotor=group.getObjectByName('rotor');
  rotor.userData.phase = .46 + TAU * (Math.abs(Math.sin(x*.123+z*.037)*631.43)%1);
  rotor.rotation.z=rotor.userData.phase;
  return group;
}

// Collection risers at x=0 and export riser at x=8 enter the slab at +18 m,
// below the switchgear. The independent corner piles continue into the bed.
export function substation(depth){
  const station=new T.Group(),b=new Fittings();
  station.name='offshore-substation';
  station.position.set(1650,0,0);
  station.userData.info={name:'海上升压站',type:'集电回路汇集与海缆送出',position:[1650,0,18]};
  const girder=metal(safety),housing=metal('#e1e4df'),footing=metal('#737d72');
  const base=-depth-5;
  for(const x of [-10,10])for(const z of [-8,8]){
    solid(station,'support',new T.CylinderGeometry(1.36,1.36,17.5-base,28),footing,x,(base+17.5)/2,z);
    b.band(safety,1.39,8.45,17.5,x,z,28);
    b.band('#524d33',1.40,-.64,1.25,x,z,28);
    for(const y of [2.3,12.5,15.5])b.band('#b97e24',1.45,y,.38,x,z,28);
  }
  for(const s of [-1,1]){
    for(const h of [3,13]){
      b.pipe(safety,.28,[-10,h,s*8],[10,h,s*8],12);
      b.pipe(safety,.28,[s*10,h,-8],[s*10,h,8],12);
    }
    for(const sign of [-1,1]){
      b.pipe(safety,.24,[s*10,3,sign*8],[s*10,13,0],12);
      b.pipe(safety,.24,[sign*10,3,s*8],[0,13,s*8],12);
    }
  }
  for(const x of [-12,-8,-4,0,4,8,12]) b.box(safety,.52,1.33,23.5,x,16.86,0);
  for(const z of [-10,-5,0,5,10]) b.box(safety,29,.91,.62,0,16.07,z);
  solid(station,'main-deck',new T.BoxGeometry(30,.96,24),girder,0,17.66,0);
  b.box(zinc,29.84,.08,23.85,0,18.16,0);
  solid(station,'switch-room',new T.BoxGeometry(22,10.6,15.2),housing,-1.25,23.5,0);
  b.box(trim,22.16,.75,15.35,-1.25,19,0);
  b.box(graphite,22.3,.23,15.55,-1.25,28.83,0);
  for(const s of [-1,1]){
    b.rail([-14.8,18.2,s*11.82],[14.8,18.2,s*11.82]);
    b.rail([s*14.8,18.2,-11.82],[s*14.8,18.2,11.82]);
    b.rail([-12.17,28.96,s*7.46],[9.64,28.96,s*7.46]);
    b.rail([-1.25+s*10.9,28.96,-7.46],[-1.25+s*10.9,28.96,7.46]);
    for(let i=0;i<10;i++){
      const x=-11.23+i*2.21;
      b.box(trim,1.82,1.3,.10,x,25.63,s*7.62);
      b.box('#587a88',1.64,1.15,.11,x,25.62,s*7.64);
      b.box(zinc,.082,9.37,.094,x-.99,24.03,s*7.63);
    }
    for(let i=0;i<5;i++){
      const x=-10+3.9*i;
      b.box(graphite,2.61,1.73,.12,x,21.35,s*7.62);
      for(let k=0;k<8;k++)b.box(zinc,2.66,.092,.16,x,20.56+.21*k,s*7.69);
    }
    b.box(safety,22.8,.24,1.28,-1.25,23.35,s*8.19);
    b.rail([-12.57,23.47,s*8.78],[8.64,23.47,s*8.78]);
    b.box(graphite,1.25,2.27,.11,8.38,19.33,s*7.63);
    b.box(pearl,1.1,2.17,.115,8.38,19.33,s*7.65);
    b.box(graphite,1.24,2.29,.11,8.38,24.60,s*7.66);
    b.box(pearl,1.1,2.17,.115,8.38,24.57,s*7.68);
    b.box(trim,.55,.61,.05,8.38,24.95,s*7.74);
    // Angled access stairs serving the lower balcony.
    for(let k=0;k<25;k++) b.box(k===0?zinc:pearl,.31,.09,1.05,3+k*.274,18.28+k*.21,s*9.43);
    for(const z of [8.94,9.92]){
      b.pipe(zinc,.095,[3,18.2,s*z],[9.87,23.34,s*z]);
      const end=z<9?5:6;
      b.pipe(safety,.035,[3,19.3,s*z],[3+1.1*end,19.3+.826*end,s*z]);
      for(let j=0;j<=end;j++)b.pipe(safety,.035,[3+j*1.1,18.2+.826*j,s*z],[3+j*1.1,19.3+.826*j,s*z]);
    }
    b.box(safety,1.62,.21,1.42,9.36,23.35,s*9.38);
    b.rail([10.1,23.47,s*7.63],[10.1,23.47,s*10.02]);
    b.rail([9.6,23.47,s*10.02],[10.1,23.47,s*10.02]);
  }
  for(const z of [-4.8,0,4.8]){
    b.box('#677e7d',2.1,3.9,3,11.14,20.19,z);
    for(let j=0;j<12;j++)b.box(zinc,2.42,3.38,.09,11.14,20.16,z-1.33+j*.24);
    for(const dz of [-.8,0,.8]){
      b.pipe(graphite,.11,[11.24,22.11,z+dz],[11.24,23.62,z+dz]);
      for(let k=0;k<6;k++)b.band(pearl,.205,22.38+.18*k,.077,11.24,z+dz,8);
    }
  }
  for(const x of [-8,-3,2])for(const z of [-3.4,3.4]){
    b.box(pearl,3.2,1.04,4.1,x,29.47,z);
    for(const dz of [-.96,.96]){
      b.band(graphite,.83,30.02,.09,x,z+dz,20);
      b.band(zinc,.16,30.11,.10,x,z+dz,12);
      for(let k=0;k<4;k++)b.box(zinc,1.63,.035,.046,x,30.087,z+dz,k*TAU/8);
    }
  }
  // Radio mast and a short stores crane on the unoccupied deck edge.
  b.pipe(pearl,.125,[6,28.91,-4],[6,37.8,-4]);
  for(const y of [34.2,36.55]){
    b.pipe(pearl,.053,[5,y,-4],[7,y,-4]);
    for(const x of [5,7])b.box(white,.17,.95,.2,x,y+.22,-4);
  }
  b.band('#ca4635',.127,37.93,.22,6,-4,12);
  b.band(safety,.67,20.18,4,13.04,8.8,16);
  b.pipe(safety,.24,[13.04,22,8.8],[15.45,26,9.12]);
  b.pipe(safety,.19,[15.45,26,9.12],[19.1,24.56,9.44]);
  b.pipe(graphite,.026,[19.1,24.56,9.44],[19.1,21.45,9.44]);
  b.band(orange,.13,21.37,.23,19.1,9.44,10);
  b.finish(station,'substation-services');
  return station;
}
