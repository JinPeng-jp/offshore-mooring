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
console.log('initial',await evaluate("({canvas:!!document.querySelector('canvas'),webglError:!document.getElementById('webgl-error').hidden,tasks:document.querySelectorAll('.task-card').length,overflow:document.documentElement.scrollWidth>innerWidth})"));
await evaluate("document.getElementById('run-button').click()");
await wait("document.getElementById('run-status').textContent.startsWith('记录回放') && !document.getElementById('run-button').disabled");
await evaluate("document.getElementById('play').click(); const tl=document.getElementById('timeline');tl.value=Math.floor(+tl.max*.45);tl.dispatchEvent(new Event('input'));document.querySelector('[data-view=underwater]').click();document.getElementById('show-water').click()");
await sleep(1200);
fs.writeFileSync('artifacts/browser-desktop.png',Buffer.from((await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:false})).data,'base64'));
console.log('physics',await evaluate("({model:document.getElementById('notice').textContent,status:document.getElementById('physics-status').textContent})"));
console.log('run',await evaluate("({status:document.getElementById('run-status').textContent,summary:document.getElementById('result-summary').innerText,stage:document.getElementById('stage-label').textContent,history:document.querySelectorAll('.history-row').length})"));
await evaluate("document.getElementById('help-button').click()");
console.log('dialog',await evaluate("document.getElementById('help').open"));await evaluate("document.getElementById('close-help').click()");
await evaluate("document.querySelector('[name=cable_length]').value=20;document.getElementById('run-button').click()");
await wait("document.getElementById('run-status').textContent.includes('未完成') && !document.getElementById('run-button').disabled");
console.log('short cable',await evaluate("document.getElementById('result-summary').innerText"));
await call('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await sleep(800);
fs.writeFileSync('artifacts/browser-mobile.png',Buffer.from((await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})).data,'base64'));
console.log('mobile',await evaluate("({width:innerWidth,scroll:document.documentElement.scrollWidth})"));
console.log('errors',errors);fs.writeFileSync('artifacts/browser-check.json',JSON.stringify({errors,checked:['initial-render','run-completion','timeline','underwater-view','water-toggle','model-dialog','short-cable-failure','mobile-layout']},null,2));
ws.close();if(errors.length)process.exitCode=1;
