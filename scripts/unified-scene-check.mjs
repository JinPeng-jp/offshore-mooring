// Browser QA using the existing Chromium CDP endpoint; run with Node >=22.
import fs from 'node:fs';
const tabs=await (await fetch('http://127.0.0.1:9333/json')).json();
const ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);
await new Promise(r=>ws.addEventListener('open',r,{once:true}));
let seq=0;const pending=new Map(),errors=[];
ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);else if(m.method==='Runtime.consoleAPICalled'&&m.params.type==='error')errors.push(m.params.args);});
function call(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;pending.set(id,m=>m.error?reject(Error(JSON.stringify(m.error))):resolve(m.result));ws.send(JSON.stringify({id,method,params}));});}
async function evaluate(expression){const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function wait(expression){for(let n=0;n<480;n++){if(await evaluate(expression))return;await sleep(250);}throw Error('Timeout: '+expression);}
await call('Runtime.enable');await call('Runtime.discardConsoleEntries');errors.length=0;await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride',{width:1512,height:1100,deviceScaleFactor:1,mobile:false});
await call('Page.navigate',{url:'http://127.0.0.1:8092'});
await wait("document.getElementById('server-status')?.textContent==='服务器在线'");
await sleep(1500);

const checks=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');return {initial:v.view,noFarm:!document.querySelector('[data-view="farm"]'),gridHidden:!v.gridOverlay.visible,edges:v.data.infrastructure.edges.length,ship:v.vessel.userData.dimensions,shore:!!v.staticGroup.getObjectByName('shore-operations-centre'),free:v.guard.isFree(v.camera.position),drawCalls:v.renderer.info.render.calls};})()`);
if(checks.initial!=='overview'||!checks.noFarm||!checks.gridHidden||checks.edges!==27||!checks.shore||!checks.free||checks.ship.length!==45)throw Error(JSON.stringify(checks));
console.log(checks);
await evaluate("document.getElementById('expand-view').click()");
const physical=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js'),T=await import('three'),{heightAt,surfaceFor}=await import('/seabed-surface.js');const surface=surfaceFor(v.data),nodes=v.data.infrastructure.nodes;let maxExposure=-Infinity;for(const e of v.data.infrastructure.edges)for(let i=1;i<e.points.length;i++){const a=e.points[i-1],b=e.points[i];for(let j=0;j<=10;j++){const p=a.map((x,k)=>x+(b[k]-x)*j/10);if(Math.min(...nodes.map(n=>Math.hypot(p[0]-n.position[0],p[1]-n.position[1])))<34)continue;maxExposure=Math.max(maxExposure,p[2]-heightAt(surface,p[0],-p[1]));}}v.vessel.updateMatrixWorld(true);const ray=new T.Raycaster(v.vessel.position.clone().add(new T.Vector3(0,15,0)),new T.Vector3(0,-1,0));const hullBlocksMoonpool=ray.intersectObject(v.vessel.children[0],false).length>0;const hullBounds=new T.Box3().setFromObject(v.vessel.children[0]);const hullSize=hullBounds.getSize(new T.Vector3());let minimumPileClearance=Infinity;for(const station of v.data.stations){const shift=new T.Vector3(station.position[0],0,-station.position[1]).sub(v.vessel.position),bounds=hullBounds.clone().translate(shift);for(const pile of v.data.obstacles.filter(o=>o.kind==='pile')){const x=pile.a[0],z=-pile.a[1];const dx=Math.max(bounds.min.x-x,0,x-bounds.max.x),dz=Math.max(bounds.min.z-z,0,z-bounds.max.z);minimumPileClearance=Math.min(minimumPileClearance,Math.hypot(dx,dz)-pile.radius);}}const shoreHeight=heightAt(surface,3150,-800);const repaired=v.guard.repair(new T.Vector3(3090,-10,-800));return {maxExposure,hullBlocksMoonpool,hullLength:hullSize.z,hullBeam:hullSize.x,minimumPileClearance,shoreHeight,cameraAboveLand:repaired.y>heightAt(surface,repaired.x,repaired.z)};})()`);
if(Math.abs(physical.hullLength-45)>.001||Math.abs(physical.hullBeam-14)>.001||physical.minimumPileClearance<1||physical.maxExposure>-.5||physical.hullBlocksMoonpool||physical.shoreHeight<3.9||!physical.cameraAboveLand)throw Error(JSON.stringify(physical));
console.log(physical);
const report=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');const ids=v.data.obstacles.filter(x=>x.kind==='pile').map(x=>x.id);const modes=[];for(const mode of ['overview','underwater','top','vessel','shore']){v.setView(mode);modes.push({mode,staticVisible:v.staticGroup.visible,dynamicVisible:v.dynamic.visible,seabed:v.seabed.uuid});}return {piles:ids.length,jackets:v.data.obstacles.filter(x=>x.kind==='jacket').length,modes};})()`);
if(report.piles!==25||report.jackets!==0||report.modes.some(x=>!x.staticVisible||!x.dynamicVisible)||new Set(report.modes.map(x=>x.seabed)).size!==1)throw Error(JSON.stringify(report));
for(const mode of ['overview','underwater','vessel','shore']){await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');document.querySelector('[data-view=${mode}]').click();})()`);await sleep(1000);fs.writeFileSync('artifacts/unified-'+mode+'.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));}
await evaluate("document.getElementById('show-grid').click()");
const overlay=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return {visible:v.gridOverlay.visible,n:v.gridOverlay.children.length,note:!document.getElementById('grid-note').hidden};})()");
if(!overlay.visible||!overlay.note||overlay.n!==27)throw Error(JSON.stringify(overlay));
await evaluate("(async()=>{const {viewport:v}=await import('/app.js');v.setView('overview');v.controls.target.set(1100,0,-300);v.camera.position.set(2900,2100,3100);v.controls.enableDamping=false;v.controls.update();v.guard.reset(v.camera.position);})()");
await sleep(1200);fs.writeFileSync('artifacts/grid-network.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
console.log(report,errors);fs.writeFileSync('artifacts/unified-scene-check.json',JSON.stringify({checks,physical,report,overlay,errors},null,2));ws.close();if(errors.length)process.exitCode=1;
