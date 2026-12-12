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

await evaluate("(async()=>{const {viewport:v}=await import('/app.js');v.setView('underwater');document.getElementById('expand-view').click();})()");
await sleep(1200);
const result=await evaluate(`(async()=>{const {viewport:v}=await import('/app.js'),T=await import('three');v.renderer.setAnimationLoop(null);v.guides.visible=false;v.camera.updateMatrixWorld();const c=document.createElement('canvas');c.width=v.renderer.domElement.width;c.height=v.renderer.domElement.height;const ctx=c.getContext('2d');const capture=()=>{v.renderer.render(v.scene,v.camera);ctx.drawImage(v.renderer.domElement,0,0);return ctx.getImageData(0,0,c.width,c.height).data;};v.water.visible=true;const wet=capture();v.water.visible=false;const dry=capture();let maxDifference=0,samples=0;for(let x=.08;x<.96;x+=.11)for(let y=.1;y<.6;y+=.025){const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(x*2-1,1-y*2),v.camera);if(ray.ray.direction.y<=0)continue;const t=-v.camera.position.y/ray.ray.direction.y,point=ray.ray.at(t,new T.Vector3()).applyMatrix4(v.camera.matrixWorldInverse);if(-point.z<v.scene.fog.far*1.2||t>5000)continue;const i=(Math.floor(y*c.height)*c.width+Math.floor(x*c.width))*4;for(let k=0;k<3;k++)maxDifference=Math.max(maxDifference,Math.abs(wet[i+k]-dry[i+k]));samples++;}v.water.visible=true;v.guides.visible=true;v.renderer.render(v.scene,v.camera);return {samples,maxDifference,fogFar:v.scene.fog.far};})()`);
if(result.samples<5||result.maxDifference>2)throw Error(JSON.stringify(result));
for(const [name,position,target] of [['default',[55,-12.24,64],[6,-23.76,-2]],['level',[40,-20,60],[0,-20,0]],['low',[40,-29,60],[0,-26,0]],['up',[35,-22,35],[0,-2,0]]]){await evaluate(`(async()=>{const {viewport:v}=await import('/app.js');v.camera.position.set(${position});v.controls.target.set(${target});v.controls.enableDamping=false;v.controls.update();v.camera.position.copy(v.guard.reset(v.camera.position));v.camera.lookAt(v.controls.target);v.camera.updateMatrixWorld();v.updateLabels();v.renderer.render(v.scene,v.camera);})()`);fs.writeFileSync('artifacts/underwater-fog-'+name+'.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));}
console.log({result,errors});fs.writeFileSync('artifacts/underwater-fog-check.json',JSON.stringify({result,errors},null,2));ws.close();if(errors.length)process.exitCode=1;
