'use strict';
const assert=require('node:assert/strict');
const R=require('../../static/claim_ranker.js');
const A=require('../../static/claim_alignment.js');
const {fit,decode}=require('../claim_ranking/evaluate.cjs');
require('../../static/claim_model.js');
const model=globalThis.MathPathClaimModel;
const methods=['tfidf','bm25','reduced','full'];
const mapMethods=f=>Object.fromEntries(methods.map(k=>[k,f(k)]));
const count=(xs,f)=>xs.filter(f).length, sum=xs=>xs.reduce((a,b)=>a+b,0);
const rnd=x=>Number(x.toFixed(8));
const fraction=(a,b)=>b?rnd(a/b):null;
const mean=xs=>fraction(sum(xs),xs.length);
const group=(xs,key)=>{const m=new Map(); for(const x of xs){
  const id=key(x);if(!m.has(id))m.set(id,[]);m.get(id).push(x);
}return [...m.values()]};
function training(){
  const train=decode(require('../claim_ranking/features.json'),'train').flat();
  const reduced=fit(train,true);
  assert.deepEqual(fit(train).weights,model.weights);
  assert.deepEqual(reduced.weights.slice(7,10),[0,0,0]);
  return {train:train.length,full:model.weights,reduced:reduced.weights};
}
// Keep P(1), J₂(1), tuples, ordinary mathematical numbers and totals like 前四步.
// This pattern is for this corpus, not a parser for arbitrary mathematical input.
function strip(text){
  return text.replace(/(?<![A-Za-z₀-₉])第?[（(]\s*[1-5]\s*[)）]步?|第[1-5一二三四五]步/gu,' ')
    .replace(/首错\s*=\s*[0-5]/gu,'首错').replace(/^[1-9]\.(?![0-9])/u,'').trim();
}
function rows(statements,reviews,weights){
  const reduced={weights:weights.reduced};
  return reviews.map(reason=>R.features(reason,statements).map(({index,x})=>({
    index,tfidf:x[1],bm25:x[3],reduced:R.score(x,reduced),full:R.score(x,model)
  })));
}
function ranked(row,method){return row.slice().sort((a,b)=>b[method]-a[method]).map(t=>t.index)}
function live(s,q,mode){return A.align(s,q.map(reason=>({reason})),[],model,mode)}
// Difference A minus B on the same items. Resample whole source units and keep
// their original item counts. The empirical 2.5% and 97.5% bounds use 0-based
// positions 125 and 4874 after sorting. Reuse the same draws for each contrast.
function contrast(clusters,a,b){
  let plus=0,minus=0,seed=617013;
  const delta=clusters.map(cluster=>[cluster.length,sum(cluster.map(item=>{
    const d=Number(a(item))-Number(b(item));plus+=+(d>0);minus+=+(d<0);return d;
  }))]);
  const samples=[];
  for(let k=0;k<5000;k++){
    let n=0,d=0;
    for(let j=0;j<delta.length;j++){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const [size,diff]=delta[Math.floor(seed*delta.length/4294967296)];
      n+=size;d+=diff;
    }
    samples.push(d/n);
  }
  samples.sort((a,b)=>a-b);
  return {plus,minus,clusters:delta.length,better:count(delta,t=>t[1]>0),worse:count(delta,t=>t[1]<0),
    change:fraction(plus-minus,sum(delta.map(p=>p[0]))),interval:[rnd(samples[125]),rnd(samples[4874])]};
}
function retrieval(records,weights,mask){
  return records.map(r=>{
    const s=mask?r.statements.map(strip):r.statements, q=mask?r.reviews.map(strip):r.reviews;
    const ui=live(s,q,'independent'),candidates=rows(s,q,weights);
    const predictions=candidates.map((row,i)=>{
      const rank=mapMethods(k=>ranked(row,k).map(j=>j+1));
      const pair=ui[i].index===null?[]:[ui[i].index+1,ui[i].runnerUp+1];
      if(pair.length)assert.deepEqual(pair,rank.full.slice(0,2));
      else assert.equal(ui[i].hasSignal,false);
      return {...rank,ui:pair};
    });
    return {key:r.key,predictions};
  });
}
function retrievalReport(records,runs){
  const flat=runs.flatMap(({key,predictions},i)=>{
    const r=records[i];assert.equal(r.key,key);
    return predictions.map((p,j)=>({key,mode:r.mode,targets:r.a.links[j],p,
      part:j<r.boundary?'finding':'check',n:r.statements.length}));
  });
  const local=flat.filter(x=>Array.isArray(x.targets));
  const groups=group(local,x=>x.key),topics=group(local,x=>x.key.slice(0,2));
  assert.equal(groups.length,48);assert.equal(topics.length,12);
  const hit=(x,k,n=1)=>x.p[k].slice(0,n).some(j=>x.targets.includes(j));
  const multi=local.filter(x=>x.targets.length>1),single=local.filter(x=>x.targets.length===1);
  const two=multi.filter(x=>x.targets.length===2), shared=[];
  for(const g of groups){
    const byID=group(g.filter(t=>t.targets.length===1),t=>t.targets[0]);
    const repeat=byID.filter(xs=>xs.length>1);
    if(repeat.length)shared.push({key:g[0].key,soleTargets:repeat.map(xs=>[xs[0].targets[0],xs.length])});
  }
  const special=Object.fromEntries(['H','G','N'].map(tag=>{
    const a=flat.filter(t=>t.targets===tag);
    return [tag,{count:a.length,suggested:count(a,t=>t.p.ui.length)}];
  }));
  function metrics(k){
    const top=xs=>count(xs,t=>hit(t,k)),top2=xs=>count(xs,t=>hit(t,k,2));
    const all2=xs=>count(xs,t=>t.targets.every(j=>t.p[k].slice(0,2).includes(j)));
    const cell=xs=>[xs.length,top(xs),top2(xs)];
    return {first:top(local),second:top2(local),
      mrr:mean(local.map(t=>1/(1+t.p[k].findIndex(j=>t.targets.includes(j))))),
      macro1:mean(groups.map(g=>top(g)/g.length)),macro2:mean(groups.map(g=>top2(g)/g.length)),
      single:cell(single),multi:cell(multi),all2:all2(multi),bothOfTwo:all2(two),
      byMode:{quick:cell(local.filter(t=>t.mode==='quick')),team:cell(local.filter(t=>t.mode==='team'))},
      finding:cell(local.filter(t=>t.part==='finding')),check:cell(local.filter(t=>t.part==='check'))};
  }
  const compare=(a,b,n)=>contrast(topics,t=>hit(t,a,n),t=>hit(t,b,n));
  return {queries:flat.length,local:local.length,special,single:single.length,multi:multi.length,
    two:two.length,shared,uniform:mean(local.map(t=>t.targets.length/t.n)),
    methods:mapMethods(metrics),displayed:{first:count(local,t=>hit(t,'ui')),second:count(local,t=>hit(t,'ui',2)),
      suppressed:count(local,t=>!t.p.ui.length)},
    fullMinusTF:compare('full','tfidf',1),fullMinusTF2:compare('full','tfidf',2),
    fullMinusReduced:compare('full','reduced',1),fullMinusBM:compare('full','bm25',1)};
}
module.exports={A,training,rows,ranked,live,strip,methods,mapMethods,count,sum,rnd,fraction,mean,group,contrast,retrieval,retrievalReport};
