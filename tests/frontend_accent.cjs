'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c=vm.createContext({matchMedia:()=>({matches:false})});vm.runInContext(fs.readFileSync('static/accent.js','utf8'),c);
const lum=rgb=>rgb.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((s,x,i)=>s+x*[.2126,.7152,.0722][i],0);
for(const theme of ['light','dark'])for(const color of ['#6e56cf','#2463b5','#147768','#9a5b10','#b73d65','#50505b','#ffffff','#000000','#ffff00']){
 const styles={},root={style:{setProperty:(k,v)=>styles[k]=v}};c.MathPathAccent.apply(root,color,theme);
 const rgb=styles['--accent-ink'].match(/\d+/g).map(Number),a=lum(rgb),b=lum(theme==='dark'?[32,33,36]:[255,255,255]);
 assert((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5);assert.equal(styles['--accent-soft'],color+'20');
}
console.log('PASS accent: preset/custom colors, light/dark readable ink, consistent Note surface.');
