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
await evaluate("document.getElementById('expand-view').click()");
const report=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js'),G=await import('/camera-guard.js'),T=await import('three');v.setView('underwater');const mesh=v.seabed,g=mesh.geometry,p=g.attributes.position,idx=g.index.array,edges=new Map();const key=i=>[p.getX(i),p.getY(i),p.getZ(i)].map(x=>x.toFixed(4)).join(',');for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){const a=key(idx[i+j]),b=key(idx[i+(j+1)%3]),k=a<b?a+'|'+b:b+'|'+a;edges.set(k,(edges.get(k)||0)+1);}const bad=[...edges.values()].filter(n=>n!==2).length;window.seabedAudit={nonWatertightEdges:bad,poses:[]};return seabedAudit;})()`);
if(report.nonWatertightEdges)throw Error(JSON.stringify(report));
for(const [i,[x,z]]of [[0,80],[90,0],[-90,0],[0,-80],[-22,5]].entries()){
const result=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js'),G=await import('/camera-guard.js'),T=await import('three');v.camera.position.copy(v.guard.reset(new T.Vector3(${x},G.groundHeight(v.data,${x},${z})+.03,${z})));v.controls.target.set(0,-v.data.depth+3,0);v.controls.enableDamping=false;v.controls.update();v.controls.enableDamping=true;await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);const r={x:${x},z:${z},free:v.guard.isFree(v.camera.position),clearance:v.camera.position.y-G.groundHeight(v.data,v.camera.position.x,v.camera.position.z)};seabedAudit.poses.push(r);return r;})()`);
if(!result.free||result.clearance<.28)throw Error(JSON.stringify(result));
if(i===0||i===4)fs.writeFileSync('artifacts/seabed-low-angle-'+i+'.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
}
console.log(await evaluate('seabedAudit'));console.log('errors',errors);fs.writeFileSync('artifacts/seabed-audit.json',JSON.stringify({...(await evaluate('seabedAudit')),errors},null,2));ws.close();if(errors.length)process.exitCode=1;
