'use strict';
const assert=require('node:assert/strict');
const R=require('../../static/claim_ranker.js');
const G=require('../../static/source_guard.js');
require('../../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const {decode}=require('../claim_ranking/evaluate.cjs');
const train=decode(require('../claim_ranking/features.json'),'train').flat();
assert.equal(train.length,1797);
const wrong=train.map(({y,xs})=>Math.max(...xs.map((x,i)=>i===y?-Infinity:R.score(x,model))));
const floor=wrong.sort((a,b)=>a-b)[Math.ceil(wrong.length*.9)-1];
const full=()=>Array.from({length:12},(_,i)=>i);
const round=x=>Number(x.toFixed(10));

function rows(rounds,prefix,guard=null){
  assert.equal(rounds.length,24);
  const out=[];
  for(const [group,record] of rounds.entries()){
    const {statements,reviews,targets,id}=record;
    assert.equal(id,prefix+String(group+1).padStart(2,'0'));
    assert.equal(statements.length,12);assert.equal(reviews.length,12);
    assert.deepEqual([...targets].sort((a,b)=>a-b),full());
    for(const [i,text] of reviews.entries()){
      // No labels are supplied to the ranker or its confidence rule.
      for(let drop=-1;drop<12;drop++){
        const indices=full().filter(k=>k!==drop);
        const rank=R.rank(text,indices.map(k=>statements[k]),model);
        const x=G.vector(rank);
        const decision=guard&&G.decide(rank,guard,{cautious:true});
        const top=indices[rank.items[0].index];
        const outcome=drop===targets[i]?'missing':top===targets[i]?'correct':'other';
        const offset=drop<0?-1:(drop-targets[i]+12)%12;
        out.push({id,group,i,drop,x,offset,top,outcome,hit:Number(outcome==='correct'),
          signal:rank.signal,eligible:rank.highlight,high:rank.highlight&&x[12]>=floor,
          cautious:decision?.highlight, z:decision?.z});
      }
    }
  }
  assert.equal(out.length,24*12*13);
  return out;
}
module.exports={rows,round,floor};
