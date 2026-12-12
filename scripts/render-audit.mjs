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
async function wait(expression){for(let n=0;n<120;n++){if(await evaluate(expression))return;await sleep(250);}throw Error('Timeout: '+expression);}
await call('Runtime.enable');await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride',{width:1512,height:1100,deviceScaleFactor:1,mobile:false});
await call('Page.navigate',{url:'http://127.0.0.1:8092'});
await wait("document.getElementById('server-status')?.textContent==='服务器在线'");
await sleep(1500);
const baseline=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');const T=await import('three');const G=await import('/camera-guard.js');window.audit={};
const floor=G.groundHeight(v.data,-12,10);v.camera.position.set(-12,floor-5,10);v.controls.target.set(-12,floor-5,0);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);audit.terrain={clearance:v.camera.position.y-G.groundHeight(v.data,v.camera.position.x,v.camera.position.z),free:v.guard.isFree(v.camera.position)};
v.camera.position.set(0,-15,0);v.controls.target.set(0,-20,0);await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);audit.pile={radius:Math.hypot(v.camera.position.x,v.camera.position.z),free:v.guard.isFree(v.camera.position)};
const start=new T.Vector3(-10,-15,0);v.guard.reset(start);const end=v.guard.constrain(new T.Vector3(10,-15,0));audit.sweep={x:end.x,free:v.guard.isFree(end)};
v.setView('top');audit.top={free:v.guard.isFree(v.camera.position)};
const samples=[];for(let i=0;i<250;i++){const p=new T.Vector3(Math.sin(i*2.3)*50,-45+(i%65),Math.cos(i*1.7)*45);const q=v.guard.constrain(p);samples.push(v.guard.isFree(q));}audit.randomCamera={count:samples.length,invalid:samples.filter(x=>!x).length};v.setView('underwater');
return audit;})()`);
if(!baseline.terrain.free||baseline.terrain.clearance<.27||!baseline.pile.free||baseline.sweep.x>0||baseline.randomCamera.invalid)throw Error(JSON.stringify(baseline));console.log('camera',baseline);
await evaluate(`(async()=>{const runs=await(await fetch('/api/runs')).json();const id=runs.find(r=>r.status==='completed'&&r.config.cable_length===90).id;window.auditRun=await(await fetch('/api/runs/'+id+'/result')).json();document.querySelector('[data-id="'+id+'"]').click();})()`);
await wait("document.getElementById('run-status').textContent.startsWith('记录回放')");
await evaluate("document.getElementById('play-speed').value=1;const i=auditRun.frames.findIndex(f=>f.time_s>6);const t=document.getElementById('timeline');t.value=i;t.dispatchEvent(new Event('input'));document.querySelector('[data-view=rov]').click();document.getElementById('play').click()");
const motion=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');const points=[];for(let i=0;i<45;i++){await new Promise(requestAnimationFrame);points.push(v.rov.position.toArray());}document.getElementById('play').click();const steps=points.slice(1).map((p,i)=>Math.hypot(...p.map((x,j)=>x-points[i][j])));return {samples:points.length,moving:steps.filter(d=>d>1e-6).length,maxStep:Math.max(...steps)};})()`);
if(motion.moving<30||motion.maxStep>.13)throw Error(JSON.stringify(motion));console.log('motion',motion);
await evaluate("{const i=auditRun.frames.findIndex(f=>f.task_id==='T2'&&f.stage==='巡检作业');const t=document.getElementById('timeline');t.value=i;t.dispatchEvent(new Event('input'));document.querySelector('[data-view=underwater]').click();document.getElementById('expand-view').click();}");await sleep(1000);
const labels=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');return {defaultOn:v.guidesVisible,labels:v.labels.filter(l=>!l.element.hidden).map(l=>l.element.textContent),trailWidth:v.trail.material.linewidth,drawnSegments:Math.min(v.trail.geometry.instanceCount,v.trail.geometry._maxInstanceCount),trailFog:v.trail.material.fog,free:v.guard.isFree(v.camera.position)};})()`);
if(!labels.defaultOn||labels.labels.length<2||labels.trailWidth<2||labels.drawnSegments<20)throw Error(JSON.stringify(labels));console.log('labels',labels);
fs.writeFileSync('artifacts/render-audit-labels.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
const exported=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return v.screenshot();})()");fs.writeFileSync('artifacts/render-audit-export.png',Buffer.from(exported.split(',')[1],'base64'));
await evaluate("document.querySelector('[data-view=top]').click()");await sleep(400);
await call('Input.dispatchMouseEvent',{type:'mouseWheel',x:750,y:500,deltaY:-2400,deltaX:0});await sleep(500);
const zoom=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return {free:v.guard.isFree(v.camera.position),position:v.camera.position.toArray()};})()");if(!zoom.free)throw Error('Wheel zoom entered solid');
fs.writeFileSync('artifacts/render-audit-top.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
console.log('errors',errors);fs.writeFileSync('artifacts/render-audit-after.json',JSON.stringify({baseline,motion,labels,zoom,errors},null,2));ws.close();if(errors.length)process.exitCode=1;
