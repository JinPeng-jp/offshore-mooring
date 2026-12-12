import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';
import * as Scenery from './scenery.js';
import * as Marine from './marine.js';
import { atmosphereSky, sunDirection } from './light-field.js';
import { reflectInWater, SeaReflection } from './reflection.js';
import { seabedDetails, woodland } from './landscape.js';
import { pileDetails, pileMaterial, substation, turbine } from './facilities.js';
import { vessel } from './workboat.js';
import { shoreBase } from './harbor.js';

import { CameraGuard } from './camera-guard.js';
import { surfaceFor } from './seabed-surface.js';
import { mergeGeometries } from './vendor/BufferGeometryUtils.js';
import { Line2 } from './vendor/Line2.js';
import { LineGeometry } from './vendor/LineGeometry.js';
import { LineMaterial } from './vendor/LineMaterial.js';

// Coordinate convention follows TopoWing's ENU -> Three.js mapping.
const vector = p => new THREE.Vector3(p[0], p[2], -p[1]);

function material(color, extra={}) { return new THREE.MeshStandardMaterial({color, roughness:.65, ...extra}); }
function label(text, color='#b7d4df', size=5) {
  const c=document.createElement('canvas'); c.width=512; c.height=96;
  const ctx=c.getContext('2d');ctx.fillStyle='rgba(8,24,35,.8)';ctx.roundRect(0,0,512,96,15);ctx.fill();
  ctx.fillStyle=color;ctx.font='400 40px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,256,48);
  const texture=new THREE.CanvasTexture(c);const s=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,depthTest:true,transparent:true}));s.scale.set(size*4,size*.75,1);return s;
}
function cylinder(a,b,r,color,segments=16) {
  const av=vector(a), bv=vector(b), d=bv.clone().sub(av);
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d.length(),segments), material(color));
  mesh.position.copy(av.add(bv).multiplyScalar(.5));mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());mesh.castShadow=true;return mesh;
}
function line(points,color,width=1) {const g=new THREE.BufferGeometry().setFromPoints(points.map(vector));return new THREE.Line(g,new THREE.LineBasicMaterial({color,linewidth:width,transparent:true,opacity:.9}));}
function wideLine(color,width){const g=new LineGeometry();g.setPositions([0,0,0,0,0,0]);const m=new LineMaterial({color,linewidth:width,fog:false,depthTest:true,depthWrite:false,transparent:true,opacity:1});const o=new Line2(g,m);o.frustumCulled=false;return o;}
function updateWideLine(line,points){if(!line)return;const count=Math.max(0,points.length/3-1);if(!line.capacity||count>line.capacity){line.capacity=Math.max(64,2**Math.ceil(Math.log2(Math.max(1,count))));const geometry=new LineGeometry();geometry.setPositions(new Float32Array((line.capacity+1)*3));line.geometry.dispose();line.geometry=geometry;}const data=line.geometry.attributes.instanceStart.data;for(let i=0;i<count;i++)for(let j=0;j<6;j++)data.array[i*6+j]=points[i*3+j];line.geometry.instanceCount=count;data.needsUpdate=true;}
function dispose(root){root.traverse(o=>{o.geometry?.dispose(); if(o.material){for(const m of (Array.isArray(o.material)?o.material:[o.material])){for(const value of Object.values(m)){if(value?.isCanvasTexture)value.dispose();}m.dispose();}}});}
export class Viewport {
 constructor(container,onPick){
  this.container=container;this.onPick=onPick;this.pickables=[];this.scene=new THREE.Scene();this.scene.background=new THREE.Color('#6a9da9');this.scene.fog=new THREE.Fog('#6a9da9',160,340);
  this.camera=new THREE.PerspectiveCamera(43,1,.1,1000);
  this.renderer=new THREE.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});this.renderer.setPixelRatio(Math.min(devicePixelRatio,2));this.renderer.outputColorSpace=THREE.SRGBColorSpace;this.renderer.toneMapping=THREE.ACESFilmicToneMapping;this.renderer.toneMappingExposure=.97;this.renderer.shadowMap.enabled=true;this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;container.prepend(this.renderer.domElement);
  this.controls=new OrbitControls(this.camera,this.renderer.domElement);this.controls.enableDamping=true;this.controls.screenSpacePanning=true;this.followRov=true;this.controls.minDistance=1.2;this.controls.maxDistance=260;this.controls.maxPolarAngle=Math.PI*.94;
  this.scene.add(new THREE.HemisphereLight('#b3e2e7','#183a3b',.8));this.env=Marine.environment(this.renderer);this.scene.environment=this.env.texture;this.scene.environmentIntensity=.75;const sun=new THREE.DirectionalLight('#ffe1ae',2.7);sun.position.set(-35,65,35);sun.castShadow=true;sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-85,right:85,top:85,bottom:-85,near:1,far:240});sun.shadow.bias=-.0003;sun.shadow.normalBias=.08;this.scene.add(sun);this.sun=sun;this.scene.add(sun.target);const fill=new THREE.DirectionalLight('#59cbd5',.55);fill.position.set(30,-10,-30);this.scene.add(fill);
  this.staticGroup=new THREE.Group();this.dynamic=new THREE.Group();this.scene.add(this.staticGroup,this.dynamic);
  this.sky=atmosphereSky();this.scene.add(this.sky);
  this.day=new THREE.Color('#cfdee6');this.deep=new THREE.Color('#073240');
  this.reflection=new SeaReflection();
  this.scene.children.filter(o=>o.isLight).forEach(reflectInWater);
  this.view='overview';this.gridVisible=false;this.waterVisible=true;this.trailVisible=true;this.guidesVisible=true;
  const resize=()=>{const {width,height}=container.getBoundingClientRect();this.camera.aspect=width/height;this.camera.updateProjectionMatrix();this.renderer.setSize(width,height);};new ResizeObserver(resize).observe(container);resize();
  this.labelLayer=document.createElement('div');this.labelLayer.className='task-label-layer';container.append(this.labelLayer);this.labels=[];
  let pointer;
  this.renderer.domElement.addEventListener('pointerdown',e=>pointer=[e.clientX,e.clientY]);
  this.renderer.domElement.addEventListener('pointerup',e=>{if(e.button!==0||this.navigationMode==='pan'||e.shiftKey||!pointer||Math.hypot(e.clientX-pointer[0],e.clientY-pointer[1])>4)return;const b=this.renderer.domElement.getBoundingClientRect();const ray=new THREE.Raycaster();ray.setFromCamera(new THREE.Vector2((e.clientX-b.left)/b.width*2-1,-(e.clientY-b.top)/b.height*2+1),this.camera);const hit=ray.intersectObjects(this.pickables,true)[0];if(hit){let o=hit.object;while(o&&!o.userData.info)o=o.parent;if(o){this.onPick(o.userData.info);if(o.userData.farmCentre){this.controls.target.copy(o.userData.farmCentre).add(new THREE.Vector3(0,12,0));this.camera.position.copy(this.controls.target).add(new THREE.Vector3(45,18,65));this.followToggle(false);this.guard?.reset(this.camera.position);this.controls.update();this.updateShadow();}}}});
  this.renderer.setAnimationLoop(t=>this.render(t));
 }
 render(t){
  const time=Marine.clock.value=t*.001;
  for(const rotor of this.rotors||[])rotor.rotation.z=rotor.userData.phase+time*.60;
  this.controls.update();
  if(this.guard)this.camera.position.copy(this.guard.constrain(this.camera.position));
  this.camera.lookAt(this.controls.target);
  this.camera.updateMatrixWorld();
  const eye=this.camera.position;
  this.sky.position.copy(eye);
  const sub=1-THREE.MathUtils.smoothstep(eye.y,-.4,.2);
  this.scene.background.copy(this.day).lerp(this.deep,sub);
  this.scene.fog.color.copy(this.scene.background);
  const close=this.view==='cinematic'||this.view==='rov';
  this.scene.fog.near=THREE.MathUtils.lerp(this.view==='shore'?330:850,close?6:19,sub);
  this.scene.fog.far=THREE.MathUtils.lerp(this.view==='shore'?2780:6200,close?114:162,sub);
  // Avoid drawing the entire farm once its contrast has fallen to zero.
  const far=sub===1&&!this.gridVisible?this.scene.fog.far*1.2:15000;
  if(this.camera.far!==far){this.camera.far=far;this.camera.updateProjectionMatrix();}
  if(this.atmosphere)this.atmosphere.visible=sub>.15;
  if(this.lampGlow){
    const toEye=eye.clone().sub(this.rov.position);
    const forward=new THREE.Vector3(0,0,-1).applyQuaternion(this.rov.quaternion);
    const fade=1-THREE.MathUtils.smoothstep(toEye.length(),4,24);
    this.lampGlow.opacity=fade*THREE.MathUtils.smoothstep(toEye.normalize().dot(forward),.14,.9);
  }
  for(const l of [this.trail,this.trailOutline,this.cableLine])l?.material.resolution.set(this.container.clientWidth,this.container.clientHeight);
  if(this.cableLine){
    this.cableLine.visible=this.guidesVisible;
    this.cableLine.material.opacity=this.waterVisible?1-.75*THREE.MathUtils.smoothstep(eye.y,0,65):1;
  }
  if(this.gridOverlay?.visible)for(const l of this.gridOverlay.children)l.material.resolution.set(this.container.clientWidth,this.container.clientHeight);
  if(this.water?.visible){
    this.water.material.uniforms.ship.value.copy(this.vessel.position);
    this.reflection.render(this.renderer,this.scene,this.camera,time);
  }
  if(this.aprons)for(const patch of this.aprons.children){
    const range=patch.name==='shingle'?135:350;
    patch.visible=eye.distanceToSquared(patch.boundingSphere.center)<range*range;
  }
  if(this.woods)this.woods.visible=eye.x>500;
  this.updateLabels();
  this.renderer.render(this.scene,this.camera);
 }
 build(data){
  this.guard=null;this.labels=[];this.summary=null;this.labelLayer.replaceChildren();this.data=data;this.rotors=[];this.aprons=this.woods=null;dispose(this.staticGroup);this.staticGroup.clear();dispose(this.dynamic);this.dynamic.clear();this.pickables=[];this.taskMeshes={};this.trailPoints=[];
  const group=this.staticGroup;
  const surface=surfaceFor(data),{xs,zs,heights}=surface,nx=xs.length,nz=zs.length;
  const vertices=[],uvs=[],indices=[];
  for(let r=0;r<nz;r++)for(let c=0;c<nx;c++){vertices.push(xs[c],heights[r*nx+c],zs[r]);uvs.push((xs[c]+64)/128,(56-zs[r])/112);}
  for(let r=0;r<nz-1;r++)for(let c=0;c<nx-1;c++){const a=r*nx+c,b=a+nx,d=a+1;indices.push(a,b,d,b,b+1,d);}
  // Seal the outside perimeter down to a bottom; there is no second plane
  // beneath the operational area that could show through the edge.
  const rim=[];for(let c=0;c<nx;c++)rim.push(c);for(let r=1;r<nz;r++)rim.push(r*nx+nx-1);for(let c=nx-2;c>=0;c--)rim.push((nz-1)*nx+c);for(let r=nz-2;r>0;r--)rim.push(r*nx);
  const bottom=-data.depth-60;
  for(let i=0;i<rim.length;i++){const a=rim[i],b=rim[(i+1)%rim.length],j=vertices.length/3;vertices.push(vertices[a*3],bottom,vertices[a*3+2],vertices[b*3],bottom,vertices[b*3+2]);uvs.push(0,0,1,0);indices.push(a,b,j,b,j+1,j);}
  const centre=vertices.length/3;vertices.push(0,bottom,0);uvs.push(.5,.5);const bottomStart=nx*nz;for(let i=0;i<rim.length;i++)indices.push(centre,bottomStart+i*2,bottomStart+i*2+1);
  const terrain=new THREE.BufferGeometry();terrain.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));terrain.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));terrain.setIndex(indices);terrain.computeVertexNormals();
  const bedMaterial=Marine.wetMaterial('rock_ground',24);
  const bed=new THREE.Mesh(terrain,bedMaterial);bed.name='continuous-seabed';bed.userData.cameraIgnore=true;bed.receiveShadow=true;this.seabed=bed;group.add(bed);
  this.water=Marine.ocean(!!data.coast,this.reflection.uniforms);this.water.userData.cameraIgnore=true;this.water.visible=this.waterVisible;this.water.renderOrder=2;group.add(this.water);
  this.atmosphere=Marine.atmosphere(data.depth);this.atmosphere.userData.cameraIgnore=true;group.add(this.atmosphere);
  this.guides=new THREE.Group();this.guides.userData.cameraIgnore=true;group.add(this.guides);this.guides.visible=this.guidesVisible;

  for(const obj of data.obstacles){const colors={pile:'#b7b7a0',j_tube:'#d7a24e',sea_cable:'#283c40',jacket:'#bca46c'};const m=obj.kind==='rock'?Marine.rock(obj):cylinder(obj.a,obj.b,obj.radius,colors[obj.kind]||'#8ea4a8',obj.kind==='pile'?64:16);m.receiveShadow=true;if(obj.kind==='pile'){m.material=pileMaterial(obj);
    const access=pileDetails(obj,data.infrastructure?.sleeves);
    group.add(access);reflectInWater(m);reflectInWater(access);}if(obj.kind==='pile')m.userData.farmCentre=vector([obj.a[0],obj.a[1],0]);m.userData.info={name:obj.id,type:obj.kind,radius:obj.radius,a:obj.a,b:obj.b};if(data.infrastructure&&['j_tube','sea_cable'].includes(obj.kind)){m.visible=false;}group.add(m);if(m.visible)this.pickables.push(m);}
  for(const obj of data.obstacles.filter(o=>o.kind==='pile'))this.turbine(obj.a[0],obj.a[1]);
  if(data.infrastructure||data.id==='windfarm'){
   const station=substation(data.depth);group.add(station);reflectInWater(station);
   const stationLabel=label('海上升压站 · 示意','#f0d998',8);stationLabel.position.set(1650,42,0);this.guides.add(stationLabel);
   this.aprons=seabedDetails(surface,data.obstacles,data.infrastructure?.sleeves);group.add(this.aprons);
  }
  this.gridOverlay=new THREE.Group();this.gridOverlay.name='buried-cable-xray';this.gridOverlay.userData.cameraIgnore=true;this.gridOverlay.visible=this.gridVisible;group.add(this.gridOverlay);
  if(data.infrastructure){
   const cableGroup=new THREE.Group();cableGroup.name='electrical-cable-network';cableGroup.userData.cameraIgnore=true;group.add(cableGroup);
   for(const path of [...data.infrastructure.edges,...data.infrastructure.sleeves]){
    const sleeve=!path.radius,geometries=[];
    for(let i=1;i<path.points.length;i++){const a=path.points[i-1],b=path.points[i];if(vector(a).distanceTo(vector(b))<1e-6)continue;const m=cylinder(a,b,sleeve?.38:path.radius,sleeve?'#be9d48':'#26363a',10);m.updateMatrix();geometries.push(m.geometry.applyMatrix4(m.matrix));m.material.dispose();}
    const geo=mergeGeometries(geometries);for(const x of geometries)x.dispose();if(!geo)continue;
    const mesh=new THREE.Mesh(geo,material(sleeve?'#c2a14a':'#26363a',{roughness:.8}));mesh.name=path.id;mesh.receiveShadow=true;mesh.userData.info={name:path.id,type:sleeve?'J 形保护管':path.kind==='array'?'埋地集电海缆':'送出缆 · 海陆连接'};cableGroup.add(mesh);
    if(!sleeve){const route=wideLine(path.kind==='array'?'#43b6e8':'#efac4b',2);route.material.depthTest=false;route.material.opacity=.8;route.renderOrder=8;updateWideLine(route,path.points.flatMap(p=>vector(p).toArray()));this.gridOverlay.add(route);}
   }
  }
  if(data.coast){const shore=shoreBase(surface);reflectInWater(shore);
   this.woods=woodland(surface);group.add(this.woods);
   shore.userData.info={name:'岸基专家中心与运维港',type:'合成岸线 · 港区 / 远程诊断 / 岸上变电设施',position:data.coast.expert_center};group.add(shore);this.pickables.push(shore);const tag=label('岸基专家中心','#d7e9df',8);tag.position.set(3150,37,-800);this.guides.add(tag);}
  for(const station of data.stations){const ring=new THREE.Mesh(new THREE.RingGeometry(5.8,6,64),new THREE.MeshBasicMaterial({color:'#58baa9',transparent:true,opacity:.55,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.copy(vector([station.position[0],station.position[1],.15]));this.guides.add(ring);const tag=label(station.id+' · 驻位','#80d8c2',2);tag.position.copy(vector([station.position[0],station.position[1]+7,1]));this.guides.add(tag);}
  for(const task of data.tasks){const g=new THREE.Group();g.position.copy(vector(task.position));const sphere=new THREE.Mesh(new THREE.SphereGeometry(.65,16,12),material('#76aef5',{emissive:'#294b70',emissiveIntensity:.5,fog:false}));const ring=new THREE.Mesh(new THREE.TorusGeometry(1.2,.07,8,32),new THREE.MeshBasicMaterial({color:'#76aef5'}));ring.rotation.x=Math.PI/2;g.add(sphere,ring);const tag=document.createElement('button');tag.className='task-map-label';tag.textContent=task.id+' · '+task.name;tag.title=task.name+' / 深度 '+(-task.position[2]).toFixed(1)+' m';tag.onclick=()=>this.onPick(g.userData.info);this.labelLayer.append(tag);this.labels.push({id:task.id,element:tag,position:vector(task.position)});g.userData.info={name:task.name,type:'巡检目标',position:task.position,service_s:task.service_s};this.guides.add(g);this.pickables.push(g);this.taskMeshes[task.id]={sphere,ring};}
  this.initLabels();
  this.vessel=this.makeVessel();reflectInWater(this.vessel);
  this.water.material.uniforms.beam.value=this.vessel.userData.dimensions.beam;
  this.water.material.uniforms.loa.value=this.vessel.userData.dimensions.length;
  this.dynamic.add(this.vessel);this.rov=this.makeROV();this.dynamic.add(this.rov);
  this.tether=new THREE.Group();this.tether.frustumCulled=false;this.dynamic.add(this.tether);
  this.trailOutline=wideLine('#092b35',6);this.trailOutline.renderOrder=3;this.trail=wideLine('#5bffe0',3);this.trail.renderOrder=4;this.cableLine=wideLine('#ffc96a',2);this.cableLine.renderOrder=3;this.dynamic.add(this.trailOutline,this.trail,this.cableLine);this.trailToggle(this.trailVisible);
  this.setFrame({rov:data.anchor,vessel:data.vessel,tether:[data.anchor,data.anchor],tasks:[]},[]);Marine.applyUnderwater(this.staticGroup);Marine.applyUnderwater(this.rov);Marine.applyUnderwater(this.vessel);this.guard=new CameraGuard(data,this.staticGroup,this.vessel,this.rov);this.setView(this.view);

 }
 turbine(x,y,base=0){const g=turbine(x,-y,base);this.rotors.push(g.getObjectByName('rotor'));reflectInWater(g);g.userData.info={name:"单桩风机",type:"统一场景 · 70 m 轮毂 / 约80 m 叶轮",position:[x,y,0]};g.userData.farmCentre=vector([x,y,0]);this.staticGroup.add(g);this.pickables.push(g);}
 makeVessel(){const g=vessel(this.data.vessel_dimensions);g.userData.info={name:'海上作业母船',type:`${g.userData.dimensions.length} × ${g.userData.dimensions.beam} m 工作船 · 月池 / 绞车 / 起重机（外观示意）`};this.pickables.push(g);return g;}
 makeROV(){const g=Scenery.rov();g.name='rov-01';this.lampGlow=g.getObjectByName('lamp-halo').material;g.userData.info={name:'ROV 01',type:'系留巡检机器人 · 外观示意'};this.pickables.push(g);return g;}
 setFrame(frame,trail){if(!this.rov)return;const old=this.rov.position.clone();this.rov.position.copy(vector(frame.rov));const delta=this.rov.position.clone().sub(old);if(Number.isFinite(frame.yaw_rad)){this.rov.rotation.set(0,frame.yaw_rad-Math.PI/2,0);}else if(delta.length()>1e-6){const yaw=Math.atan2(-delta.x,-delta.z),q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);const now=performance.now(),dt=Math.min(.1,(now-(this.poseTime||now-16))/1000);this.rov.quaternion.slerp(q,1-Math.exp(-12*dt));this.poseTime=now;}
 this.vessel.position.copy(vector(frame.vessel));const count=frame.tether.length-1;
 while(this.tether.children.length<count){const m=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,1,8),material('#d5b662'));this.tether.add(m);}
 this.tether.children.forEach((m,i)=>{m.visible=i<count;if(!m.visible)return;const a=vector(frame.tether[i]),b=vector(frame.tether[i+1]),d=b.clone().sub(a),len=d.length();m.visible=len>.0001;if(!m.visible)return;m.position.copy(a.add(b).multiplyScalar(.5));m.scale.y=len;m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());});
 updateWideLine(this.cableLine,frame.tether.flatMap(p=>vector(p).toArray()));
 const points=(trail.length>1?trail:[frame.rov,frame.rov]).flatMap(p=>vector(p).toArray());updateWideLine(this.trail,points);updateWideLine(this.trailOutline,points);
 for(const t of frame.tasks){const m=this.taskMeshes[t.id];if(!m)continue;const color=t.state==='complete'?'#51d4b4':t.state==='active'?'#f1b455':t.state==='failed'?'#f8806a':t.state==='reinspect'?'#bd91ec':'#76aef5';m.sphere.material.color.set(color);m.ring.material.color.set(color);const label=this.labels.find(l=>l.id===t.id);if(label)label.element.dataset.state=t.state;}
 if(this.followRov){this.controls.target.add(delta);this.camera.position.add(delta);this.updateShadow();}}
 initLabels(){
  if(!this.labels.length)return;
  const centre=new THREE.Vector3();
  for(const l of this.labels)centre.add(l.position);
  centre.divideScalar(this.labels.length);
  const button=document.createElement('button');
  button.className='task-map-label task-summary';
  button.textContent=this.labels.length+' 个巡检点';
  button.title='进入水下查看各巡检点';
  button.onclick=()=>this.container.querySelector('[data-view="underwater"]').click();
  this.labelLayer.append(button);
  this.summary={element:button,position:centre};
  for(const l of [...this.labels,this.summary]){
    const leader=document.createElement('span');
    leader.className='task-leader';
    this.labelLayer.prepend(leader);
    l.leader=leader;
    l.element.hidden=leader.hidden=true;
  }
 }
 updateLabels(){
  if(!this.summary)return;
  const w=this.container.clientWidth,h=this.container.clientHeight;
  const eye=this.camera.position;
  const compact=eye.y>0&&eye.distanceTo(this.summary.position)>145;
  const used=[];
  const origin=this.container.getBoundingClientRect();
  const controls=this.container.querySelectorAll('.view-toolbar .segmented,.camera-navigation,.view-switches,.scene-caption,.physics-status,.grid-note:not([hidden])');
  for(const el of controls){
    const b=el.getBoundingClientRect();
    used.push({x:b.x-origin.x+b.width/2,y:b.y-origin.y+b.height/2,width:b.width,height:b.height});
  }
  const entries=[...this.labels,this.summary];
  if(!compact)entries.sort((a,b)=>Number(b.element.dataset.state==='active')-Number(a.element.dataset.state==='active'));
  for(const l of entries){
    const hide=()=>{l.element.hidden=true;l.leader.hidden=true;};
    if(!this.guidesVisible||compact!==(l===this.summary)){hide();continue;}
    const p=l.position.clone().project(this.camera);
    if(p.z<=-1||p.z>=1||Math.abs(p.x)>.975||Math.abs(p.y)>.955||
      (!compact&&this.guard?.occluded(eye,l.position))){hide();continue;}
    const ax=(p.x*.5+.5)*w,ay=(-p.y*.5+.5)*h;
    l.element.hidden=false;
    const width=l.element.offsetWidth,height=l.element.offsetHeight;
    const side=width/2+23;
    // Keep callouts outside the work area, with a leader ending on the
    // projected survey point even when a neighbouring tag shifts the text.
    const sign=ax>=w/2?1:-1;
    const options=compact?[[side+30,-12],[-side-30,-14],[0,39]]:
      [[0,-height/2-12],[sign*side,-14],[-sign*side,-14],[0,height/2+13],[side,25],[-side,25],[side,56],[-side,56]];
    let placed=false;
    for(const [dx,dy] of options){
      const x=ax+dx,y=ay+dy;
      if(x<width/2+5||x>w-width/2-5||y<height/2+5||y>h-height/2-5)continue;
      if(used.some(r=>Math.abs(r.x-x)<(r.width+width)/2+5&&Math.abs(r.y-y)<(r.height+height)/2+4))continue;
      l.screen={x,y,width,height,ax,ay};
      l.element.style.left=x+'px';l.element.style.top=y+'px';
      l.leader.style.cssText='left:'+ax+'px;top:'+ay+'px;width:'+Math.hypot(dx,dy)+'px;transform:rotate('+Math.atan2(dy,dx)+'rad)';
      l.leader.hidden=false;
      used.push(l.screen);placed=true;break;
    }
    if(!placed)hide();
  }
 }
 navigation(mode){this.navigationMode=mode;this.controls.mouseButtons.LEFT=mode==='pan'?THREE.MOUSE.PAN:THREE.MOUSE.ROTATE;this.controls.touches.ONE=mode==='pan'?THREE.TOUCH.PAN:THREE.TOUCH.ROTATE;this.renderer.domElement.style.cursor=mode==='pan'?'move':'grab';}
 followToggle(value){this.followRov=value;const toggle=this.container.querySelector('#follow-camera');if(toggle)toggle.checked=value;}
 panScreen(dx,dy){
  // Move both eye and target along the screen plane, preserving orbit distance.
  this.camera.updateMatrixWorld();const distance=this.camera.position.distanceTo(this.controls.target);
  const scale=2*distance*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))/Math.max(1,this.container.clientHeight);
  const shift=new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld,0).multiplyScalar(dx*scale);
  shift.add(new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld,1).multiplyScalar(dy*scale));
  this.controls.target.add(shift);this.camera.position.add(shift);this.controls.update();
 }
 centerOnRov(){if(!this.rov)return;const offset=this.rov.position.clone().sub(this.controls.target);this.controls.target.add(offset);this.camera.position.add(offset);if(this.guard)this.camera.position.copy(this.guard.reset(this.camera.position));this.controls.update();}
 focusTask(id){this.setView('underwater');this.followToggle(false);const task=this.data.tasks.find(t=>t.id===id);if(!task)return;const p=vector(task.position);this.controls.target.copy(p);this.camera.position.copy(p.clone().add(new THREE.Vector3(8,4,9)));if(this.guard)this.camera.position.copy(this.guard.reset(this.camera.position));this.view='underwater';this.updateShadow();this.controls.update();}
 setView(view){if(view==='shore'&&!this.data?.coast)view='overview';this.view=view;this.camera.far=15000;this.camera.updateProjectionMatrix();this.controls.maxDistance=6000;this.followToggle(view==='rov'||view==='cinematic');const depth=this.data?.depth||36;let target=new THREE.Vector3(0,25,-3),eye=new THREE.Vector3(170,110,240);if(view==='vessel'&&this.vessel){target.copy(this.vessel.position).add(new THREE.Vector3(0,2,0));eye.copy(target).add(new THREE.Vector3(44,21,44));}if(view==='shore'){target.set(3090,10,-830);eye.set(2820,152,-566);}if(view==='underwater'){target.set(4,-depth*.62,-2);eye.set(41,-depth*.444,54);}if(view==='top'){target.set(0,-10,0);eye.set(0,150,.1);}if((view==='rov'||view==='cinematic')&&this.rov){target=this.rov.position.clone();eye=target.clone().add(view==='cinematic'?new THREE.Vector3(-.98,-.32,-1.59):new THREE.Vector3(1.1,.15,-1.65));target.y-=.025;}const underwater=view==='underwater'||view==='rov'||view==='cinematic';this.scene.background.set(underwater?'#164956':'#6a9da9');this.scene.fog.color.copy(this.scene.background);this.scene.fog.near=underwater?45:160;this.scene.fog.far=underwater?160:340;this.controls.target.copy(target);this.camera.position.copy(eye);this.updateShadow();this.controls.enableDamping=false;this.controls.update();this.controls.enableDamping=true;if(this.guard)this.camera.position.copy(this.guard.reset(this.camera.position));}
 updateShadow(){
  const close=this.view==='cinematic'||this.view==='rov';
  const center=close&&this.rov?this.rov.position:this.controls.target;
  this.sun.target.position.copy(center);
  this.sun.position.copy(center).addScaledVector(sunDirection,420);
  const size=close?9:this.view==='shore'?235:this.view==='vessel'?39:90;
  Object.assign(this.sun.shadow.camera,{left:-size,right:size,top:size,bottom:-size,near:1,far:920});
  this.sun.shadow.camera.updateProjectionMatrix();
  this.sun.shadow.bias=close?-.000006:-.000055;
  this.sun.shadow.normalBias=close?.009:.049;
 }
 previewPose(){const p=[-12,-10,-this.data.depth+2];this.setFrame({rov:p,vessel:this.data.vessel,tether:[this.data.anchor,p],tasks:[]},[]);this.rov.rotation.y=.25;this.setView(this.view);}
 gridToggle(value){this.gridVisible=value;if(this.gridOverlay)this.gridOverlay.visible=value;const note=document.getElementById('grid-note');if(note)note.hidden=!value;}
 guidesToggle(value){this.guidesVisible=value;if(this.guides)this.guides.visible=value;this.updateLabels();}
 waterToggle(value){this.waterVisible=value;if(this.water)this.water.visible=value;}
 trailToggle(value){this.trailVisible=value;if(this.trail)this.trail.visible=value;if(this.trailOutline)this.trailOutline.visible=value;}
 screenshot(){this.render(performance.now());const c=document.createElement('canvas'),src=this.renderer.domElement;c.width=src.width;c.height=src.height;const ctx=c.getContext('2d');ctx.drawImage(src,0,0);const scale=c.width/this.container.clientWidth;ctx.scale(scale,scale);ctx.font='12px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';ctx.textAlign='center';for(const l of [...this.labels,this.summary]){
    if(!l||l.element.hidden||!l.screen)continue;
    const {x,y,width,height,ax,ay}=l.screen;
    ctx.strokeStyle='#acdeed';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ax,ay);ctx.stroke();
    ctx.fillStyle='#acdeed';ctx.beginPath();ctx.arc(ax,ay,2.5,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#193443';ctx.fillRect(x-width/2,y-height/2,width,height);
    ctx.fillStyle='#e2edf3';ctx.fillText(l.element.textContent,x,y+4);
  }
  return c.toDataURL('image/png');
 }
}
