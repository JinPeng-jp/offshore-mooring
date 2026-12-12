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
await call('Runtime.enable');await call('Page.enable');
await call('Emulation.setDeviceMetricsOverride',{width:1512,height:1100,deviceScaleFactor:1,mobile:false});
await call('Page.navigate',{url:'http://127.0.0.1:8092'});
await wait("document.getElementById('server-status')?.textContent==='服务器在线'");
await sleep(1500);
const report={};
await evaluate("document.querySelector('[data-view=overview]').click();document.getElementById('nav-pan').click()");
await evaluate("(async()=>{const {viewport:v}=await import('/app.js');v.controls.enableDamping=false;v.controls.update();window.beforePan=v.controls.target.toArray();})()");
const rect=await evaluate("(()=>{const canvas=document.querySelector('canvas'),b=canvas.getBoundingClientRect();for(const u of [.35,.55,.7])for(const v of [.5,.65,.8]){const x=b.x+b.width*u,y=b.y+b.height*v;if(document.elementFromPoint(x,y)===canvas)return {x,y};}throw Error('no uncovered canvas point');})()");
await call('Input.dispatchMouseEvent',{type:'mousePressed',x:rect.x,y:rect.y,button:'left',clickCount:1});
for(let i=1;i<=5;i++)await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:rect.x+15*i,y:rect.y-6*i,button:'left',buttons:1});
await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:rect.x+75,y:rect.y-30,button:'left',clickCount:1});
report.pan=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return {moved:Math.hypot(...v.controls.target.toArray().map((x,i)=>x-beforePan[i])),mode:v.navigationMode};})()");
if(report.pan.moved<.1)throw Error('left-drag pan failed');
report.follow=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');v.setView('rov');v.panScreen(60,20);const offset=v.controls.target.clone().sub(v.rov.position);for(let i=0;i<20;i++){const p=v.rov.position;v.setFrame({rov:[p.x+.02,-p.z,p.y],vessel:v.data.vessel,tether:[v.data.anchor,[p.x+.02,-p.z,p.y]],tasks:[]},[]);}const error=v.controls.target.clone().sub(v.rov.position).distanceTo(offset);document.getElementById('follow-camera').click();const target=v.controls.target.clone(),p=v.rov.position;v.setFrame({rov:[p.x+.1,-p.z,p.y],vessel:v.data.vessel,tether:[v.data.anchor,[p.x+.1,-p.z,p.y]],tasks:[]},[]);const freeDrift=v.controls.target.distanceTo(target);document.getElementById('center-rov').click();return {offset:offset.length(),error,freeDrift,recenterError:v.controls.target.distanceTo(v.rov.position),following:v.followRov};})()`);
if(report.follow.error>1e-8||report.follow.freeDrift>1e-8||report.follow.recenterError>1e-8||report.follow.following)throw Error(JSON.stringify(report.follow));
await evaluate("document.querySelector('[data-view=overview]').click();document.getElementById('nav-rotate').click()");
const before=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return {eye:v.camera.position.toArray(),target:v.controls.target.toArray()};})()");
await call('Input.dispatchMouseEvent',{type:'mousePressed',x:rect.x,y:rect.y,button:'left',clickCount:1});
await call('Input.dispatchMouseEvent',{type:'mouseMoved',x:rect.x+70,y:rect.y,button:'left',buttons:1});
await call('Input.dispatchMouseEvent',{type:'mouseReleased',x:rect.x+70,y:rect.y,button:'left',clickCount:1});
const after=await evaluate("(async()=>{const {viewport:v}=await import('/app.js');return {eye:v.camera.position.toArray(),target:v.controls.target.toArray()};})()");
report.orbit={eyeMoved:Math.hypot(...after.eye.map((v,i)=>v-before.eye[i])),targetMoved:Math.hypot(...after.target.map((v,i)=>v-before.target[i]))};
if(report.orbit.eyeMoved<1||report.orbit.targetMoved>1e-6)throw Error('orbit failed');
for(const width of [1512,1280,900,390]){
 await call('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width===390});await sleep(400);
 const layout=await evaluate("(()=>{const t=document.querySelector('.view-toolbar').getBoundingClientRect(),n=document.querySelector('.camera-navigation').getBoundingClientRect();return {overlap:n.top<t.bottom-1,overflow:document.documentElement.scrollWidth>innerWidth};})()");
 if(layout.overlap||layout.overflow)throw Error('layout '+width+JSON.stringify(layout));
 report['layout'+width]=layout;
}
console.log(report);console.log('errors',errors);fs.writeFileSync('artifacts/navigation-check.json',JSON.stringify({report,errors},null,2));
ws.close();if(errors.length)process.exitCode=1;
