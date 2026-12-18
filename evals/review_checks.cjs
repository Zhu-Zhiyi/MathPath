'use strict';
// Post hoc checks on the already frozen model. No training or calls to a provider.
// Run from the project root with node evals/review_checks.cjs.
const assert = require('node:assert/strict');
const ranker = require('../static/claim_ranker.js');
const graph = require('../static/cyclic_check.js');
const {decode,ranking} = require('./claim_ranking/evaluate.cjs');
const corpus = require('./claim_ranking/features.json');
const saved = require('./claim_ranking/results.json');
require('../static/claim_model.js');
const model = globalThis.MathPathClaimModel;
assert.equal(model.name, saved.selected);
assert.deepEqual(corpus.names, ranker.names);

function audit(split) {
  const rows=decode(corpus,split).flat().map(r=>ranking(r,model));
  const result=Object.fromEntries([true,false].map(flag=>{
    const group=rows.filter(r=>r.highlight===flag);
    const top1=group.filter(r=>r.rank===1).length;
    const second=group.filter(r=>r.rank===2).length;
    return [flag?'highlight':'compare',{count:group.length,top1,second,below2:group.length-top1-second}];
  }));
  const {highlight:h,compare:c}=result, totals=saved[split][model.name];
  assert.equal(h.count+c.count,totals.count);
  assert.equal(h.count,totals.highlighted);
  assert.equal(h.top1,totals.highlightHits);
  assert.equal(h.top1+c.top1,totals.hits);
  assert.equal(h.top1+h.second+c.top1+c.second,totals.top2);
  return result;
}

// This is one controlled example with one changed vertex, not a language benchmark.
const statements=['两点的圆周距离决定了这条边的颜色。','这个候选中不存在全红的五点组。',
  '这个候选中存在全蓝的五点组。','考察循环染色，无法排除其他类型的染色。'];
function trial(last) {
  const query='请核对 {0,3,8,13,'+last+'} 是不是全蓝的五点组。';
  const found=ranker.rank(query,statements,model);
  const group=graph.extractGroup(query);
  assert.deepEqual(group,[0,3,8,13,last]);
  const check=graph.verify(group,graph.original);
  const pair=check.pairs.filter(e=>e.red);
  assert.ok(found.highlight);
  assert.equal(found.items[0].index,2);
  assert.equal(check.red+check.blue,10);
  assert.deepEqual(pair,last===16?[]:[{a:3,b:18,distance:15,red:true}]);
  return {last,first:'C',red:check.red,blue:check.blue};
}

// Replace each of the five points with each unused vertex. Calculate colours
// independently by taking both directed differences modulo 43.
function perturb() {
  const start=[0,3,8,13,16];
  const seen=new Set(), histogram=Array(11).fill(0);
  const red=new Set([1,2,4,6,7,9,11,12,14,15,19,20]);
  const check=xs=>{
    const key=xs.slice().sort((a,b)=>a-b).join(',');
    assert(!seen.has(key));seen.add(key);
    const read=graph.extractGroup('请核对 {'+xs.join(',')+'} 是不是全蓝的五点组。');
    assert.deepEqual(read,xs);
    let n=0;
    for(let i=0;i<5;i++)for(let j=0;j<i;j++){
      const d=(xs[i]-xs[j]+43)%43;
      if(red.has(d)||red.has(43-d))++n;
    }
    const got=graph.verify(read,graph.original);
    assert.equal(got.red,n);assert.equal(got.blue,10-n);
    assert.equal(got.mono,n===0||n===10);
    histogram[n]++;
  };
  check(start);
  for(let i=0;i<start.length;i++) for(let x=0;x<43;x++){
    if(!start.includes(x)) check(start.map((v,j)=>i===j?x:v));
  }
  assert.equal(seen.size,191);
  return {uniqueGroups:seen.size,redEdgeHistogram:histogram};
}
console.log(JSON.stringify({transfer:audit('transfer'),teaching:audit('teaching'),
  example:[trial(16),trial(18)],numericCheck:perturb()},null,2));
