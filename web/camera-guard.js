import * as T from 'three';
import { surfaceFor, heightAt, clearanceHeight } from './seabed-surface.js';

export function groundHeight(scene,x,z){return heightAt(surfaceFor(scene),x,z);}

const axes = ['x','y','z'];
const shaftAxis = ['z'];
const sides = ['min','max'];
const envelope = (xmin,ymin,zmin,xmax,ymax,zmax) =>
  new T.Box3(new T.Vector3(xmin,ymin,zmin),new T.Vector3(xmax,ymax,zmax));

function obstacle(box,matrix){
  return {box,matrix,inverse:matrix.clone().invert(),world:box.clone().applyMatrix4(matrix)};
}

// The three blades are rendered as one merged mesh. Keep each span in its
// own +Y frame, using the chord and pre-bend at the stations in facilities.js.
// Only the broad phase uses the entire swept area. The gaps stay traversable.
function rotorBounds(rotor,pad){
  const frame = rotor.matrixWorld.clone().multiply(new T.Matrix4().makeRotationZ(-rotor.rotation.z));
  const hub = obstacle(envelope(-1.6,-1.6,-2.31,1.6,1.6,1.87).expandByScalar(pad),frame);
  const boxes = [
    envelope(-1.01,1.24,-.82,2.08,14.6,.86),
    envelope(-.78,14.6,-.82,1.86,30,.24),
    envelope(-.25,30,-1.25,1.19,40,-.51)
  ].map(b=>b.expandByScalar(pad));
  const radius = Math.hypot(40+pad,2.08+pad);
  const world = envelope(-radius,-radius,-1.25-pad,radius,radius,.86+pad).applyMatrix4(frame);
  const blades = [0,1,2].map(i=>{
    const phase = new T.Matrix4().makeRotationZ(i*2*Math.PI/3);
    const matrix = new T.Matrix4(), inverse = new T.Matrix4();
    const spans = boxes.map(box=>({box,matrix,inverse,world:new T.Box3(),blade:true}));
    return {phase,matrix,inverse,spans};
  });
  return {rotor,world,hub,blades,angle:null};
}

function refreshRotor(group){
  const {rotor,blades} = group;
  if(group.angle===rotor.rotation.z)return;
  group.angle = rotor.rotation.z;
  rotor.updateWorldMatrix(true,false);
  for(const {phase,matrix,inverse,spans} of blades){
    matrix.multiplyMatrices(rotor.matrixWorld,phase);
    inverse.copy(matrix).invert();
    for(const span of spans)span.world.copy(span.box).applyMatrix4(matrix);
  }
}

export class CameraGuard{
  constructor(data,root,vessel,rov){
    this.data=data;
    this.surface=surfaceFor(data);
    this.maxGround=-Infinity;
    for(const y of this.surface.heights)this.maxGround=Math.max(this.maxGround,y);
    this.margin=.28;
    this.items=[];
    this.rotors=[];
    this.vessel=vessel;
    this.rov=rov;
    this.last=null;

    // Scratch objects never escape as camera positions or scene transforms.
    this.candidates=[];
    this.bounds=new T.Box3();
    this.ray=new T.Ray();
    this.localRay=new T.Ray();
    this.point=new T.Vector3();
    this.hit=new T.Vector3();
    this.rovSphere=new T.Sphere(rov.position,.7+this.margin);

    root.updateMatrixWorld(true);
    const scale=new T.Vector3();
    root.traverse(o=>{
      if(!o.isMesh && o.name!=='rotor')return;
      for(let p=o;p;p=p.parent)if(p.userData.cameraIgnore)return;
      scale.setFromMatrixScale(o.matrixWorld);
      const pad=this.margin/Math.min(scale.x,scale.y,scale.z);
      if(o.name==='rotor'){
        const group=rotorBounds(o,pad);
        this.items.push(group.hub);
        this.rotors.push(group);
      }else if(o.geometry){
        if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
        this.items.push(obstacle(o.geometry.boundingBox.clone().expandByScalar(pad),o.matrixWorld.clone()));
      }
    });
    this.dynamic=obstacle(new T.Box3(),new T.Matrix4());
    this.items.push(this.dynamic);
    this.shipMatrix=null;
    this.updateDynamic();
  }

  updateDynamic(){
    this.vessel.updateWorldMatrix(true,false);
    if(this.shipMatrix?.equals(this.vessel.matrixWorld))return;
    this.shipMatrix??=new T.Matrix4();
    this.shipMatrix.copy(this.vessel.matrixWorld);
    this.dynamic.box.setFromObject(this.vessel).expandByScalar(this.margin);
    this.dynamic.world.copy(this.dynamic.box);
  }

  // Reject distant objects before transforming the point or ray into local
  // space. Only rotors close to the query need their current blade matrices.
  nearby(from,to=from){
    const {bounds,candidates}=this;
    bounds.set(from,from).expandByPoint(to);
    candidates.length=0;
    for(const it of this.items)if(bounds.intersectsBox(it.world))candidates.push(it);
    for(const group of this.rotors){
      if(!bounds.intersectsBox(group.world))continue;
      refreshRotor(group);
      for(const blade of group.blades)for(const span of blade.spans){
        if(bounds.intersectsBox(span.world))candidates.push(span);
      }
    }
    return candidates;
  }

