'use strict';
// Supplementary matched-display comparison. No parameter fitting or API calls.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {annotated}=require('./packets.cjs');
const {pair}=require('./evaluate.cjs');
const L=require('../../static/round_locator.js');
const main=require('./results.json');
const model=globalThis.MathPathClaimModel,weights=globalThis.MathPathRoundWeights;
const names=['base','bm25','trained','deployed'];
const all=[];
const published=new Map(main.predictions.map(e=>[e.id,e.selective]));
const choose=(d,w)=>L.choose(d,w).order.slice(0,2).map(r=>r.index+1);
for(const g of annotated())for(const arm of ['old','trace']){
  const b=g.parts[arm+'-merge'];
  for(const [i,q] of b.reviews.entries()){
    const id=b.key+'-'+(i+1);
    const d=L.describe(q,b.statements,model);
    const show=b.statements.length>=2&&!L.choose(d,weights).reason;
    const target=b.a.links[i];
    const select=score=>d.rows.slice().sort((a,b)=>score(b)-score(a)).slice(0,2).map(r=>r.index+1);
    const rankings=show?{
      base:select(r=>r.base),bm25:select(r=>r.x[3]),
      trained:choose(d,{...weights,stepBonus:0}),deployed:choose(d,weights)
    }:Object.fromEntries(names.map(k=>[k,[]]));
    assert.deepEqual(rankings.deployed,published.get(id),id);
    if(!Array.isArray(target))continue;
    assert(names.every(k=>!!rankings[k].length===show));
    all.push({topic:g.case.key,id,arm,target,show,...rankings});
  }
}
const good=(row,name)=>row.target.includes(row[name][0]);
function summary(subset){
  const n=subset.length,offered=subset.filter(t=>t.show).length;
  const methods=Object.fromEntries(names.map(k=>[k,{
    first:subset.filter(t=>good(t,k)).length,
    top2:subset.filter(t=>t[k].some(j=>t.target.includes(j))).length
  }]));
  return {n,offered,methods};
}
const paired=before=>pair(all,r=>good(r,before),r=>good(r,'deployed'));
const outcome={
  overall:summary(all),one:summary(all.filter(t=>t.target.length===1)),
  many:summary(all.filter(t=>t.target.length>1)),relativeBM25:paired('bm25'),
  relativeTrained:paired('trained'),relativeBase:paired('base'),rows:all
};
const z=main.report.localization.methods.selective;
assert.equal(z.local,outcome.overall.n);
assert.equal(z.local-z.missed,outcome.overall.offered);
assert.equal(z.first,outcome.overall.methods.deployed.first);
assert.equal(z.top2,outcome.overall.methods.deployed.top2);
const file=path.resolve(__dirname,'policy.json');
if(process.argv.includes('--write'))fs.writeFileSync(file,JSON.stringify(outcome,null,2)+'\n');
assert.deepEqual(outcome,JSON.parse(fs.readFileSync(file,'utf8')));
console.log('Identical abstentions and candidate sets:',outcome.overall);
console.log('Paired difference vs BM25',outcome.relativeBM25.net,outcome.relativeBM25.interval);
