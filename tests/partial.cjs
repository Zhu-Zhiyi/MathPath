'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const A=require('../static/claim_alignment.js');
const T=require('../static/round_review.js');
const R=require('../static/claim_ranker.js');
const original=require('../evals/partial/round-43.json');
require('../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const queries=texts=>texts.map(reason=>({reason}));
function prepare(docs,queries,ids=[],mode='partial'){
  const input=A.prepare(docs,queries,ids,model,mode);
  let t;do{t=input.next()}while(!t.done);return t.value;
}
test('each rectangular optimum and cost of forbidding each pair agree with exhaustive injections',()=>{
  let seed=872;
  function score(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return ((seed>>>12)%13)-6;
  }
  for(let n=1;n<=7;n++)for(let k=1;k<=n;k++)for(let run=0;run<10;run++){
    const matrix=Array.from({length:k},()=>Array.from({length:n},score));
    const record=JSON.stringify(matrix),best=matrix.map(row=>row.map(()=>-Infinity));
    function extend(part,total){
      const i=part.length;
      if(i===k){part.forEach((j,r)=>{best[r][j]=Math.max(best[r][j],total)});return;}
      for(let j=0;j<n;j++)if(!part.includes(j))extend([...part,j],total+matrix[i][j]);
    }
    extend([],0);
    const {assignment,total,penalties}=A.maximizePartial(matrix);
    assert.equal(total,Math.max(...best[0]));
    assert.equal(assignment.length,k);assert.equal(new Set(assignment).size,k);
    assert.equal(penalties.length,k);
    for(const [i,j]of assignment.entries()){
      assert.equal(best[i][j],total);
      assert.equal(penalties[i],n===1?null:total-Math.max(...best[i].filter((_,l)=>l!==j)));
    }
    assert.equal(JSON.stringify(matrix),record);
    if(k===n)assert.deepEqual(A.maximize(matrix),{assignment,total,penalties});
  }
});
test('invalid, tied, negative, all-zero, one-review and near-limit rectangular inputs',()=>{
  for(const bad of [null,[],[[]],[[1],[2]],[[1,3],[2]],[Array(3)],[[0,NaN]],[[1,Infinity]],[[101]],
    [[1,0],undefined],[[1,0],,],[[1,0],null],[Array(61).fill(0)]])assert.throws(()=>A.maximizePartial(bad));
  assert.deepEqual(A.maximizePartial([[0,0,0]]).penalties,[0]);
  assert.deepEqual(A.maximizePartial([[-2,-1,-5]]),{assignment:[1],penalties:[1],total:-1});
  assert.deepEqual(A.maximizePartial([[1,1+1e-11,1]]).assignment,[1]);
  const s=Array.from({length:59},(_,r)=>Array.from({length:60},(_,c)=>r===c?4:1));
  assert.equal(A.maximizePartial(s).total,4*59);
});
test('partial is opt-in, keeps original references, and does not force the last free review into one of several columns',()=>{
  const docs=['有界算子','谱半径','零特征值','伴随算子'];
  const reviews=[{claim:'A',reason:'伴随算子'},{reason:'谱半径'},{reason:'零特征值'}],ids=['A','B','C','D'];
  assert.throws(()=>A.align(docs,reviews,ids,model),/同样多/);
  assert.throws(()=>A.align(docs,reviews,ids,model,'abc'));
  const state=prepare(docs,reviews,ids);
  const old=A.solve(state);assert.deepEqual(old.map(t=>t.index),[0,1,2]);
  const now=A.solve(state,new Map([[1,2]]));
  assert(now[0].direct&&now[1].pinned&&!now[2].forced);
  assert(![0,2].includes(now[2].index));assert(![0,2].includes(now[2].lexical));
  assert.deepEqual(A.solve(state),old);
  for(const pins of [[[0,1]],[[1,0]],[[1,1],[2,1]],[[0,null]],[[2,9]],[[9,null]]])
    assert.throws(()=>A.solve(state,new Map(pins)));
  const dropped=A.solve(state,new Map([[2,null]]));
  assert.equal(dropped[2].index,null);assert.equal(dropped[2].unlinked,true);assert.equal(dropped[1].index,1);
  assert.throws(()=>A.solve(prepare(docs,queries(docs),[],'complete'),new Map([[2,null]])));
  const one=A.align(docs,[reviews[1]],ids,model,'partial')[0];
  assert.equal(one.index,1);assert.equal(one.forced,false);
  const unresolved=[{claim:'A',reason:'伴随算子'},{claim:'A',reason:'谱半径'}];
  assert.throws(()=>prepare(docs,unresolved,ids),/多条意见引用/);
  assert.throws(()=>prepare(docs,queries([...docs,'额外'])),/意见比原句多/);
  assert.throws(()=>prepare(docs,queries(['相同','相同'])),/重复/);
  assert.throws(()=>prepare(docs,[{reason:'引用',claim:'Z'}],ids),/编号没有/);
  assert.throws(()=>prepare(docs,[],ids));
});
test('independent lookup keeps repeated references, multiple selections and manual blanks local to each review',()=>{
  const docs=['有界算子','矩阵特征值'],ids=['a','b'];
  const reviews=[{claim:'a',reason:'无限'},{claim:'a',reason:'有限'},
    {reason:'有界算子'},{reason:'有界算子'},{reason:'苹果天空'},{reason:'矩阵特征值'}];
  const state=prepare(docs,reviews,ids,'independent');
  const before=A.solve(state);
  assert.deepEqual(before.map(r=>r.index),[0,0,0,0,null,1]);
  assert.equal(A.flags(before[4]).issue,'weak_overlap');
  assert.equal(A.flags(before[4]).different,false);
  assert.equal(A.flags(before[2]).issue,null);
  const fixed=A.solve(state,new Map([[2,1],[3,1],[4,1],[5,null]]));
  assert.deepEqual(fixed.map(r=>r.index),[0,0,1,1,1,null]);
  assert.deepEqual(A.solve(state),before);
  assert.throws(()=>A.solve(state,new Map([[0,1]])));
});
test('the app and website transfer only the three reviewed text fields including exact math symbols',()=>{
  const round={mode:'team',id:'PRIVATE',problem:'PRIVATE',tokens:51,roles:{attempt:'PRIVATE'},
    draft:{argument:original.argument,dependency:'PRIVATE',route:'PRIVATE'},
    audit:{finding:original.finding,check:original.check,next_step:'PRIVATE'},model:'PRIVATE',parent:'PRIVATE'};
  const data=T.excerpt(round);assert.equal(JSON.stringify(data).includes('PRIVATE'),false);
  assert.deepEqual(data,original);assert.deepEqual(T.excerpt({...data,secret:1}),original);
  const {statements,reviews}=T.unpack(data);
  assert.equal(statements.length,9);assert.equal(reviews.length,6);
  assert.equal(statements.join(''),original.argument);
  const found=A.align(statements,reviews,[],model,'independent');
  assert.equal(found[0].index,3);assert.equal(found[3].index,3);assert.equal(found[3].runnerUp,4);
  assert.equal(found[3].direct,false);assert.equal(reviews[3].label,'核查过程 2');
  assert.deepEqual(T.split('引理 2.1 的常数为 3.14。“好！”\n再看。'),['引理 2.1 的常数为 3.14。','“好！”','再看。']);
  for(const input of [null,[],{}, {...data,mode:'other'},{...data,schema:'different'},{...data,argument:4},
    {...data,check:' '},{...data,argument:'一条而已'},{...data,finding:'原文。'.repeat(70)},
    {...data,check:'x'.repeat(4001)}, {...data,argument:'\x00a。b。'}])assert.throws(()=>T.unpack(input));
});
test('real quick and team archives pass through the same app adapter with no stored IDs or truth labels',()=>{
  const stored=require('../evals/paired/responses.json');
  let parsed=0;
  for(const row of stored){
    const packet=T.excerpt(row);
    assert.deepEqual(Object.keys(packet),['schema','mode','argument','finding','check']);
    assert.equal(packet.mode,row.mode);
    const {statements,reviews}=T.unpack(packet);
    const result=A.align(statements,reviews,[],model,'independent');
    assert.equal(result.length,reviews.length);
    for(const [i,t] of result.entries()){
      const single=R.rank(reviews[i].reason,statements,model);
      assert.equal(t.index,single.signal?single.items[0].index:null);
      assert.equal(t.direct,false);
    }
    parsed++;
  }
  assert.equal(parsed,48);
});
test('subset predictions never read hidden labels, and the candidate pool stays complete',()=>{
  for(const ex of require('../evals/triage/samples.json').rounds){
    for(const k of [1,6,11,12]){
      const input=queries(ex.reviews.slice(0,k));
      const found=A.align(ex.statements,input,[],model,'partial');
      const plain=A.align(ex.statements,input,[],model,'independent');
      const mat=input.map(q=>R.features(q.reason,ex.statements));
      const opt=A.maximizePartial(mat.map(r=>r.map(t=>R.score(t.x,model))));
      const expected=opt.assignment.map((j,i)=>mat[i][j].index);
      assert.deepEqual(found.map(t=>t.index),expected);
      for(const [i,t]of plain.entries())if(t.index!==null)assert.equal(t.index,found[i].independent);
      assert.equal(new Set(found.map(r=>r.index)).size,k);
    }
  }
});
test('saved choices reload with only explicit state, malformed or contradictory pin files fail validation',()=>{
 const p={schema:'mathpath-review-progress-1',rowBase:1,statements:['线性算子','正则值','紧集'],
  reviews:[{claim:'x',reason:'线性'},{claim:'',reason:'紧集'}],mode:'partial',ids:['x','y','z'],
  pins:[{review:2,statement:2}]};
 assert.deepEqual(A.progress({...p,unusedMetadata:'PRIVATE',targets:[1,3]}),p);
 const saved=A.progress(p),state=prepare(saved.statements,saved.reviews,saved.ids,saved.mode);
 const found=A.solve(state,new Map(saved.pins.map(t=>[t.review-1,t.statement-1])));
 assert.ok(found[0].direct&&found[1].pinned&&found[1].index===1);
 for(const patch of [{rowBase:0},{schema:'mathpath-alignment-1'},{schema:null},{statements:['甲\n乙','丙','丁']},
   {mode:'complete'},{mode:'bad'},{ids:['x','x','z']},{pins:[{review:1,statement:2}]},
   {pins:[{review:2,statement:1}]},{pins:[{review:2,statement:2},{review:2,statement:3}]},
   {pins:[{review:2,statement:'2'}]},{pins:[{review:2,statement:4}]},{pins:[{review:0,statement:1}]}])
   assert.throws(()=>A.progress({...p,...patch}));
 const blank=A.progress({...p,pins:[{review:2,statement:null}]});
 assert.equal(blank.pins[0].statement,null);
 const shared=A.progress({...p,mode:'independent',pins:[{review:2,statement:1}]});
 assert.equal(shared.pins[0].statement,1);
});
