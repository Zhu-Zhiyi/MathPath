'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const G=require('../static/source_guard.js');
const R=require('../static/claim_ranker.js');
const A=require('../static/claim_alignment.js');
const lesson=require('../evals/source_check/lessons.cjs');
const {top,sorted,overlap}=require('../evals/source_check/evaluate.cjs');
const t=require('../evals/triage/samples.json').rounds;
const guard=globalThis.MathPathSourceModel,model=globalThis.MathPathClaimModel;
const check=(r,options={})=>G.decide(r,guard,{cautious:true,...options});
function get(g,i,omit=false){
  return R.rank(g.reviews[i],g.statements.filter((_,j)=>!omit||g.targets[i]!==j),model);
}

test('Feature order and logistic coefficients agree with the portable feature extractor',()=>{
  assert.deepEqual(guard.features,[...R.names,'firstScore','gap']);
  assert.equal(guard.weights.length,14);
  assert.ok(guard.scale.every(v=>v>=.05));
  const rank=get(t[0],0);
  assert.deepEqual(G.vector(rank),[...rank.items[0].x,rank.items[0].score,rank.gap]);
  assert.throws(()=>G.vector({items:[]}));
  assert.throws(()=>G.score([2],guard));
  assert.throws(()=>G.score(Array(14).fill(NaN),guard));
});
test('Conservative prompting can only remove a recommendation, never reorder a candidate',()=>{
  for(const group of t)for(let i=0;i<12;i++)for(const remove of [false,true]){
    const result=get(group,i,remove);
    const copy=structuredClone(result);
    assert.equal(check(result,{cautious:false}).highlight,result.highlight);
    assert.ok(!check(result).highlight||result.highlight);
    assert.equal(check(result,{brokenReference:true}).highlight,false);
    assert.deepEqual(copy,result);
  }
});
test('No overlap, ambiguous source and invalid ID are distinct',()=>{
  const blank=R.rank('蔬菜水果',['一二三四','蓝色圆圈'],model);
  assert.equal(check(blank).reason,'no_overlap');
  const tie=R.rank('蓝色',['蓝色','蓝色'],model);
  assert.equal(check(tie).reason,'ambiguous');
  assert.equal(check(tie,{brokenReference:true}).reason,'reference');
});
test('A removed right coset statement still resembles its left coset neighbor',()=>{
  const present=get(t[13],3),removed=get(t[13],3,true);
  assert.equal(present.items[0].index,t[13].targets[3]);
  assert(check(present).highlight);
  assert(removed.highlight);assert.equal(check(removed).reason,'uncertain');
});
test('Keep the counterexamples: suppressing a correct hit and highlighting an absent one',()=>{
  const g=t[13],good=get(g,0),absent=get(t[18],10,true);
  assert.equal(good.items[0].index,g.targets[0]);
  assert(good.highlight);assert(!check(good).highlight);
  assert(check(absent).highlight);
});
test('A tied block at a budget boundary gets fractional credit after resampling',()=>{
  const records=[{value:6,kind:'correct',group:0},{value:4,kind:'other',group:1},{value:4,kind:'missing',group:2}];
  assert.deepEqual(top(records,2),{correct:1,other:.5,missing:.5});
  assert.deepEqual(top(records,1,[0,3,1]),{correct:0,other:.75,missing:.25});
  assert.deepEqual(top(records,10,[2,1,0]),{correct:2,other:1,missing:0});
  assert.equal(sorted([{x:Array(14).fill(3),group:0,outcome:'correct'}],'gap')[0].value,3);
});
test('The learning packet never leaks question IDs or manual assignments into inference',()=>{
  const materials=lesson.data(),encoded=lesson.packet(materials);
  assert.deepEqual(A.progress(encoded),encoded);
  assert.equal('targets'in encoded,false);assert.ok(!encoded.reviews.some(r=>r.claim));
  assert.deepEqual(encoded.ids,[]);assert.deepEqual(encoded.pins,[]);
  assert.deepEqual(lesson.packet({...materials,targets:[]}),encoded);
  lesson.verify();
});
test('Check literal overlap under NFKC, case, spaces and hyphens',()=>{
 const a=[{statements:['Ｍ－Ｎ','Xb'],reviews:['p=q']}],b=[{statements:['m – n'],reviews:['P = Q']}];
 assert.deepEqual(overlap(a,b),{t:3,v:2,shared:2});
});
