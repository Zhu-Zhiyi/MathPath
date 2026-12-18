'use strict';
// Offline replication. All inputs are the existing anonymous feature groups.
// The reverse fit only lives in memory. Neither the saved weights nor the app are changed.
const assert = require('node:assert/strict');
const corpus = require('./claim_ranking/features.json');
const published = require('./claim_ranking/results.json');
const {run,fit,decode,ranking,metrics} = require('./claim_ranking/evaluate.cjs');
const {names,hasSignal} = require('../static/claim_ranker.js');
require('../static/claim_model.js');
const fixed = globalThis.MathPathClaimModel;

const count = (xs, fn) => xs.filter(fn).length;
const sum = xs => xs.reduce((a,b)=>a+b, 0);
const rate = (n,d) => d === 0 ? null : +(n/d).toFixed(8);
function budget(groups,model) {
  // No overlap means the UI keeps document order. Never count such a row
  // as a successful recommendation just because internal scores happen to tie.
  const rows = groups.map(g=>g.filter(r=>r.xs.some(hasSignal)).map(r=>ranking(r,model)));
  const all = rows.flat();
  const triggered = rows => count(rows,r=>!r.highlight);
  const second = rows => count(rows,r=>r.rank===2);
  const n = all.length, k = triggered(all), m = second(all);
  const top = count(all,r=>r.rank===1), extra = count(all,r=>!r.highlight && r.rank===2);
  const recordExpected = sum(rows.map(g=>g.length ? triggered(g)*second(g)/g.length : 0));
  const window = (candidates,hits)=>({candidates,hits,coverage:rate(hits,n)});
  return {
    eligible:n, noSignal:groups.flat().length-n, prompts:k, rankTwo:m,
    onlyFirst:window(n,top), suggested:window(n+k,top+extra), alwaysTwo:window(2*n,top+m),
    extraRecovered:extra, extraExpected:rate(k*m,n),
    extraExpectedWithinRecords:+recordExpected.toFixed(8)
  };
}
function recordComparison(groups,model,baseline) {
  const hits = (g,m) => count(g,r=>ranking(r,m).rank===1);
  const delta = groups.map(g=>hits(g,model)-hits(g,baseline));
  return {improved:count(delta,d=>d>0), tied:count(delta,d=>d===0),
    declined:count(delta,d=>d<0),netHits:sum(delta)};
}
function study(groups,model,ablation) {
  const baseline=j=>({weights:names.map((_,k)=>Number(k===j))});
  const tfidf=baseline(1), bm25=baseline(3);
  const summarize = m=>{
    const {hits,count,top1,mrr,byRecord}=metrics(groups,m);
    return {hits,count,top1,mrr,byRecord};
  };
  return {records:groups.length,tfidf:summarize(tfidf),bm25:summarize(bm25),
    ablation:summarize(ablation),pairwise:summarize(model),
    vsTfidf:recordComparison(groups,model,tfidf)};
}
function check() {
  assert.deepEqual(corpus.names,names);
  const {report,selected}=run(corpus);
  assert.deepEqual(report,published,'Recomputed metrics differ from the saved results.');
  assert.deepEqual(selected,fixed,'Recomputed scorer differs from the web model.');
  const train=decode(corpus,'train'), transfer=decode(corpus,'transfer'), teaching=decode(corpus,'teaching');
  const forwardAblation=fit(train.flat(),true);
  const forward=study(transfer,selected,forwardAblation);
  const teachingCheck=study(teaching,selected,forwardAblation);
  const reverse=study(train,fit(transfer.flat()),fit(transfer.flat(),true));
  const forwardBudget=budget(transfer,selected), teachingBudget=budget(teaching,selected);
  for(const [key,evalSet,b] of [['transfer',forward,forwardBudget],['teaching',teachingCheck,teachingBudget]]) {
    for(const alg of ['tfidf','bm25','ablation','pairwise']){
      for(const m of ['hits','count','top1','mrr','byRecord'])
        assert.equal(evalSet[alg][m],report[key][alg][m]);
    }
    assert.equal(b.eligible+b.noSignal,report[key].queries);
    assert.equal(b.suggested.hits-b.onlyFirst.hits,b.extraRecovered);
    assert.ok(b.extraRecovered<=b.prompts && b.extraRecovered<=b.rankTwo);
    assert.equal(b.suggested.candidates,b.eligible+b.prompts);
    if(!b.noSignal) {
      assert.equal(b.onlyFirst.hits,report[key].pairwise.hits);
      assert.equal(b.alwaysTwo.hits,report[key].pairwise.top2);
    }
  }
  for(const {vsTfidf:v,pairwise,tfidf,records} of [forward,teachingCheck,reverse]){
    assert.equal(v.improved+v.tied+v.declined,records);
    assert.equal(v.netHits,pairwise.hits-tfidf.hits);
  }
  return {forward,reverse,teaching:teachingCheck,forwardBudget,teachingBudget};
}
if(require.main===module){
  const result=check();
  if(process.argv.includes('--json')) {
    console.log(JSON.stringify(result,null,2));
  } else {
    for(const [title,section] of [
        ['布尔动力系统 → 比较概率','forward'],['比较概率 → 布尔动力系统（补充分析）','reverse'],
        ['布尔动力系统 → 教学题','teaching']]) {
      const row=result[section];
      console.log(title,'·',row.records,'份记录');
      console.table(Object.fromEntries(['tfidf','bm25','ablation','pairwise'].map(k=>[k,row[k]])));
      console.log('较 TF-IDF 有改善、持平和下降的记录数及净增意见数',row.vsTfidf);
    }
    for(const [title,b] of [['比较概率',result.forwardBudget],['教学题',result.teachingBudget]]) {
      console.log(title,'· 有线索',b.eligible,'· 无线索',b.noSignal);
      console.table({onlyFirst:b.onlyFirst,suggested:b.suggested,alwaysTwo:b.alwaysTwo});
      console.log('多核对',b.prompts,'句，额外覆盖',b.extraRecovered,
        '条。相同数量下均匀选择的期望',b.extraExpected,'，记录内均匀选择的期望',b.extraExpectedWithinRecords);
    }
    console.log('已核对原始指标和网页权重。覆盖率只衡量原关联句是否入选。');
  }
}
module.exports={budget,recordComparison,study,check};
