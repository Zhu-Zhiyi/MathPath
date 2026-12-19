'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {annotated}=require('./packets.cjs');
const L=require('../../static/round_locator.js'),R=require('../../static/claim_ranker.js');
const {inspect}=require('../../static/step_notes.js');
const exclude=['A1','B5','C5','C6','C3'];
const sum=xs=>xs.reduce((a,b)=>a+b,0),count=(xs,f)=>xs.filter(f).length;
function zero(n,h,k){
  assert(h<=n&&k<=n);
  let p=1;
  for(let i=0;i<k;i++)p*=Math.max(0,n-h-i)/(n-i);
  return p;
}
function check(groups){
  const xs=[];
  for(const {case:c,valid,parts,raw} of groups){
    if(!valid||exclude.includes(c.key))continue;
    const warnings=inspect(raw.events['trace-merge'].output.argument,5);
    for(const [i,slot] of raw.trace.items.entries()){
      const routes=[['P','attempt'],['X','explore']].map(([prefix,key])=>{
        const s=parts[key].statements,support=parts[key].a.draft[i];
        const pool=s.map((txt,index)=>({txt,id:index+1})).filter(t=>!L.header(t.txt));
        assert(support.every(n=>pool.some(t=>t.id===n)));
        const refs=slot.refs.filter(id=>id[0]===prefix).map(id=>Number(id.slice(1)));
        assert(refs.every(n=>pool.some(t=>t.id===n)));
        const ranked=R.features(c.steps[i],pool.map(t=>t.txt)).sort((a,b)=>b.x[3]-a.x[3]);
        const bm25=ranked.slice(0,refs.length).map(e=>pool[e.index].id);
        return {route:prefix,k:refs.length,n:pool.length,support,refs,bm25};
      });
      const hit=key=>routes.some(t=>t[key].some(n=>t.support.includes(n)));
      xs.push({topic:c.key,step:i+1,explicit:!!parts['trace-merge'].a.draft[i].length,
        warning:warnings[i].warning,refs:hit('refs'),bm25:hit('bm25'),
        random:1-routes.reduce((p,t)=>p*zero(t.n,t.support.length,t.k),1),routes});
    }
  }
  assert.equal(xs.length,65);
  function summarize(rows){
    const names=[...new Set(rows.map(r=>r.topic))];
    const delta=names.map(key=>sum(rows.filter(t=>t.topic===key).map(t=>Number(t.refs)-Number(t.bm25))));
    return {n:rows.length,read:sum(rows.flatMap(r=>r.routes.map(t=>t.k))),
      selected:count(rows,r=>r.routes.some(t=>t.k)),ref:count(rows,r=>r.refs),bm25:count(rows,r=>r.bm25),
      random:Number(sum(rows.map(r=>r.random)).toFixed(6)),alert:count(rows,r=>r.warning),
      better:count(delta,d=>d>0),worse:count(delta,d=>d<0),same:count(delta,d=>!d)};
  }
  return {all:summarize(xs),omitted:summarize(xs.filter(t=>!t.explicit)),rows:xs};
}
if(require.main===module){
  const report=check(annotated());
  const file=path.resolve(__dirname,'followup.json');
  if(process.argv.includes('--write'))fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');
  assert.deepEqual(report,JSON.parse(fs.readFileSync(file,'utf8')));
  console.log('All eligible steps',report.all,'Omitted steps',report.omitted);
}
module.exports={check,zero};
