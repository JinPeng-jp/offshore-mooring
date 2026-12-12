import * as T from 'three';
import { heightAt } from './seabed-surface.js';
import { wetMaterial } from './marine.js';

function generator(seed){
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}
function batch(geometry,material,matrices,colors){
  const mesh=new T.InstancedMesh(geometry,material,matrices.length);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.userData.cameraIgnore=true;
  for(let i=0;i<matrices.length;i++){
    mesh.setMatrixAt(i,matrices[i]);
    mesh.setColorAt(i,colors[i]);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

export function seabedDetails(surface,obstacles,sleeves=[]){
  const group=new T.Group(),rand=generator(24809);
  group.name='graded-rock-protection';
  group.userData.cameraIgnore=true;
  const rock=new T.IcosahedronGeometry(1,0);
  const pos=rock.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const k=.95+.17*Math.sin(x*11.5+y*12+z*8.3);
    pos.setXYZ(i,x*k,y*k,z*k);
  }
  rock.computeVertexNormals();
  const normals=rock.attributes.normal,v=new T.Vector3(),radial=new T.Vector3();
  for(let i=0;i<normals.count;i++){
    radial.fromBufferAttribute(pos,i).normalize();
    v.fromBufferAttribute(normals,i).lerp(radial,.72).normalize();
    normals.setXYZ(i,v.x,v.y,v.z);
  }
  const material=wetMaterial('rock_boulder_dry',1);
  material.color.set('#d7dcd1');
  const temp=new T.Object3D();
  function stone(mats,tints,x,z,r,h) {
    temp.position.set(x,heightAt(surface,x,z)+.08*h,z);
    temp.scale.set(r,h,r*(.55+.65*rand()));
    temp.rotation.set(rand()*.24-.12,rand()*Math.PI,rand()*.26-.13);
    temp.updateMatrix();
    mats.push(temp.matrix.clone());
    tints.push(new T.Color('#70898c').lerp(new T.Color('#f2e5c9'),rand()).multiplyScalar(.6+.7*rand()));
  }
  // Thin surface dressing within the camera clearance. Every stone is sunk
  // into the same triangles as the cable bed. Leave the J-tube exits clear.
  for(const pile of obstacles.filter(o=>o.kind==='pile')){
    const mats=[],tints=[];
    const [cx,cy]=pile.a;
    const exits=sleeves.filter(path=>path.id.startsWith(pile.id+'-')).map(({points})=>{
      const [x,y]=points.at(-1),[a,b]=points.at(-2);
      const heading=Math.atan2(b-y,x-a);
      return {x:a-cx,z:cy-b,dx:Math.cos(heading),dz:Math.sin(heading)};
    });
    for(let ring=0;ring<16;ring++){
      const r=pile.radius+.12+ring*.49,count=Math.ceil(2*Math.PI*r/.52);
      const phase=rand()*Math.PI*2;
      for(let i=0;i<count;i++){
        const a=i/count*Math.PI*2+phase,d=r+.36*(rand()-.5);
        const x=Math.sin(a)*d,z=Math.cos(a)*d;
        if(rand()<Math.max(0,(ring-10)/6))continue;
        const gap=exits.some(exit=>{
          const rx=x-exit.x,rz=z-exit.z;
          return rx*exit.dx+rz*exit.dz>-.4&&Math.abs(rx*exit.dz-rz*exit.dx)<.5;
        });
        if(gap)continue;
        const radius=(.23+.29*rand())*(1-.096*Math.max(0,ring-10));
        stone(mats,tints,cx+x,z-cy,radius,Math.min(.23,radius*(.39+.23*rand())));
      }
    }
    const patch=batch(rock,material,mats,tints);
    patch.name='scour-'+pile.id;group.add(patch);
  }
  const mats=[],tints=[];
  const rocks=obstacles.filter(o=>o.kind==='rock');
  for(let c=0;c<rocks.length+185;c++){
    const boulder=rocks[c];
    const x=boulder?boulder.a[0]:rand()*108-54,z=boulder?-boulder.a[1]:rand()*94-47;
    for(let i=0;i<36;i++){
      const d=(boulder?.radius||.1)*.6+rand()**2*3,a=rand()*6.283;
      const r=.024+rand()**3*(boulder ? .175 : .092);
      stone(mats,tints,x+d*Math.sin(a),z+d*Math.cos(a),r,.68*r);
    }
  }
  const shingle=batch(rock,material,mats,tints);
  shingle.name='shingle';group.add(shingle);
  return group;
}

export function woodland(surface){
  const rand=generator(189), temp=new T.Object3D(),group=new T.Group();
  group.userData.cameraIgnore=true;group.name='coastal-woodland';
  const canopy=new T.IcosahedronGeometry(1,0);
  const branch=new T.CylinderGeometry(.12,.24,1,5);
  const leaves=new T.MeshStandardMaterial({roughness:.97});
  const bark=new T.MeshStandardMaterial({color:'#574431'});
  const crowns=[],colors=[],stems=[],wood=[];
  // Leave a clear corridor along the access road and the switchyard.
  for(let i=0;i<300;i++){
    const cx=3010+rand()*880,cz=-1740+rand()*1880,spread=rand()*48+18;
    for(let j=0;j<63;j++){
      const a=rand()*Math.PI*2,r=rand()**.74*spread;
      const x=cx+r*Math.cos(a),z=cz+r*Math.sin(a);
      if(x<3230&&z>-916&&z<-701||x>3150&&x<3255&&z>-1105&&z<-1002||x>3195&&x<3215)continue;
      const y=heightAt(surface,x,z);
      if(y<3.9)continue;
      const h=rand()*7+3.3,w=h*(.21+.26*rand());
      temp.position.set(x,y+.26*h,z);temp.scale.set(1,.64*h,1);
      temp.rotation.set(0,a,0);temp.updateMatrix();stems.push(temp.matrix.clone());
      wood.push(new T.Color(1,1,1));
      temp.position.y=y+.67*h;temp.scale.set(w,h*.43,w*.87);
      temp.rotation.set(.18,a,.22*rand());temp.updateMatrix();crowns.push(temp.matrix.clone());
      colors.push(new T.Color('#264332').lerp(new T.Color('#839349'),rand()**1.7));
    }
  }
  group.add(batch(branch,bark,stems,wood),batch(canopy,leaves,crowns,colors));
  // Broken bands of gravel at the high-water line, beyond the quay.
  const stones=[],tints=[];
  for(let i=0;i<2700;i++){
    const z=-1360+rand()*1100;
    if(z>-897&&z<-713)continue;
    const x=2996+45*Math.sin(-z/280)+20*Math.sin(-z/95)+rand()*9;
    const y=heightAt(surface,x,z),r=.18+rand()*.66;
    if(Math.sin(z*.046)+.5*Math.cos(z*.091)+rand()<.51||y<-.28)continue;
    temp.position.set(x,y,z);temp.scale.set(r,r*.48,r*.76);
    temp.rotation.set(.14,rand()*6.28,.15);temp.updateMatrix();
    stones.push(temp.matrix.clone());tints.push(new T.Color('#777466').lerp(new T.Color('#b5ad98'),rand()));
  }
  group.add(batch(canopy,leaves,stones,tints));
  return group;
}
