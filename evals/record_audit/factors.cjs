'use strict';
const assert=require('node:assert/strict');
const {A,rows,ranked,live,methods,mapMethods,count,sum,contrast}=require('./rank.cjs');
const sets={T:require('../triage/samples.json').rounds,V:require('../source_check/samples.json').rounds};

// Compute a range over all equal-score optimal permutations without using
// the targets in the actual prediction. In contrast to maximize(), this
// decomposition is exponential and only used to verify small evaluation sets.
function optimum(matrix,targets,choice){
  const n=targets.length,limit=1<<n;
  assert.ok(n>1&&n<=15);
  const m=matrix.map(row=>row.map(x=>Math.round(x*1e11)));
  const best=new Float64Array(limit),low=new Uint8Array(limit),high=new Uint8Array(limit);
  assert.equal(new Set(choice).size,n);
  for(let mask=1;mask<limit;mask++){
    let left=mask,i=n;
    while(left){i--;left&=left-1}
    let s=-Infinity,min=0,max=0;
    for(left=mask;left;left&=left-1){
      const bit=left&-left,j=31-Math.clz32(bit),rest=mask^bit;
      const v=m[i][j]+best[rest],hit=+(j===targets[i]);
      if(v>s){s=v;min=low[rest]+hit;max=high[rest]+hit}
      else if(v===s){min=Math.min(min,low[rest]+hit);max=Math.max(max,high[rest]+hit)}
    }
    best[mask]=s;low[mask]=min;high[mask]=max;
  }
  assert.equal(sum(choice.map((j,i)=>m[i][j])),best[limit-1]);
  return [low[limit-1],high[limit-1]];
}
function topic(r,weights){
  const liveRows=live(r.statements,r.reviews,'complete');
  const options=rows(r.statements,r.reviews,weights);
  const order=options[0].map(t=>t.index);
  for(const row of options)assert.deepEqual(row.map(t=>t.index),order);
  const scores=mapMethods(k=>{
    const individual=options.map(row=>ranked(row,k)[0]);
    const matrix=options.map(row=>row.map(t=>t[k]));
    const {assignment}=A.maximize(matrix);
    const joint=assignment.map(j=>order[j]);
    if(k==='full'){
      assert.deepEqual(individual,liveRows.map(t=>t.independent));
      assert.deepEqual(joint,liveRows.map(t=>t.index));
    }
    if(k==='tfidf')assert.deepEqual(joint,liveRows.map(t=>t.lexical));
    const bounds=optimum(matrix,r.targets.map(j=>order.indexOf(j)),assignment);
    const hits=a=>count(a,(j,i)=>j===r.targets[i]);
    const correct=[hits(individual),hits(joint)];
    assert.ok(bounds[0]<=correct[1]&&bounds[1]>=correct[1]);
    return {individual,joint,correct,bounds};
  });
  return {id:r.id,scores};
}
function factors(set,weights){
  const rounds=sets[set];assert.equal(rounds.length,24);
  const topics=rounds.map(t=>topic(t,weights));
  const grouped=rounds.map((round,t)=>round.targets.map((j,i)=>({j,i,t})));
  const correct=(k,mode)=>({j,i,t})=>topics[t].scores[k][mode][i]===j;
  const compare=(a,am,b,bm)=>contrast(grouped,correct(a,am),correct(b,bm));
  const aggregate=mapMethods(k=>{
    const add=field=>[0,1].map(i=>sum(topics.map(t=>t.scores[k][field][i])));
    return {correct:add('correct'),bounds:add('bounds'),jointMinusIndividual:compare(k,'joint',k,'individual')};
  });
  const differences={};
  for(const k of methods.slice(0,3)){
    differences[k]=Object.fromEntries(['individual','joint'].map(mode=>[mode,compare('full',mode,k,mode)]));
  }
  return {count:grouped.flat().length,aggregate,fullMinus:differences,topics};
}
module.exports={factors};
