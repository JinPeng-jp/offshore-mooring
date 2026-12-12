// Browser QA using the existing Chromium CDP endpoint; run with Node >=22.
import fs from 'node:fs';
const tabs=await (await fetch('http://127.0.0.1:9333/json')).json();
const ws=new WebSocket(tabs.find(x=>x.type==='page').webSocketDebuggerUrl);
await new Promise(r=>ws.addEventListener('open',r,{once:true}));
let seq=0;const pending=new Map(),errors=[];
ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails);});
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
await evaluate("document.getElementById('expand-view').click()");
await sleep(1800);
fs.writeFileSync('artifacts/scene-overview-v2.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
await evaluate("document.getElementById('expand-view').click();document.getElementById('run-button').click()");
await wait("document.getElementById('run-status').textContent.startsWith('记录回放') && !document.getElementById('run-button').disabled");
await evaluate("document.getElementById('play').click(); const tl=document.getElementById('timeline');tl.value=Math.floor(+tl.max*.45);tl.dispatchEvent(new Event('input'));document.querySelector('[data-view=underwater]').click();document.getElementById('expand-view').click()");
await sleep(1800);
fs.writeFileSync('artifacts/scene-underwater-v2.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
await evaluate("document.querySelector('[data-view=rov]').click()");await sleep(1500);
fs.writeFileSync('artifacts/scene-rov-v2.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
console.log('expanded',await evaluate("({expanded:document.getElementById('viewport').classList.contains('expanded'),width:document.querySelector('canvas').clientWidth})"));
await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape'});
console.log('escape',await evaluate("!document.getElementById('viewport').classList.contains('expanded')"));
console.log('errors',errors);ws.close();if(errors.length)process.exitCode=1;
