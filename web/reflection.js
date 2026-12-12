import * as T from 'three';

// Reflect the visible structures across mean sea level. The oblique near plane
// clips the underwater portion of the hull and piles in the mirrored pass.
const layer=3;
export function reflectInWater(root){
  root.traverse(o=>{if(o.isMesh||o.isLight)o.layers.enable(layer);});
}
export class SeaReflection {
  constructor(){
    this.camera=new T.PerspectiveCamera();
    this.camera.layers.set(layer);
    this.target=new T.WebGLRenderTarget(704,396);
    this.target.texture.name='sea-reflection';
    this.uniforms={mirrorMap:{value:this.target.texture},mirrorVP:{value:new T.Matrix4()}};
    this.lastVP=new T.Matrix4();
    this.clear=new T.Color();
  }
  render(renderer,scene,camera,time){
    if(camera.position.y<.25)return;
    const vp=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(this.lastVP.equals(vp)&&time-this.time<.18)return;
    this.time=time;
    this.lastVP.copy(vp);
    const mirror=this.camera;
    mirror.position.copy(camera.position);mirror.position.y*=-1;
    const direction=camera.getWorldDirection(new T.Vector3());
    direction.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);
    mirror.up.y*=-1;
    mirror.lookAt(direction.add(mirror.position));mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    const clip=new T.Plane(new T.Vector3(0,1,0),.04).applyMatrix4(mirror.matrixWorldInverse);
    const v=new T.Vector4(...clip.normal.toArray(),clip.constant);
    const e=mirror.projectionMatrix.elements;
    const q=new T.Vector4((Math.sign(v.x)+e[8])/e[0],(Math.sign(v.y)+e[9])/e[5],-1,(1+e[10])/e[14]);
    v.multiplyScalar(2/v.dot(q));
    e[2]=v.x;e[6]=v.y;e[10]=v.z+1;e[14]=v.w;
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
    this.uniforms.mirrorVP.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const bg=scene.background,rt=renderer.getRenderTarget(),alpha=renderer.getClearAlpha();
    const shadows=renderer.shadowMap,auto=shadows.autoUpdate,dirty=shadows.needsUpdate;
    renderer.getClearColor(this.clear);
    try {
      shadows.autoUpdate=shadows.needsUpdate=false;
      renderer.setRenderTarget(this.target);scene.background=null;renderer.setClearColor(0,0);
      renderer.render(scene,mirror);
    } finally {
      renderer.setRenderTarget(rt);scene.background=bg;renderer.setClearColor(this.clear,alpha);
      shadows.autoUpdate=auto;shadows.needsUpdate=dirty;
    }
  }
}