  isFree(p){
    if(p.y<this.maxGround+this.margin && p.y<clearanceHeight(this.surface,p.x,p.z,this.margin)-1e-5)return false;
    if(this.rovSphere.containsPoint(p))return false;
    for(const it of this.nearby(p)){
      if(it.box.containsPoint(this.point.copy(p).applyMatrix4(it.inverse)))return false;
    }
    return true;
  }

  repair(p){
    const q=p.clone(), v=this.point;
    for(let k=0;k<12;k++){
      if(q.y<this.maxGround+this.margin+.005)q.y=Math.max(q.y,clearanceHeight(this.surface,q.x,q.z,this.margin)+.005);
      let moved=false;
      for(const it of this.nearby(q)){
        const b=it.box;
        if(!b.containsPoint(v.copy(q).applyMatrix4(it.inverse)))continue;
        let best=Infinity,axis='x',side='min';
        // A blade overtaking a stationary camera should push it clear of the
        // rotation plane once. A tangential correction would carry it around.
        const normals=it.blade?shaftAxis:axes;
        for(const a of normals)for(const s of sides){
          const d=Math.abs(v[a]-b[s][a]);
          if(d<best){best=d;axis=a;side=s;}
        }
        v[axis]=b[side][axis]+(side==='min'?-.005:.005);
        q.copy(v.applyMatrix4(it.matrix));
        moved=true;
      }
      if(this.rovSphere.containsPoint(q)){
        v.subVectors(q,this.rov.position);
        q.copy(this.rov.position).add(v.lengthSq()>1e-12?v.setLength(1):v.set(1,0,0));
        moved=true;
      }
      if(!moved)return q;
    }
    if(this.last&&this.isFree(this.last))return this.last.clone();
    // A rotor may have moved into a stationary camera at a joint between
    // adjacent boxes. Step out along its axis before considering a wide reset.
    for(const group of this.rotors){
      if(!group.world.containsPoint(p))continue;
      v.copy(p).applyMatrix4(group.hub.inverse);
      v.z=(v.z<0?-2.4:1.95)+(v.z<0?-this.margin:this.margin);
      q.copy(v.applyMatrix4(group.hub.matrix));
      if(this.isFree(q))return q;
    }
    q.y=65;
    if(!this.isFree(q)){
      q.y=Math.max(q.y,this.maxGround+1,this.rov.position.y+1);
      for(const it of this.items)q.y=Math.max(q.y,it.world.max.y+1);
      for(const group of this.rotors)q.y=Math.max(q.y,group.world.max.y+1);
    }
    return q;
  }

  // Local ray lengths are not world distances for non-uniformly scaled meshes.
  obstacleDistance(from,to,distance){
    const {ray,localRay,hit}=this;
    ray.origin.copy(from);
    ray.direction.subVectors(to,from).normalize();
    for(const it of this.nearby(from,to)){
      localRay.copy(ray).applyMatrix4(it.inverse);
      if(localRay.intersectBox(it.box,hit)){
        distance=Math.min(distance,hit.applyMatrix4(it.matrix).distanceTo(from));
      }
    }
    return distance;
  }

  limit(from,to){
    const len=from.distanceTo(to);
    if(len<1e-7)return to.clone();
    const {ray,hit,point}=this;
    let distance=this.obstacleDistance(from,to,len);
    if(ray.intersectSphere(this.rovSphere,hit))distance=Math.min(distance,hit.distanceTo(from));
    if(distance<len)distance=Math.max(0,distance-.008);
    const n=Math.min(from.y,to.y)<this.maxGround+this.margin?Math.ceil(distance/.15):0;
    for(let i=1;i<=n;i++){
      const d=distance*i/n;
      ray.at(d,point);
      if(point.y>=clearanceHeight(this.surface,point.x,point.z,this.margin))continue;
      let lo=distance*(i-1)/n,hi=d;
      for(let j=0;j<12;j++){
        const mid=(lo+hi)/2;
        ray.at(mid,point);
        if(point.y>=clearanceHeight(this.surface,point.x,point.z,this.margin))lo=mid;
        else hi=mid;
      }
      distance=Math.max(0,lo-.008);
      break;
    }
    return ray.at(distance,new T.Vector3());
  }

  reset(p){
    this.updateDynamic();
    this.last=this.repair(p);
    return this.last.clone();
  }

  constrain(p){
    this.updateDynamic();
    if(!this.last)return this.reset(p);
    if(!this.isFree(this.last))this.last=this.repair(this.last);
    if(p.distanceToSquared(this.last)<1e-12)return this.last.clone();
    this.last=this.repair(this.limit(this.last,p));
    return this.last.clone();
  }

  occluded(from,to){
    const length=from.distanceTo(to);
    if(length<.1)return false;
    if(this.obstacleDistance(from,to,length)<length-.4)return true;
    if(Math.min(from.y,to.y)>=this.maxGround+.04)return false;
    const steps=Math.ceil(length/.6),p=this.point;
    for(let i=1;i<steps;i++){
      p.lerpVectors(from,to,i/steps);
      if(p.y<heightAt(this.surface,p.x,p.z)+.04)return true;
    }
    return false;
  }
}
