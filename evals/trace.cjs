'use strict';
// Explain a change of rank using anonymous, already published feature vectors.
const assert = require('node:assert/strict');
const {names,score}=require('../static/claim_ranker.js');
const {decode}=require('./claim_ranking/evaluate.cjs');
const data=require('./claim_ranking/features.json');
require('../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const splits=new Map(['transfer','teaching'].map(k=>[k,decode(data,k)]));
const round = n=>+n.toFixed(8);

function trace(split,record,query){
  const rows=splits.get(split);
  if(!rows)throw new RangeError('数据集应为 transfer 或 teaching。');
  if(!Number.isSafeInteger(record)||record<1||record>rows.length)
    throw new RangeError('记录序号范围为 1 至 '+rows.length+'。');
  const group=rows[record-1];
  if(!Number.isSafeInteger(query)||query<1||query>group.length)
    throw new RangeError('本组意见序号范围为 1 至 '+group.length+'。');
  const {y,xs}=group[query-1];
  const items=xs.map((x,i)=>({i,bigram:x[names.indexOf('bigram')],linear:score(x,model)}));
  const tf=items.slice().sort((a,b)=>b.bigram-a.bigram);
  const learned=items.slice().sort((a,b)=>b.linear-a.linear);
  // Contrast a different sentence in every case, including incorrect new predictions.
  const other=(learned[0].i!==y ? learned[0] : tf[0].i!==y ? tf[0] : learned[1]);
  const target=items[y];
  const terms=names.map((feature,j)=>{
    const a=xs[y][j],b=xs[other.i][j],weight=model.weights[j];
    return {feature,target:a,other:b,weight,contribution:weight*(a-b)};
  });
  const gap=target.linear-other.linear;
  assert.ok(Math.abs(gap-terms.reduce((s,t)=>s+t.contribution,0))<1e-9);
  return {
    split,record,query,count:items.length,target:y+1,other:other.i+1,
    tfidfFirst:tf[0].i+1,pairwiseFirst:learned[0].i+1,
    tfidfRank:tf.indexOf(target)+1,pairwiseRank:learned.indexOf(target)+1,
    gap:round(gap),terms:terms.map(t=>({...t,contribution:round(t.contribution)}))
  };
}
if(require.main===module){
  try{
    const args=process.argv.slice(2);
    const json=args.at(-1)==='--json';
    if(json)args.pop();
    if(args.length!==3 || !args.slice(1).every(s=>/^[1-9][0-9]*$/.test(s)))
      throw new Error('用法示例  node evals/trace.cjs transfer 12 5 [--json]');
    const r=trace(args[0],+args[1],+args[2]);
    if(json)console.log(JSON.stringify(r,null,2));
    else {
      console.log('匿名数据',r.split,'· 记录',r.record,'· 意见',r.query,'· 共',r.count,'句');
      console.log('原关联',r.target,'· TF-IDF 首选',r.tfidfFirst,'· 成对排序首选',r.pairwiseFirst);
      console.log('原关联的名次',r.tfidfRank,'→',r.pairwiseRank);
      console.log('原关联相对候选',r.other,'的线性分差',r.gap);
      console.table(r.terms.slice().sort((a,b)=>b.contribution-a.contribution));
      console.log('每项贡献为权重乘以两句的特征差。所有编号从 1 起，不保留原文顺序。');
    }
  }catch(e){console.error(e.message);process.exitCode=1;}
}
module.exports={trace};
