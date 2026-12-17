'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../static/claim_ranker.js'),C=require('../static/cyclic_check.js');
require('../static/claim_model.js');
const m=globalThis.MathPathClaimModel;
const {maskIDs}=require('../evals/claim_ranking/prepare.cjs');
const {ranking}=require('../evals/claim_ranking/evaluate.cjs');
test('all distance colourings on 43 points have a monochromatic five-set',()=>{
  assert.deepEqual(C.checkFamily(),{vertices:43,groups:111930,rules:2097152,avoiding:0,example:null});
  for(const n of [0,4,6,42,45,7.1])assert.throws(()=>C.checkFamily(n));
});
test('family check agrees with direct enumeration when solutions exist',()=>{
  for(const n of [5,7,9,11,13]){
    const valid=[];
    for(let mask=0;mask<1<<(n>>1);mask++){
      let ok=true;
      for(let i=0;i<n-4;i++)for(let j=i+1;j<n-3;j++)for(let k=j+1;k<n-2;k++)
        for(let l=k+1;l<n-1;l++)for(let m=l+1;m<n;m++){
          const group=[i,j,k,l,m],colours=new Set();
          for(const a of group)for(const b of group)if(a<b)colours.add(mask>>(Math.min(b-a,n-b+a)-1)&1);
          if(colours.size===1)ok=false;
        }
      if(ok)valid.push(mask);
    }
    const r=C.checkFamily(n);
    assert(valid.length>0);assert.equal(r.avoiding,valid.length);
    assert(valid.includes(r.example.reduce((a,d)=>a|(1<<(d-1)),0)));
  }
});
const sentences=['两点的圆周距离决定红蓝颜色。','这个候选不存在全红的五点组。',
  '这个候选存在全蓝的五点组。','这里仅考察循环染色。'];
test('offline model shape and nonzero gap threshold',()=>{
  assert.equal(m.weights.length,R.names.length);assert(m.margin>0);assert(m.weights.every(Number.isFinite));
});
test('changing colour changes retrieval, also after permuting or reversing candidates',()=>{
  for(const docs of [sentences,[...sentences].reverse(),[...sentences.slice(2),...sentences.slice(0,2)]]){
    for(const colour of ['红','蓝']){
      const r=R.rank('请核查全'+colour+'的五点组。',docs,m);
      assert(docs[r.items[0].index].includes('全'+colour));assert(r.highlight);
    }
  }
});
test('queries with no signal, blank strings and ties never get an automatic top choice',()=>{
  assert(!R.rank('苹果起飞',sentences,m).signal);
  assert(!R.rank('',sentences,m).highlight);
  assert(!R.rank('推导结论',['推导结论','推导结论'],m).highlight);
  assert(!R.rank('x',['x'],m).highlight);
});
test('NFKC normalizes fullwidth digits and Latin text',()=>{
  assert.equal(R.tidy('Ａ　１２'),'a 12');
  assert(R.rank('第４３个点',['第43个点','第12个点'],m).items[0].index===0);
});
test('features and top result are identical in the web and evaluation implementations',()=>{
  const q='这个候选只有全蓝的五点组。';
  const data=R.features(q,sentences);
  const y=data.findIndex(a=>a.index===2);
  const r=R.rank(q,sentences,m), offline=ranking({xs:data.map(t=>t.x),y},m);
  assert.equal(offline.rank,r.items.findIndex(a=>a.index===2)+1);
  assert.equal(offline.highlight,r.highlight);assert.equal(offline.margin,r.gap);
});
test('strip standalone record identifiers, including metacharacters',()=>{
  const clean=maskIDs(['a.3','ring-proof','a']);
  assert.equal(clean('A.3 与 ring-proof 给出 a。'),'与 给出 a。');
  assert.equal(clean('a33'),'a33');
});
test('raw counts and exact witnesses for the two presets and their complements',()=>{
  for(const [s,n] of [[C.original,1161],[C.alternative,43]]){
    const a=C.count(s);
    assert.deepEqual([a.n,a.red,a.blue],[962598,0,n]);
    assert.equal(C.edges(a.blueWitness).length,10);
    assert(C.edges(a.blueWitness).every(e=>!s.includes(e.distance)));
    const inverse=Array.from({length:21},(_,i)=>i+1).filter(x=>!s.includes(x)), b=C.count(inverse);
    assert.deepEqual([b.n,b.red,b.blue],[962598,n,0]);assert.deepEqual(a.blueWitness,b.redWitness);
  }
});
test('all-blue and all-red extremes and another independently counted case',()=>{
  assert.equal(C.count([]).blue,962598);assert.equal(C.count(Array.from({length:21},(_,i)=>i+1)).red,962598);
  const comp=C.count([1,3,4,9,10,15,16,17,18,20,21]);
  assert.deepEqual([comp.red,comp.blue],[430,688]);assert.equal(C.distance(0,42),1);
});
test('extract a single five-point witness and independently verify both recorded proposals',()=>{
  for(const fifth of [16,21]){
    const group=C.extractGroup('取 V=\\{0,3,8,13,'+fifth+'\\}，检查十条边。');
    assert.deepEqual(group,[0,3,8,13,fifth]);
    assert.equal(C.verify(group,C.original).blue,10);
  }
  assert.deepEqual(C.extractGroup('检查（０，３，８，１３，１６）。'),[0,3,8,13,16]);
  assert.equal(C.verify([0,3,8,13,14],C.original).mono,false);
  for(const text of ['[1,2,3,4,4]','{0,3,8,13,43}','{0,3,8,13,16,21}','0,3,8,13,21','{1,2,3,4,5} {5,6,7,8,9}'])
    assert.equal(C.extractGroup(text),null);
});
test('distance parser handles Chinese punctuation, invalid ranges, duplicates, decimals and empty sets',()=>{
  assert.deepEqual(C.parse('２，1、３  12'),[1,2,3,12]);assert.deepEqual(C.parse(''),[]);
  for(const bad of ['0','22','-3','1.5','1,a','1,,3','5,5'])assert.throws(()=>C.parse(bad));
});
test('standalone copy matches the research application and contains no remote runtime dependency',()=>{
  const a=fs.readFileSync(path.join(__dirname,'../static/review.html'),'utf8');
  assert.equal(a,fs.readFileSync(path.join(__dirname,'../docs/index.html'),'utf8'));
  assert(!/<script[^>]+src=|<link[^>]+href=|fetch\s*\(/i.test(a));assert(a.includes("connect-src 'none'"));
});
