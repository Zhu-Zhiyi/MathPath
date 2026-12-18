'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {budget,check}=require('../evals/check_paper.cjs');
const {names}=require('../static/claim_ranker.js');

test('Two transfer directions and the teaching check use the documented model and labels',()=>{
  const {forward,reverse,teaching,forwardBudget:f,teachingBudget:t}=check();
  for (const [x,hits,delta] of [
    [forward,[285,299,311,318],[16,9,4]],
    [reverse,[1047,1134,1167,1199],[52,48,20]],
    [teaching,[44,49,49,49],[2,20,2]]]) {
    assert.deepEqual([x.bm25,x.tfidf,x.ablation,x.pairwise].map(y=>y.hits),hits);
    const {improved,tied,declined}=x.vsTfidf;
    assert.deepEqual([improved,tied,declined],delta);
  }
  assert.deepEqual([f.eligible,f.noSignal,f.prompts,f.extraRecovered],[442,0,100,26]);
  assert.deepEqual([f.onlyFirst,f.suggested,f.alwaysTwo].map(x=>[x.candidates,x.hits]),
    [[442,318],[542,344],[884,368]]);
  assert.equal(f.extraExpected,Number((100*50/442).toFixed(8)));
  assert.equal(f.extraExpectedWithinRecords,11.99090922);
  assert.deepEqual([t.eligible,t.noSignal,t.prompts,t.extraRecovered],[66,0,7,2]);
  assert.equal(t.extraExpected,Number((7*14/66).toFixed(8)));
});
test('No common cue excludes the row, even when the tie order would put it first',()=>{
  const none=names.map(()=>0);
  const b=budget([[{xs:[none,none],y:0}]],{weights:none,margin:0});
  assert.equal(b.eligible,0);
  assert.equal(b.noSignal,1);
  assert.equal(b.prompts,0);
  assert.equal(b.suggested.coverage,null);
  assert.equal(b.extraExpected,null);
});
test('A gap equal to the threshold requests the second sentence. Preserve within-record budgets.',()=>{
  const x=v=>names.map((_,i)=> i===1?v:0);
  const model={weights:x(1),margin:.25};
  const tied={xs:[x(.75),x(.5)],y:1}, strong={xs:[x(1),x(.5)],y:0};
  const b=budget([[tied],[strong,strong]],model);
  assert.equal(b.prompts,1);
  assert.equal(b.suggested.hits,3);
  assert.equal(b.suggested.candidates,4);
  assert.equal(b.extraExpected,.33333333);
  assert.equal(b.extraExpectedWithinRecords,1);
});

const {trace}=require('../evals/trace.cjs');
test('The item in the paper moves from third to first. The trace names the competing candidate.',()=>{
  const r=trace('transfer',12,5);
  assert.deepEqual([r.count,r.target,r.other,r.tfidfRank,r.pairwiseRank],[16,13,7,3,1]);
  assert.equal(r.gap,.89346975);
  for(const args of [['train',1,1],['transfer',0,1],['teaching',1,-1],['transfer',12,1.5]])
    assert.throws(()=>trace(...args),RangeError);
});
test('Tracing every test item recovers both rankings and decomposes positive and negative gaps',()=>{
  const corpus=require('../evals/claim_ranking/features.json');
  const saved=require('../evals/claim_ranking/results.json');
  for(const key of ['transfer','teaching']){
    let a=0,b=0;
    for(const [i,g] of corpus[key].groups.entries()) for(const [j,row] of g.entries()){
      const t=trace(key,i+1,j+1);
      assert.equal(t.target,row[0]+1);
      assert.notEqual(t.target,t.other);
      assert.ok(Math.abs(t.terms.reduce((s,f)=>s+f.contribution,0)-t.gap)<1e-6);
      assert.ok(t.pairwiseRank===1?t.gap>=0:t.gap<=0);
      a+=Number(t.tfidfRank===1);
      b+=Number(t.pairwiseRank===1);
    }
    assert.deepEqual([a,b],[saved[key].tfidf.hits,saved[key].pairwise.hits]);
  }
});
