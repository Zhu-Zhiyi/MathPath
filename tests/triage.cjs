'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const A=require('../static/claim_alignment.js'),R=require('../static/claim_ranker.js');
const P=require('../static/claim_priority.js');
const {historical}=require('../evals/triage/evaluate.cjs');
require('../static/claim_model.js');
const m=globalThis.MathPathClaimModel;
const docs=['点 3 和 18 的圆周距离为 15，连红边。','点 8 和 18 的圆周距离为 10，连蓝边。',
  '点 8 和 13 的圆周距离为 5，连蓝边。','点 3 和 13 的圆周距离为 10，连蓝边。'];
const reviews=['3 与 18 的差是 15 还是 10？需要检查有没有蓝边。','点 3 和 18 的差是不是决定红边？',
  '请核对点 8 和 18 的距离是否真的是 10。','需要确认 13 和 8 是否隔 5 格。'].map(reason=>({reason}));
function prepare(qs=reviews,ids=[]){
  const gen=A.prepare(docs,qs,ids,m);
  let next;do{next=gen.next();}while(!next.done);
  return next.value;
}
test('disagreement flags do not change the learned alignment',()=>{
  const found=A.solve(prepare());
  assert.deepEqual(found.map(t=>t.index),[3,0,1,2]);
  assert.deepEqual(found.map(t=>t.lexical),[2,0,1,3]);
  assert.deepEqual(found.map(t=>A.flags(t).issue),['changed',null,null,'method_disagreement']);
  const chosen=P.choose(found);
  assert.deepEqual(chosen.extra,[3]);
  assert.deepEqual(chosen.pool,[1,2,3]);
  assert.equal(chosen.close.length,chosen.extra.length);
  // The targets below are arbitrary permutations to test evaluation only.
  const a=P.measure(found,[2,0,1,3]),b=P.measure(found,[3,0,1,2]);
  assert.equal(a.expected,1/3);assert.equal(b.expected,0);
  assert.equal(a.extra,b.extra);assert.equal(a.added,1);assert.equal(b.added,0);
  assert.deepEqual(chosen,P.choose(found));
  assert.throws(()=>P.measure(found,[0,0,1,3]));
});
test('both assignments preserve references and pins, including the last row and undo',()=>{
  const qs=reviews.map((v,i)=>i===1?{...v,claim:'A'}:v);
  const state=prepare(qs,['A','B','C','D']);
  const matches=A.solve(state);
  const pinned=A.solve(state,new Map([[3,3]]));
  for(const t of [pinned[1],pinned[3]]){
    assert.equal(A.flags(t).issue,null);assert.equal(t.lexical,undefined);
  }
  for(const v of [0,2]){
    assert.ok([1,2].includes(pinned[v].index));assert.ok([1,2].includes(pinned[v].lexical));
  }
  const last=A.solve(state,new Map([[0,2],[3,3]]));
  assert.equal(last[2].index,1);assert.equal(last[2].lexical,1);
  assert.equal(A.flags(last[2]).issue,'last_remaining');assert.deepEqual(P.choose(last).pool,[]);
  const fixed=A.solve(state,new Map([[0,2],[3,3],[2,1]]));
  assert(fixed.every(t=>!A.flags(t).issue));assert.deepEqual(A.solve(state),matches);
});
test('a tied lexical alternative is disclosed and never counted twice',()=>{
  const rows=A.align(docs,['甲','乙','丙','丁'].map(reason=>({reason:'未提文字'+reason})),[],m);
  assert.ok(rows.every(t=>t.lexicalTie&&A.flags(t).existing));
  const g=P.measure(rows,[0,1,2,3]);
  assert.equal(g.expected,0);assert.equal(g.extra,0);assert.equal(g.existing,4);
});
test('for any constrained order, the lexical assignment maximizes the remaining similarity',()=>{
  for(let i=0;i<docs.length;i++)for(let j=0;j<docs.length;j++){
    const t=A.solve(prepare(),new Map([[i,j]]));
    const scores=reviews.map(r=>R.features(r.reason,docs).sort((a,b)=>a.index-b.index).map(v=>v.x[1]));
    const got=t.reduce((s,r,k)=>s+(r.pinned?0:scores[k][r.lexical]),0);
    const allowed=scores.filter((_,k)=>k!==i).map(xs=>xs.filter((_,c)=>c!==j));
    assert.ok(Math.abs(A.maximize(allowed).total-got)<1e-9);
  }
});
test('frozen exploratory data and matched-cost counterfactuals',()=>{
  const r=historical();
  const a=r.transfer.primary;
  assert.deepEqual([a.disagreement,a.disagreementErrors,a.closest,a.covered,a.selected],[58,28,6,49,12]);
  assert.equal(a.expected,2.07152292);
  assert.equal(r.transfer.reverseOrder.added,8);
  assert.equal(r.reverseTopic.primary.added,31);assert.equal(r.teaching.primary.added,1);
});
