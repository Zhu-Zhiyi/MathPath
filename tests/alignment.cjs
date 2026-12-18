'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict');
const A=require('../static/claim_alignment.js');
const R=require('../static/claim_ranker.js');
const C=require('../static/cyclic_check.js');
const {claims,prompts}=require('../web/examples.js');
const {check,evaluateGroup}=require('../evals/align_reviews.cjs');
require('../static/claim_model.js');
const m=globalThis.MathPathClaimModel;
const rows=xs=>xs.map(reason=>({reason}));
function brute(scores){
  const n=scores.length;
  const opt=Array.from({length:n},()=>Array(n).fill(-Infinity));
  function extend(perm,value) {
    if(perm.length===n){
      perm.forEach((j,i)=>opt[i][j]=Math.max(opt[i][j],value));return;
    }
    for(let j=0;j<n;j++) if(!perm.includes(j))
      extend([...perm,j],value+scores[perm.length][j]);
  }
  extend([],0);return opt;
}

test('assignment and each exclusion loss agree with exhaustive permutations, including ties',()=>{
  let seed=11369;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)>>>8)%13-6;
  for(let n=1;n<=7;n++)for(let round=0;round<15;round++){
    const s=Array.from({length:n},()=>Array.from({length:n},random));
    const opt=brute(s), got=A.maximize(s);
    assert.equal(got.total,Math.max(...opt[0]));
    assert.equal(new Set(got.assignment).size,n);
    got.assignment.forEach((j,i)=>{
      assert.equal(opt[i][j],got.total);
      assert.equal(got.penalties[i],n===1?null:got.total-Math.max(...opt[i].filter((_,k)=>k!==j)));
    });
  }
});
test('ties are disclosed and fractional scores use the precision of the frozen features',()=>{
  assert.deepEqual(A.maximize([[1,2],[1,2]]).penalties,[0,0]);
  assert.deepEqual(A.maximize([[1,1+1e-11],[1,1]]).assignment,[1,0]);
  const many=Array.from({length:60},(_,i)=>Array.from({length:60},(_,j)=>i===59-j?43.1:0));
  assert.equal(A.maximize(many).total,2586);
  for(const bad of [[], [[NaN]],[[Infinity]], [[101]], [[1,2]], [[1],[1]],Array(2),[Array(1)]])
    assert.throws(()=>A.maximize(bad));
});
test('matching uses the visible text and survives order changes in the public example',()=>{
  const reasons=prompts.map((xs,i)=>xs[+(i===2)]);
  assert.equal(R.rank(reasons[2],claims,m).items[0].index,0);
  for (const docs of [claims,claims.slice().reverse(),[claims[2],claims[1],claims[3],claims[0]]])
    for(const order of [[2,0,1,3],[0,1,2,3],[3,2,1,0]]){
      const found=A.align(docs,rows(order.map(i=>reasons[i])),[],m);
      assert.deepEqual(found.map(t=>docs[t.index]),order.map(i=>claims[i]));
      assert.equal(found[order.indexOf(2)].signal,false);
      assert.equal(found[order.indexOf(2)].rank,2);
    }
});
test('all sixteen wording combinations use the same scorer and never change the source',()=>{
  const original=JSON.stringify({claims,prompts});
  for(let mask=0;mask<16;mask++){
    const queries=prompts.map((p,i)=>p[(mask>>i)&1]);
    const found=A.align(claims,rows(queries),[],m);
    const matrix=queries.map(q=>R.rank(q,claims,m).items.sort((x,y)=>x.index-y.index).map(t=>t.score));
    const target=brute(matrix);
    for(const [i,f] of found.entries()){
      assert.equal(f.independent,R.rank(queries[i],claims,m).items[0].index);
      assert.ok(Math.abs(target[i][f.index]-Math.max(...target[i]))<1e-8);
    }
    if(mask===15)assert.equal(found.filter((t,i)=>t.index===i).length,2);
  }
  assert.equal(JSON.stringify({claims,prompts}),original);
});
test('do not override valid references, even on repeated text or a contradictory review',()=>{
  const docs=['命题甲','命题乙','命题丙'], ids=['A','B','C'];
  const review=[{claim:'A',reason:'命题乙'}, {claim:'C',reason:'命题丙'},{reason:'命题甲'}];
  const f=A.align(docs,review,ids,m);
  assert.deepEqual(f.map(x=>x.index),[0,2,1]);
  assert.ok(f[0].direct && f[1].direct && f[2].forced);
  const r=['C','A','B'].map(claim=>({claim,reason:'同一条'}));
  assert.deepEqual(A.align(['甲','甲','乙'],r,ids,null).map(t=>t.index),[2,0,1]);
});
test('reject incomplete, repeated, conflicting, stale, unknown and many-to-one inputs',()=>{
  const docs=['原句甲','原句乙'], rs=rows(docs);
  for(const [input,reviews,ids=[]] of [
    [docs,[rs[0]]],[['原句甲','原 句甲'],rs],[docs,rows(['意见','意见'])],
    [docs,rows(['意见',' '])],[docs,rows(['意见','过'.repeat(4001)])],
    [docs,rs,['x','x']],[docs,rs,['a']],[docs,[{claim:'absent',reason:'意见'},rs[0]],['a','b']],
    [docs,rs.map(r=>({...r,claim:'a'})),['a','b']]])assert.throws(()=>A.align(input,reviews,ids,m));
  const data=[{y:0,xs:[[1],[0]]},{y:0,xs:[[0],[1]]}];
  assert.throws(()=>evaluateGroup(data,x=>x[0]));
});
test('manual corrections preserve references, reassign unused columns, and undo exactly',()=>{
  const reviews=rows(prompts.map(p=>p[0])), ids=['a','b','c','d'];
  reviews[0].claim='a';
  const gen=A.prepare(claims,reviews,ids,m);
  let step;
  do{step=gen.next();}while(!step.done);
  const state=step.value;
  const first=A.solve(state);
  assert.deepEqual(first.map(t=>t.index),[0,1,2,3]);
  const fixed=A.solve(state,new Map([[1,2]]));
  assert.ok(fixed[0].direct&&fixed[1].pinned);
  assert.deepEqual(fixed.map(t=>t.index),[0,2,1,3]);
  assert.deepEqual(first,A.solve(state));
  for(const invalid of [[[2,0]],[[1,2],[3,2]],[[0,1]],[[99,1]],[[1,99]]])
    assert.throws(()=>A.solve(state,new Map(invalid)));
});
test('the decoder sees only scores, and does not optimize the expected answers',()=>{
  const rows=[{xs:[[4],[3]],y:0},{xs:[[9],[1]],y:1}];
  const result=evaluateGroup(rows,x=>x[0]);assert.equal(result.matched,0);
  const other=evaluateGroup(rows.map(t=>({...t,y:1-t.y})),x=>x[0]);
  assert.equal(other.matched,2);assert.equal(other.collisions,1);
});
test('reverse and forward retrieval, all records in each split and the published baseline',()=>{
  const result=check();
  for(const [key,n,ind,whole,gains,losses,base] of [
      ['transfer',442,318,377,78,19,361],['teaching',66,49,56,12,5,60],['reverse',1797,1199,1373,242,68,1316]]){
    const {pairwise:v,tfidf:t}=result[key];
    assert.deepEqual([v.n,v.single.hits,v.matched.hits,v.gains,v.losses,t.matched.hits],[n,ind,whole,gains,losses,base]);
    assert.equal(v.improved+v.unchanged+v.declined,v.records);
    assert.equal(v.matched.hits-v.single.hits,v.net);
  }
  const p=result.transfer.pairwise;
  assert.equal(p.ties,0);assert.equal(p.permutationChanges,0);
  assert.equal(p.noSignal,1);assert.equal(p.matched.perfect,12);
  assert.deepEqual(p.recordBootstrap95,[0.09405941,0.17361111]);
});
test('five-point verifier works on every selectable vertex in this recorded round',()=>{
  for(let v=0;v<43;v++){
    const points=[0,3,8,13,v];
    if(new Set(points).size<5)continue;
    const result=C.verify(points,C.original);
    assert.equal(result.pairs.length,10);
    for(const {a,b,red} of result.pairs)
      assert.equal(red,[a-b,b-a].some(x=>C.original.includes((43+x)%43)));
  }
});
