'use strict';
// Offline, no fitting here. node evals/source_check/evaluate.cjs --check
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {rows,round,floor}=require('./rows.cjs');
require('../../static/source_model.js');
const model=globalThis.MathPathSourceModel;
const metrics=['correct','other','missing'];
const scores={gap:r=>r.x[13],first:r=>r.x[12],learned:r=>r.z};
const sum=a=>a.reduce((s,x)=>s+x,0);
const mean=a=>round(sum(a)/a.length);
function table(a){
  const result={n:a.length,hits:sum(a.map(r=>r.hit))};
  for(const key of ['eligible','high','cautious']){
    const on=a.filter(r=>r[key]);
    result[key]={shown:on.length,correct:sum(on.map(r=>r.hit))};
  }
  return result;
}
// No labels are involved in choosing the cutoff. For equal scores crossing it,
// report the expected count under uniform selection within the tied block.
function sorted(a,metric){
  return a.map(r=>({value:round(scores[metric](r)),group:r.group,kind:r.outcome})).sort((x,y)=>y.value-x.value);
}
function top(a,k,multiplicity=null){
  const out={correct:0,other:0,missing:0};
  for(let i=0;i<a.length&&k>0;){
    const start=i,score=a[i].value;
    let count=0;
    do{count+=multiplicity?multiplicity[a[i].group]:1;i++;}while(i<a.length&&a[i].value===score);
    if(!count)continue;
    const keep=Math.min(count,k);
    for(let j=start;j<i;j++)out[a[j].kind]+=keep*(multiplicity?multiplicity[a[j].group]:1)/count;
    k-=keep;
  }
  return out;
}
function usableSummary(values){
  return Object.fromEntries(metrics.map(m=>[m,mean(values.map(a=>a[m]))]));
}
function compare(cases){
  const panels=Array.from({length:11},(_,i)=>{
    const pool=cases.filter(r=>r.offset===0||r.offset===i+1);
    assert.equal(pool.length,576);
    const eligible=pool.filter(t=>t.eligible),k=Math.min(230,eligible.length);
    const lists=Object.fromEntries(Object.keys(scores).map(s=>[s,sorted(eligible,s)]));
    const matched=Object.fromEntries(Object.keys(scores).map(s=>[s,top(lists[s],k)]));
    const p90=eligible.filter(r=>r.high);
    const gate=Object.fromEntries(metrics.map(m=>[m,p90.filter(r=>r.outcome===m).length]));
    const control=top(lists.gap,p90.length);
    return {offset:i+1,lists,matched,k,p90:{n:p90.length,gate,control}};
  });
  const averages={k:mean(panels.map(r=>r.k)),p90k:mean(panels.map(r=>r.p90.n))};
  for(const method of Object.keys(scores))averages[method]=usableSummary(panels.map(p=>p.matched[method]));
  for(const method of ['gate','control'])averages[method]=usableSummary(panels.map(p=>p.p90[method]));
  const effect=mean(panels.map(p=>p.matched.learned.correct-p.matched.gap.correct));
  let seed=20261219;
  const draw=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const samples=[];
  for(let b=0;b<5000;b++){
    const counts=Array(24).fill(0);
    for(let j=0;j<24;j++)counts[Math.floor(24*draw())]++;
    const delta=mean(panels.map(p=>top(p.lists.learned,230,counts).correct-top(p.lists.gap,230,counts).correct));
    samples.push(delta);
  }
  samples.sort((a,b)=>a-b);
  const interval=[samples[125],samples[4874]];
  return {averages,effect,interval,panels:panels.map(({lists,...p})=>p)};
}
function evaluate(records,prefix){
  const cases=rows(records,prefix,model);
  const summary=a=>({full:table(a.filter(r=>r.offset===-1)),present:table(a.filter(r=>r.offset>0)),
    missing:table(a.filter(r=>r.offset===0))});
  const byTopic=records.map(({id},i)=>({id,...summary(cases.filter(r=>r.group===i))}));
  return {...summary(cases),byTopic,...compare(cases)};
}
function overlap(t,v){
  const tidy=s=>s.normalize('NFKC').toLowerCase().replace(/[‐‑‒–—−]/gu,'-').replace(/\s+/gu,'');
  const get=rs=>rs.flatMap(g=>g.statements.concat(g.reviews)).map(tidy);
  const known=new Set(get(t)),fresh=get(v);
  return {t:known.size,v:new Set(fresh).size,shared:fresh.filter(x=>known.has(x)).length};
}
if(require.main===module){
 const t=require('../triage/samples.json').rounds;
 const out={cutoff:round(floor),dev:evaluate(t,'T')};
 const a=out.dev;
 assert.equal(a.full.hits,211);assert.equal(a.missing.high.shown,67);
 assert.equal(a.present.eligible.correct,2201);
 assert.equal(round(a.averages.gate.correct-a.averages.control.correct),4);
 if(!process.argv.includes('--dev')){
   const v=require('./samples.json').rounds;
   out.overlap=overlap(t,v);
   out.validation=evaluate(v,'V');
   const dest=path.join(__dirname,'results.json');
   if(process.argv.includes('--write'))fs.writeFileSync(dest,JSON.stringify(out,null,2)+'\n');
   else assert.deepEqual(out,JSON.parse(fs.readFileSync(dest,'utf8')));
 }else if(process.argv.includes('--write'))throw Error('Never save incomplete results');
 for(const [name,r] of [['development',out.dev],['validation',out.validation]]){
   if(!r)continue;
   console.log(name,'3,744 queries, 5,000 topic bootstrap draws');
   for(const k of ['full','present','missing'])console.log(k,JSON.stringify(r[k]));
   console.log('matched',JSON.stringify(r.averages),'change',r.effect,'interval',r.interval);
 }
 if(out.overlap)console.log('overlap',JSON.stringify(out.overlap));
}
module.exports={top,sorted,table,compare,overlap};
