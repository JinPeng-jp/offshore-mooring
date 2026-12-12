const lerp=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t);
export function sampleReplay(frames,time){
 let lo=0,hi=frames.length;while(lo<hi){const m=(lo+hi)>>1;if(frames[m].time_s<=time)lo=m+1;else hi=m;}
 const index=Math.max(0,lo-1),a=frames[index],b=frames[index+1]||a,dt=b.time_s-a.time_s,t=dt>0?Math.max(0,Math.min(1,(time-a.time_s)/dt)):0;
 const rov=lerp(a.rov,b.rov,t),vessel=lerp(a.vessel,b.vessel,t);
 // Retain physical bend history: only interpolate a cable with stable topology.
 // A genuine topology change remains a discrete solver event, never a spline
 // that cuts through a pile. Endpoint still follows the displayed ROV.
 const stable=a.tether.length===b.tether.length&&a.tether.slice(1,-1).every((p,i)=>p.every((v,j)=>Math.abs(v-b.tether[i+1][j])<1e-5));
 // Catenary samples follow uniform material coordinates. Resample on that
 // coordinate when payout changes node count, then interpolate saved solutions.
 const physical=a.cable_model==='elastic-catenary-v1'&&b.cable_model===a.cable_model;
 const resample=(points,u)=>{const q=u*(points.length-1),i=Math.min(points.length-2,Math.floor(q));return lerp(points[i],points[i+1],q-i);};
 const tether=physical?Array.from({length:Math.max(a.tether.length,b.tether.length)},(_,i)=>{const u=i/(Math.max(a.tether.length,b.tether.length)-1);return lerp(resample(a.tether,u),resample(b.tether,u),t);}):stable?a.tether.map((p,i)=>lerp(p,b.tether[i],t)):a.tether.map(p=>p.slice());
 if(!physical&&!stable&&t>0)tether.push(rov.slice());
 tether[0]=lerp(a.anchor||a.tether[0],b.anchor||b.tether[0],t);tether[tether.length-1]=rov.slice();
 const motion={};
 for(const key of ['yaw_rad','yaw_rate_rps','speed_mps','paid_out_length','tension_n','max_tension_n'])if(Number.isFinite(a[key])&&Number.isFinite(b[key]))motion[key]=a[key]+(b[key]-a[key])*t;
 return {index,frame:{...a,...motion,rov,vessel,tether,time_s:a.time_s+dt*t,traveled_m:a.traveled_m+(b.traveled_m-a.traveled_m)*t,cable_used:tether.slice(1).reduce((s,p,i)=>s+Math.hypot(...p.map((v,j)=>v-tether[i][j])),0)}};
}
