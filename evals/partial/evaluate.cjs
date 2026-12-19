'use strict';
// node evals/partial/evaluate.cjs --check. Offline, no fitted parameters here.
// Read only. No API calls, fitting or edits to the data. The label array is
// used solely for scoring the assignments. Repeated subsets are dependent.
const assert=require('node:assert/strict');
const A=require('../../static/claim_alignment.js');
require('../../static/claim_model.js');
const records=require('../triage/samples.json').rounds;
const saved=require('../triage/results.json').fresh.predictions;
const n=12,L=1<<n, scale=1e11;
assert.equal(records.length,24);
const masks=Array.from({length:n+1},()=>[]);
for(let m=0;m<L;m++){let cnt=0;for(let j=m;j;j&=j-1)cnt++;masks[cnt].push(m)}
const empty=()=>Array.from({length:n+1},(_,k)=>({k,sets:0,items:0,ind:0,partial:0,fix:0,breaks:0,tied:0}));
const byRecord=[];
for(const record of records){
 const {statements,reviews,id}=record;
 assert.equal(statements.length,n);assert.equal(reviews.length,n);
 const gen=A.prepare(statements,reviews.map(reason=>({reason})),[],globalThis.MathPathClaimModel);
 let next;do{next=gen.next();}while(!next.done);
 const state=next.value,base=A.solve(state),canonical=saved.find(x=>x.id===id).ranker;
 assert.deepEqual(base.map(b=>b.index),canonical);
 const candidates=Array.from({length:n},(_,i)=>state.candidates.get(i));
 const cols=candidates[0].map(x=>x.index);
 for(const list of candidates)assert.deepEqual(list.map(x=>x.index),cols);
 const scores=candidates.map(list=>list.map(t=>t.score));
 const ints=scores.map(row=>row.map(t=>Math.round(t*scale)));
 const imax=scores.map(row=>row.indexOf(Math.max(...row)));
 const single=imax.map(j=>cols[j]);
 assert.deepEqual(single,base.map(b=>b.independent));
 const totals=empty(),selected=[];
 const dyn=Array.from({length:n+1},()=>new Float64Array(L));
 function visit(start){
  for(let i=start;i<n;i++){
   selected.push(i);
   const k=selected.length, ds=totals[k], input=selected.map(r=>scores[r]);
   const result=A.maximizePartial(input);
   const chosen=result.assignment;
   assert.equal(chosen.length,k);
   assert.equal(new Set(chosen).size,k);
   const optimum=chosen.reduce((a,c,t)=>a+ints[selected[t]][c],0);
   // Independent DP over used columns for this entire prefix, exact integer scores.
   const prev=dyn[k-1],now=dyn[k],w=ints[i];let best=-Infinity;
   for(const M of masks[k]){
    let value=-Infinity;
    for(let bits=M;bits;bits&=bits-1){
     const one=bits&-bits;
     const s=prev[M^one]+w[31-Math.clz32(one)];
     if(s>value)value=s;
    }
    now[M]=value;if(value>best)best=value;
   }
   assert.equal(best,optimum);
   const pred=chosen.map(c=>cols[c]);
   if(k===n)assert.deepEqual(pred,canonical);
   if(k===1)assert.equal(pred[0],single[i]);
   assert.equal(new Set(record.targets).size,n);
   ds.sets++;ds.items+=k;ds.tied+=Number(result.penalties.some(p=>p===0));
   for(let a=0;a<k;a++){
    const j=selected[a],truth=record.targets[j],old=single[j]===truth,got=pred[a]===truth;
    ds.ind+=Number(old);ds.partial+=Number(got);ds.fix+=Number(got&&!old);ds.breaks+=Number(!got&&old);
   }
   visit(i+1);
   selected.pop();
  }
 }
 visit(0);
 byRecord.push({id,counts:totals.slice(1)});
}
const overall=empty().slice(1).map((line,i)=>{
 const rows=byRecord.map(g=>g.counts[i]);
 for(const key in line)if(key!=='k')line[key]=rows.reduce((s,r)=>s+r[key],0);
 assert.equal(line.sets,24*masks[i+1].length);
 assert.equal(line.items,line.k*line.sets);
 assert.equal(line.ind*288,211*line.items);
 assert.equal(line.partial-line.ind,line.fix-line.breaks);
 return {...line,individualPct:100*line.ind/line.items,partialPct:100*line.partial/line.items,
         improved:rows.filter(r=>r.ind<r.partial).length,same:rows.filter(r=>r.ind===r.partial).length,
         worse:rows.filter(r=>r.ind>r.partial).length};
});
assert.equal(overall[11].partial,249);
assert.equal(overall.reduce((a,t)=>a+t.sets,0),24*4095);
const output={overall,byRecord};
// The historical calculation uses separate Python integer min-cost flow.
// Compare every row of its report with the JS solver that the reader runs.
function verifyHistorical(){
 const R=require('../../static/claim_ranker.js');
 const {decode}=require('../claim_ranking/evaluate.cjs');
 const data=require('../claim_ranking/features.json');
 const savedHistory=require('./historical.json');
 for(const split of ['transfer','teaching']){
  const rows=decode(data,split);
  assert.equal(rows.length,savedHistory[split].rows.length);
  rows.forEach((group,index)=>{
   const scores=group.map(r=>r.xs.map(x=>R.score(x,globalThis.MathPathClaimModel)));
   const n=group.length;
   const counts={group:index+1,n,single:0,hits:0,reverse:0,fix:0,breaks:0,
    full:A.maximize(scores).assignment.filter((j,i)=>j===group[i].y).length};
   for(let drop=0;drop<n;drop++){
    const input=scores.filter((r,i)=>i!==drop);
    const best=A.maximizePartial(input);
    const reversed=A.maximizePartial([...input].reverse().map(r=>[...r].reverse()));
    assert.equal(best.total,reversed.total);
    input.forEach((r,i)=>{
     const y=group[i>=drop?i+1:i].y;
     const initial=r.indexOf(Math.max(...r))===y,hit=best.assignment[i]===y;
     counts.single+=Number(initial);
     counts.hits+=Number(hit);
     counts.fix+=Number(!initial&&hit);
     counts.breaks+=Number(initial&&!hit);
     counts.reverse+=Number(n-1-reversed.assignment[input.length-1-i]===y);
    });
   }
   assert.deepEqual(counts,savedHistory[split].rows[index]);
  });
 }
}
if(process.argv.includes('--check')){
 assert.deepEqual(output,require('./results.json'));
 verifyHistorical();
}
if(process.argv.includes('--json'))console.log(JSON.stringify(output,null,2));
else{
 console.table(overall.map(r=>({保留意见:r.k,子集数:r.sets,逐条首选:r.individualPct.toFixed(2),
   部分配对:r.partialPct.toFixed(2),改善:r.improved,持平:r.same,下降:r.worse})));
 console.log('全部 98,280 个子集的最优总分已用独立动态规划核对。不同子集共享原文，主题数为 24。');
}
