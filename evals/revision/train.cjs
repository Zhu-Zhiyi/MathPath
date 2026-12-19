'use strict';
// The fitting code never opens the new questions, final responses, or their labels.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {packets}=require('../record_audit/packets.cjs');
const tags=require('../record_audit/labels.json');
const L=require('../../static/round_locator.js');
require('../../static/claim_model.js');
const dot=(x,w)=>x.reduce((s,v,i)=>s+v*w[i],0);
const data=packets().flatMap(r=>r.reviews.map((q,i)=>{
  const gold=tags.find(t=>t.key===r.key).links[i];
  const d=L.describe(q,r.statements,globalThis.MathPathClaimModel);
  assert.equal(d.discard==='status',gold==='H');
  return {...d,topic:r.key.slice(0,2),local:Array.isArray(gold),gold};
})).filter(d=>!d.discard);
assert.equal(data.length,379);
const samples=data.filter(d=>d.local);
assert.equal(samples.length,334);
const topics=[...new Set(data.map(t=>t.topic))].sort();
function fit(train){
  const rank=Array(train[0].rows[0].vector.length).fill(0);
  const gate=Array(train[0].gate.length).fill(0);
  const local=train.filter(d=>d.local);
  const add=(a,b,m)=>{for(let k=0;k<a.length;k++)a[k]+=b[k]*m;};
  // Gradient descent on two regularized negative log likelihoods.
  // Give each query one vote, sharing its target mass over all valid sentences.
  for(let it=0;it<500;it++){
    const g=gate.map((v,i)=>i?v*0.003:0);
    for(const d of train)add(g,d.gate,(1/(1+Math.exp(-dot(d.gate,gate)))-Number(d.local))/train.length);
    add(gate,g,-0.9);
    const h=rank.map(v=>v*0.003);
    for(const {rows,gold}of local){
      const values=rows.map(row=>Math.exp(dot(row.vector,rank)));
      const total=values.reduce((s,v)=>s+v,0);
      for(const [j,row] of rows.entries()){
        const target=gold.includes(row.index+1)?1/gold.length:0;
        add(h,row.vector,(values[j]/total-target)/local.length);
      }
    }
    add(rank,h,-0.9);
  }
  const rounded=vs=>vs.map(v=>Number(v.toFixed(8)));
  return {rank:rounded(rank),gate:rounded(gate),stepBonus:1};
}
function tally(rows){
  const count=f=>rows.filter(f).length;
  return {local:count(t=>t.local),first:count(t=>t.hit),second:count(t=>t.two),
    withheld:count(t=>t.local&&t.blank),spurious:count(t=>!t.local&&!t.blank),
    total:count(t=>t.hit||(!t.local&&t.blank))};
}
function check(test,weights){
  return test.map(d=>{
    const got=L.choose(d,weights),blank=!!got.reason;
    const hit=n=>d.local&&!blank&&got.order.slice(0,n).some(t=>d.gold.includes(t.index+1));
    return {local:d.local,blank,hit:hit(1),two:hit(2)};
  });
}
if(require.main===module){
  const full=fit(data);
  const file=path.resolve(__dirname,'../../static/round_weights.js');
  const code='// Rebuild with node evals/revision/train.cjs --write\n'+
    'globalThis.MathPathRoundWeights = '+JSON.stringify(full)+';\n';
  const cv=topics.flatMap(key=>check(data.filter(d=>d.topic===key),fit(data.filter(d=>d.topic!==key))));
  console.log('Development only, 12 old topics:',tally(cv));
  console.log('Development refit:',tally(check(data,full)));
  if(process.argv.includes('--write'))fs.writeFileSync(file,code);
  assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),code);
}
