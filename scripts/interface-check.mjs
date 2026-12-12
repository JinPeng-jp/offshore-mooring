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
await evaluate("(async()=>{await import('/app.js')})()");
const report={};
for(const width of [1512,1280,390]){
 await call('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:width===390});await sleep(700);
 const info=await evaluate("(()=>{const b=document.querySelector('.view-toolbar').getBoundingClientRect(),n=document.querySelector('.camera-navigation').getBoundingClientRect();return {overflow:document.documentElement.scrollWidth>innerWidth,overlap:n.top<b.bottom-1,font:getComputedStyle(document.body).fontFamily,background:getComputedStyle(document.body).backgroundColor};})()");
 if(info.overflow||info.overlap)throw Error(JSON.stringify(info));report[width]=info;
 fs.writeFileSync('artifacts/interface-'+width+'.png',Buffer.from((await call('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})).data,'base64'));
}
await call('Emulation.setDeviceMetricsOverride',{width:1512,height:1100,deviceScaleFactor:1,mobile:false});
await evaluate("document.getElementById('help-button').click()");await sleep(400);
fs.writeFileSync('artifacts/interface-help.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
await evaluate("document.getElementById('close-help').click();document.getElementById('expand-view').click()");await sleep(600);
fs.writeFileSync('artifacts/interface-expanded.png',Buffer.from((await call('Page.captureScreenshot',{format:'png'})).data,'base64'));
console.log({report,errors});fs.writeFileSync('artifacts/interface-check.json',JSON.stringify({report,errors},null,2));ws.close();if(errors.length)process.exitCode=1;
