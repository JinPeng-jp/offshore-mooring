import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createSurface,heightAt,clearanceHeight} from '../web/seabed-surface.js';
const data=JSON.parse(fs.readFileSync('/tmp/offshore-seabed-bootstrap.json')).scene,s=createSurface(data),t=data.terrain;
let maxError=0;for(let r=0;r<t.rows;r++)for(let c=0;c<t.columns;c++)maxError=Math.max(maxError,Math.abs(heightAt(s,c-64,r-56)-t.heights[r*t.columns+c]));assert(maxError<1e-8);
let maxSeam=0;for(const side of [-1,1])for(let k=-50;k<=50;k++){maxSeam=Math.max(maxSeam,Math.abs(heightAt(s,side*64-.001,k)-heightAt(s,side*64+.001,k)),Math.abs(heightAt(s,k,side*56-.001)-heightAt(s,k,side*56+.001)));}assert(maxSeam<.01);
for(let z=-80;z<=80;z+=2)for(let x=-90;x<=90;x+=2){const h=clearanceHeight(s,x,z,.28);for(let i=0;i<8;i++){const a=i*Math.PI/4;assert(h>=heightAt(s,x+Math.cos(a)*.28,z+Math.sin(a)*.28)+.28-1e-8);}}
const legacy=createSurface({...data,terrain:undefined});assert(Number.isFinite(heightAt(legacy,64.001,56.001)));
console.log({maxCentralHeightError:maxError,maxBoundaryDeltaAt2mm:maxSeam,legacySupported:true});
