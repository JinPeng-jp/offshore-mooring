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
console.log('initial',await evaluate("({canvas:!!document.querySelector('canvas'),webglError:!document.getElementById('webgl-error').hidden,tasks:document.querySelectorAll('.task-card').length,overflow:document.documentElement.scrollWidth>innerWidth})"));
const checks=await evaluate(`(async()=>{const manifest=await(await fetch('/assets/manifest.json')).json();await Promise.all(manifest.assets.map(a=>new Promise((resolve,reject)=>{const im=new Image();im.onload=resolve;im.onerror=()=>reject(Error(a.file));im.src='/assets/'+a.file;})));const T=await import('three'),S=await import('/scenery.js');const rov=S.rov();rov.updateMatrixWorld(true);let radius=0;rov.traverse(o=>{if(!o.isMesh)return;const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++){const v=new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld);radius=Math.max(radius,v.length());}});return {textures:manifest.assets.length,rovRadius:radius};})()`);
if(checks.textures!==6||checks.rovRadius>.7)throw Error(JSON.stringify(checks));console.log('assets and rigid envelope',checks);
fs.writeFileSync('artifacts/dashboard-v3.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
await evaluate("document.getElementById('expand-view').click()");
await sleep(1800);
fs.writeFileSync('artifacts/scene-cinematic-v3.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
fs.writeFileSync('artifacts/cinematic-check.json',JSON.stringify({checks,errors},null,2));console.log('errors',errors);ws.close();if(errors.length)process.exitCode=1;
