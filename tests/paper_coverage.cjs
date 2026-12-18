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
