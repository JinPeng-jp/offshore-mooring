// One continuous top surface: exact recorded centre mesh plus a tapered apron.
// Coordinates here are renderer X/Z, not ENU X/Y.
function axis(min,max,step){const out=[-5000,-3000,-1800,-1200,-600,-350,-250,-150,min-32,min-16,min-8,min-4];for(let x=min;x<=max+.0001;x+=step)out.push(x);out.push(max+4,max+8,max+16,max+32,150,250,350,600,1200,1800,3000,5000);return [...new Set(out)].sort((a,b)=>a-b);}
export function coastHeight(x,z,depth){const y=-z,shore=3000+45*Math.sin(y/280)+20*Math.sin(y/95),d=x-shore;if(d< -220)return -depth-1.5;if(d< -35)return -depth-1.5+(d+220)/185*(depth-1.5);if(d<0)return -3+(d+35)/35*3.4;if(d<45)return .4+d/45*3.6;const inland=Math.max(0,d-287),t=Math.min(1,inland/540);
 const hills=46+20*Math.sin(x*.015+y*.008)+12*Math.cos(y*.023-x*.009)+8*Math.sin(x*.021)*Math.cos(y*.038);
 return 4+t*t*(3-2*t)*hills+inland*(.044+.018*Math.sin(y/320));
}
function interval(a,x){let lo=0,hi=a.length-1;while(lo+1<hi){const m=(lo+hi)>>1;if(a[m]<=x)lo=m;else hi=m;}return Math.min(a.length-2,lo);}
export function heightAt(surface,x,z){const {xs,zs,heights:h}=surface;const c=interval(xs,x),r=interval(zs,z),n=xs.length;const u=Math.max(0,Math.min(1,(x-xs[c])/(xs[c+1]-xs[c]))),v=Math.max(0,Math.min(1,(z-zs[r])/(zs[r+1]-zs[r])));const a=h[r*n+c],b=h[(r+1)*n+c],d=h[r*n+c+1],e=h[(r+1)*n+c+1];return u+v<=1?a+(d-a)*u+(b-a)*v:e+(b-e)*(1-u)+(d-e)*(1-v);}
export function createSurface(data){const t=data.terrain,step=t?t.step:2;const xs=axis(-64,64,step),zs=axis(-56,56,step);
 if(data.coast){xs.push(5400,6300,7500,8800);zs.push(-9000,-6200,6200,9000);for(let x=2700;x<=3400;x+=20)xs.push(x);for(let x=3430;x<=5000;x+=40)xs.push(x);for(let z=-5000;z<=5000;z+=100)zs.push(z);for(let z=-1400;z<=-200;z+=20)zs.push(z);xs.splice(0,xs.length,...new Set(xs.sort((a,b)=>a-b)));zs.splice(0,zs.length,...new Set(zs.sort((a,b)=>a-b)));}const heights=[];
 function edgeHeight(x,z){if(!t)return -data.depth+.55*Math.sin(x/18)*Math.cos(-z/16);const c=Math.round((x-t.x_min)/t.step),r=Math.round((z+t.y_max)/t.step);return t.heights[r*t.columns+c];}
 for(const z of zs)for(const x of xs){const cx=Math.max(-64,Math.min(64,x)),cz=Math.max(-56,Math.min(56,z));const distance=Math.max(Math.abs(x-cx),Math.abs(z-cz));const a=Math.min(1,distance/32),blend=a*a*(3-2*a);heights.push(Math.max(edgeHeight(cx,cz)*(1-blend)+(-data.depth-1.5)*blend,data.coast?coastHeight(x,z,data.depth):-Infinity));}
 return {xs,zs,heights};}
const cache=new WeakMap();
export function surfaceFor(data){if(!cache.has(data))cache.set(data,createSurface(data));return cache.get(data);}
// Conservative camera-footprint clearance, including triangles neighbouring
// the camera centre. A near-plane corner must not clip a rising slope.
export function clearanceHeight(surface,x,z,radius){let h=heightAt(surface,x,z);for(let i=0;i<8;i++){const a=i*Math.PI/4;h=Math.max(h,heightAt(surface,x+Math.cos(a)*radius,z+Math.sin(a)*radius));}return h+radius;}
