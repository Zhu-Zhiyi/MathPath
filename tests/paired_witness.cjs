'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const W=require('../static/witness_check.js'),rules=require('../evals/paired/rules.json');
test('independent enumeration of all six orbit counts with clockwise gaps',()=>{
  for(const {n,blue,classes} of rules){
    const groups=new Set(),eligible=[];
    for(let i=1;i<n;i++)if(blue.includes(i)||blue.includes(n-i))eligible.push(i);
    for(const a of eligible)for(const b of eligible)if(b>a)for(const c of eligible)if(c>b)
      for(const d of eligible)if(d>c){
        const answer=W.check(n,blue,[0,a,b,c,d]);
        if(!answer.valid)continue;
        const reflected=[0,a,b,c,d].map(x=>(n+5-x)%n);
        assert.equal(W.check(n,blue,reflected).signature,answer.signature);
        groups.add(answer.signature);
      }
    assert.equal(groups.size,classes);
  }
});
test('reject outside, repeated and non-integer points even when all distances are allowed',()=>{
  const blue=[1,2,3,4,5];
  const nums=[[0,1,2,3,3],[0,1,2,3,11],[0,1,2,3,4.1],[-1,3,4,5,6],[1,2,3,4],[0,1,3,7,true]];
  for(const values of nums)assert(!W.check(11,blue,values).valid);
  assert(W.check(11,blue,[0,1,2,3,4]).valid);
  assert(!W.check(11,[1],[0,1,2,3,4]).valid);
  for(const t of ['没有标签','候选=[','候选=[[],[],[]]','候选=结论'])assert.equal(W.read(t),null);
  assert.deepEqual(W.read(' 候选＝ [[0,2,3,4,5]]。解释'),[[0,2,3,4,5]]);
});
test('same class is counted once even if two requests find mirrored or shifted sets',()=>{
  const found=W.verify({n:11,blue:[1,2,3,4,5],quick1:'候选=[[0,1,2,3,4]]',
    quick2:'候选=[[1,0,10,9,8]]',team:'候选=[[0,1,3,4,5],[8,9,0,10,1]]'});
  assert.equal(found.pooled,1);assert.equal(found.team.count,2);
});
test('each archived final list agrees with the Python coordinate-based scorer',()=>{
  const raw=require('../evals/paired/witnesses.json');
  const totals=require('../evals/paired/construction-results.json');
  for(const g of rules){
    const r={...g};
    for(const name of ['quick1','quick2','team'])r[name]=raw.find(t=>t.id===g.key+'-'+name).audit.finding;
    const got=W.verify(r),row=totals.trials.find(t=>t.key===g.key);
    assert.equal(got.pooled,row.pooled);
    const sig=name=>new Set(got[name].groups.filter(g=>g.valid).map(g=>g.signature));
    const first=sig('quick1'),second=sig('quick2');
    const allQuick=new Set([...first,...second]);
    assert.equal(allQuick.size,row.uncappedPool);
    assert.equal([...first].filter(k=>second.has(k)).length,row.quickRepeatOverlap);
    const signatures=new Set([...allQuick,...sig('team')]);
    const canonical=new Set(totals.rows.filter(x=>x.case===g.key).flatMap(x=>
      x.final.groups.filter(v=>v.valid).map(v=>v.orbit.join(','))));
    assert.equal(signatures.size,canonical.size);
    for(const name of ['quick1','quick2','team']){
      assert.equal(got[name].count,row[name]);
      const py=totals.rows.find(t=>t.id===g.key+'-'+name).final;
      assert.equal(got[name].readable,py.validFormat);
      assert.deepEqual(got[name].groups.map(t=>t.valid),py.groups.map(t=>t.valid));
    }
  }
});
