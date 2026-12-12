import * as T from 'three';
// SI metres. A 5x5 study subset, based on Horns Rev 1 spacing and V80 dimensions.
// Routing, substation placement, bathymetry and connection details are illustrative.
export function windfarm(){
 const root=new T.Group(),pickables=[],routes=new T.Group();root.add(routes);
 const mat=(c)=>new T.MeshStandardMaterial({color:c,roughness:.7});
 const steel=mat('#c8d0ca'),yellow=mat('#caa329'),dark=mat('#303d40'),rock=mat('#69776b');
 function tube(a,b,r,m,parent=root){const d=new T.Vector3().subVectors(b,a),o=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),12),m);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());parent.add(o);return o;}
 function box(x,y,z,w,h,d,m,parent=root){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.position.set(x,y,z);parent.add(o);return o;}
 function tag(text,x,y,z){const c=document.createElement('canvas');c.width=512;c.height=96;const ctx=c.getContext('2d');ctx.fillStyle='#092a35dd';ctx.fillRect(0,0,512,96);ctx.fillStyle='#d6eeee';ctx.font='28px sans-serif';ctx.textAlign='center';ctx.fillText(text,256,58);const o=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(c),depthTest:true}));o.position.set(x,y,z);o.scale.set(150,28,1);root.add(o);}
 const centres=[];const angle=7*Math.PI/180;
 for(let row=0;row<5;row++){const line=[];for(let col=0;col<5;col++){
  const x=(col-2)*560+(row-2)*560*Math.sin(angle),z=(row-2)*560*Math.cos(angle);line.push([x,z]);
  const g=new T.Group();root.add(g);const p=new T.Vector3(x,0,z);
  tube(new T.Vector3(x,-30,z),new T.Vector3(x,9,z),2,steel,g);
  tube(new T.Vector3(x,-2,z),new T.Vector3(x,9,z),2.2,yellow,g);
  // Embedded monopile with a broad, low scour-protection apron, not spindly legs.
  const apron=new T.Mesh(new T.CylinderGeometry(12,15,.8,32),rock);apron.position.set(x,-11.7,z);g.add(apron);
  for(let n=0;n<32;n++){const t=n*2.39996,r=5+8*((n*17%31)/31);const stone=new T.Mesh(new T.DodecahedronGeometry(.6+(n%3)*.2),rock);stone.position.set(x+Math.cos(t)*r,-11.1,z+Math.sin(t)*r);g.add(stone);}
  const tower=new T.Mesh(new T.CylinderGeometry(1.1,2,59,16),steel);tower.position.set(x,38.5,z);g.add(tower);
  box(x,70,z,4,3.4,7,steel,g);const hub=new T.Vector3(x,70,z+4);
  tube(new T.Vector3(x,70,z+2),hub,1.5,steel,g);
  for(let k=0;k<3;k++){const a=k*Math.PI*2/3+.2;const blade=new T.Mesh(new T.ConeGeometry(1.2,39,5),steel);blade.position.set(x+Math.sin(a)*20,70+Math.cos(a)*20,z+4);blade.rotation.z=-a;g.add(blade);}
  const platform=new T.Mesh(new T.RingGeometry(2.2,4,32),yellow);platform.rotation.x=-Math.PI/2;platform.position.set(x,8,z);platform.material.side=T.DoubleSide;g.add(platform);
  for(let n=0;n<16;n++){const a=n*Math.PI/8; tube(new T.Vector3(x+3.8*Math.cos(a),8,z+3.8*Math.sin(a)),new T.Vector3(x+3.8*Math.cos(a),9.2,z+3.8*Math.sin(a)),.045,steel,g);}
  const rail=new T.Mesh(new T.TorusGeometry(3.8,.045,6,32),steel);rail.rotation.x=Math.PI/2;rail.position.set(x,9.2,z);g.add(rail);
  for(const dx of [-.4,.4])tube(new T.Vector3(x+dx,-1,z+2.4),new T.Vector3(x+dx,8,z+2.4),.055,yellow,g);
  for(let y=0;y<8;y+=.35)tube(new T.Vector3(x-.4,y,z+2.4),new T.Vector3(x+.4,y,z+2.4),.04,yellow,g);
  // Two protected cable entries: buried array cables rise only at the foundation.
  for(const side of [-1,1]){const pts=[new T.Vector3(x+side*5,-12,z),new T.Vector3(x+side*2.7,-10,z),new T.Vector3(x+side*2.7,4,z)];for(let j=1;j<pts.length;j++)tube(pts[j-1],pts[j],.18,dark,g);}
  g.userData.info={name:`WF-${row+1}${col+1} · 单桩风机`,type:'560 m 阵列 / 80 m 叶轮 / 70 m 轮毂；基础细节为工程示意',position:[x,-z,-12]};g.userData.farmCentre=p;pickables.push(g);tag(`WF-${row+1}${col+1}`,x,124,z);
 }centres.push(line);}
 // Electrically grouped radial strings; these are collector circuits, not series-connected generators.
 const station=new T.Vector3(1700,0,-300);
 for(let row=0;row<5;row++){
  const points=centres[row].map(([x,z])=>new T.Vector3(x,-11.8,z));points.push(new T.Vector3(1500+row*20,-11.8,points.at(-1).z),new T.Vector3(1500+row*20,-11.8,station.z),new T.Vector3(station.x,-11.8,station.z));
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points),new T.LineBasicMaterial({color:new T.Color().setHSL(.46+row*.035,.7,.6)}));routes.add(line);
 }
 for(const dx of [-10,10])for(const dz of [-8,8])tube(new T.Vector3(station.x+dx,-22,station.z+dz),new T.Vector3(station.x+dx,18,station.z+dz),1.4,steel);
 box(station.x,20,station.z,30,4,24,yellow);box(station.x,27,station.z,24,10,18,steel);tag('海上升压站 · 示意位置',station.x,70,station.z);
 const exportPoints=[new T.Vector3(1700,-11.8,-300),new T.Vector3(2100,-11.8,-300),new T.Vector3(2600,-11.8,-1000)];routes.add(new T.Line(new T.BufferGeometry().setFromPoints(exportPoints),new T.LineBasicMaterial({color:'#ffb454'})));tag('送出海缆 → 陆上电网',2450,20,-850);
 const seabed=new T.Mesh(new T.PlaneGeometry(9000,9000),mat('#64786e'));seabed.rotation.x=-Math.PI/2;seabed.position.y=-12.5;root.add(seabed);
 const water=new T.Mesh(new T.PlaneGeometry(9000,9000),new T.MeshStandardMaterial({color:'#176476',transparent:true,opacity:.38,roughness:.25,side:T.DoubleSide,depthWrite:false}));water.rotation.x=-Math.PI/2;root.add(water);
 tag('560 m 相邻机位间距 · 5×5 研究子阵列',0,10,1500);
 return {root,pickables,routes,water};
}
