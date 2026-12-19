'use strict';
// Exploratory follow-up after seeing the 24 records. No training or model calls.
// Keep the data, selections and primary metrics in evaluate.cjs untouched.
const assert=require('node:assert/strict');
const A=require('../../static/claim_alignment.js');
const P=require('../../static/claim_priority.js');
require('../../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const corpus=require('./samples.json').rounds;
const main=require('./results.json').fresh;

function prepare(s,text=s.reviews){
  const stream=A.prepare(s.statements,text.map(reason=>({reason})),[],model);
  let out;
  do{out=stream.next();}while(!out.done);
  return out.value;
}
function tally(s,selected,includeExtra){
  const flags=selected.map(A.flags);
  const order=flags.flatMap((f,i)=>f.existing || (includeExtra&&f.additional)?[i]:[]);
  return new Map(order.map(i=>[i,s.targets[i]]));
}
const correct=(s,r)=>r.filter((x,i)=>x.index===s.targets[i]).length;
function diagnose(s,k){
  // Neither of these predictions uses an answer key.
  const prepared=prepare(s),base=A.solve(prepared);
  const stored=main.predictions[k];
  assert.equal(s.id,stored.id);
  assert.deepEqual(base.map(t=>t.index),stored.ranker);
  assert.deepEqual(P.choose(base).extra,stored.extra);
  const lexicalSingle=base.filter((t,i)=>{
    const row=prepared.candidates.get(i);
    const best=row.reduce((a,b)=>a.tfidf>=b.tfidf?a:b);
    return best.index===s.targets[i];
  }).length;
  const lexicalJoint=base.filter((t,i)=>t.lexical===s.targets[i]).length;
  const a=base.map((t,i)=>t.independent===s.targets[i]);
  const b=base.map((t,i)=>t.index===s.targets[i]);
  // Counterfactual only: provide *perfect* links for the whole marked subset.
  const old=tally(s,base,false),extended=tally(s,base,true);
  const n=base.length;
  return {id:s.id,lexicalSingle,lexicalJoint,individual:a.filter(Boolean).length,joint:b.filter(Boolean).length,
          repaired:b.filter((v,i)=>v&&!a[i]).length,spoiled:a.filter((v,i)=>v&&!b[i]).length,
          marked:old.size,extended:extended.size,
          leftAfterMarked:n-correct(s,A.solve(prepared,old)),
          leftAfterExtended:n-correct(s,A.solve(prepared,extended))};
}
function wording(){
  const s=corpus.find(g=>g.id==='T19');
  const applied=Array.from({length:4},(_,mask)=>{
    const texts=s.reviews.slice();
    if(mask&1)texts[7]=texts[7].replace('八分之一','1/8');
    if(mask&2)texts[11]=texts[11].replace('首项为七','首项为7');
    const matches=A.solve(prepare(s,texts));
    return {changeFraction:!!(mask&1),changeSeven:!!(mask&2),
            rows8and12:[matches[7].index+1,matches[11].index+1],matched:correct(s,matches)};
  });
  const state=prepare(s),pinned=A.solve(state,new Map([[11,s.targets[11]]]));
  return {originalTargets:[s.targets[7]+1,s.targets[11]+1],applied,
          withRow12Pinned:correct(s,pinned)};
}
function analyze(){
  const records=corpus.map(diagnose);
  const counts=Object.fromEntries(Object.keys(records[0]).filter(k=>k!=='id')
    .map(k=>[k,records.reduce((a,r)=>a+r[k],0)]));
  assert.equal(counts.joint,main.primary.n-main.primary.errors);
  assert.equal(counts.joint-counts.individual,counts.repaired-counts.spoiled);
  assert.equal(counts.marked,main.primary.existing);
  assert.equal(counts.extended-counts.marked,main.primary.extra);
  assert.equal(counts.lexicalJoint,main.primary.n-main.primary.lexicalErrors);
  const paired=records.map(r=>r.joint-r.individual);
  let state=20261218;
  const boot=Array.from({length:5000},()=>{
    let gain=0;
    for(let k=0;k<paired.length;k++){
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      gain+=paired[Math.floor(paired.length*state/4294967296)];
    }
    return 100*gain/main.primary.n;
  }).sort((a,b)=>a-b);
  const recordChanges={more:paired.filter(x=>x>0).length,tied:paired.filter(x=>x===0).length,
    less:paired.filter(x=>x<0).length,points95:[boot[125],boot[4874]]};
  return {counts,recordChanges,T19:wording(),records};
}
if(require.main===module){
  const result=analyze();
  if(!process.argv.includes('--all'))delete result.records;
  console.log(JSON.stringify(result,null,2));
}
module.exports={analyze};
