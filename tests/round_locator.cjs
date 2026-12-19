'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const A=require('../static/claim_alignment.js'),L=require('../static/round_locator.js');
require('../static/claim_model.js');require('../static/round_weights.js');
const model=globalThis.MathPathClaimModel, weights=globalThis.MathPathRoundWeights;
const locator=(q,docs,m)=>L.locate(q,docs,m,weights);
const docs=['首错=0','第1步：3 的平方等于 9。','第2步：9 加 1 得 10。'];
const questions=['首错=0','第1步：平方得到 9。','第2步：9 加 1 等于 10。','给定 a=3。','第1步：平方得到 9。'];
const reviews=questions.map(reason=>({reason}));
function prepare(statements,items,ids=[],mode='independent'){
  const g=A.prepare(statements,items,ids,model,mode,locator);
  let row=g.next();while(!row.done)row=g.next();return row.value;
}
test('a status line is never offered as a source, including full-width punctuation',()=>{
  for(const raw of ['首错=0',' 首错 ： １２。 ','首错 = ？','首错=1！']){
    assert(L.header(raw));
    assert.equal(locator(raw,docs,model).reason,'status');
  }
  for(const raw of ['首错=1，x=0。','首错=1 或 2','第1步：首错=1。','首错=1.25','a=0']){
    assert(!L.header(raw));
  }
  assert.equal(L.step('核查第（5）步'),5);
  assert.equal(L.step('第三步的式子'),3);
  assert.equal(L.step('2. 图示'),0);
  const r=locator('检查数 9 在第1步的平方。',['首错=1','首错=1，计算 3²=9。'],model);
  assert.deepEqual(r.order.map(t=>t.index),[1]);
  assert.equal(locator('x',['首错=3','首错=0'],model).reason,'empty');
});
test('selective results keep original sentence IDs, abstentions and repeated references',()=>{
  const state=prepare(docs,reviews);
  const a=A.solve(state);
  assert.deepEqual(a.map(t=>t.index),[null,1,2,null,1]);
  assert.equal(a[0].withheld,'status');
  assert.equal(A.flags(a[0]).issue,null);
  assert.equal(a[3].withheld,'scope');
  assert.equal(A.flags(a[3]).issue,'scope');
  assert.equal(a[1].runnerUp,2);
  assert.equal(a[2].stepHint,true);
  const fixed=A.solve(state,new Map([[0,2],[1,null],[3,1]]));
  assert.deepEqual(fixed.map(t=>t.index),[2,null,2,1,1]);
  assert.equal(fixed[3].pinned,true);
  assert.deepEqual(A.solve(state),a);
  assert.throws(()=>A.solve(state,new Map([[0,12]])));
});
test('direct references and distinct-source assignment keep precedence',()=>{
  const ids=['N','B','C'];
  const state=prepare(docs,[{reason:'首错=0',claim:'C'},...reviews],ids);
  assert.deepEqual(A.solve(state)[0],{index:2,direct:true});
  assert.throws(()=>A.solve(state,new Map([[0,1]])));
  for(const mode of ['partial','complete']){
    const rows=reviews.slice(0,mode==='partial'?2:3);
    const normal=prepare(docs,rows,[],mode);
    assert(!normal.located);
    assert.deepEqual(A.solve(normal),A.align(docs,rows,[],model,mode));
  }
});
test('progress contains explicit choices, never cached rankings',()=>{
  const progress={schema:'mathpath-review-progress-1',mode:'independent',rowBase:1,
    ids:[],statements:docs,reviews:reviews.map(r=>({...r,claim:''})),stepReview:true,
    pins:[{review:3,statement:null},{review:5,statement:2}]};
  assert.deepEqual(A.progress({...progress,located:new Map()}),progress);
  assert.throws(()=>A.progress({...progress,stepReview:1}));
  assert.throws(()=>A.progress({...progress,mode:'partial'}));
  const old={...progress};delete old.stepReview;
  assert.deepEqual(A.progress(old),old);
});
test('all previous status lines and display decisions reproduce the local model',()=>{
  const {packets}=require('../evals/record_audit/packets.cjs');
  for(const t of packets()){
    const before=t.statements.slice();
    const state=prepare(t.statements,t.reviews.map(reason=>({reason})));
    const computed=A.solve(state);
    assert.deepEqual(t.statements,before);
    for(const [k,txt] of t.reviews.entries()){
      const q=locator(txt,t.statements,model),row=computed[k];
      assert.equal(row.index,q.reason?null:q.order[0].index);
      if(!q.reason)assert(!L.header(t.statements[row.index]));
      else assert.equal(row.withheld,q.reason);
    }
  }
});
