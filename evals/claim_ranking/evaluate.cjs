'use strict';
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const R = require('../../static/claim_ranker.js');
const N = R.names.length, zeros = () => Array(N).fill(0);
const round = n => Number(n.toFixed(8));
const mean = a => a.reduce((s,x)=>s+x,0)/a.length;
function decode(data, key) {
  const groups=data[key].groups.map(group=>group.map(([y,...candidates])=>{
    assert(Number.isInteger(y) && y>=0 && y<candidates.length && candidates.length>=2);
    const xs=candidates.map(row=>{
      assert.equal(row.length,N);
      return row.map(v=>{assert(Number.isInteger(v)&&v>=0&&v<=data.scale);return v/data.scale;});
    });
    return {y,xs};
  }));
  assert.equal(groups.flat().length,data[key].counts.queries);
  return groups;
}
function fit(rows, ablate=false) {
  const mu=zeros(), sd=zeros(), n=rows.reduce((n,r)=>n+r.xs.length,0);
  for(const {xs} of rows) for(const x of xs) for(let j=0;j<N;j++) mu[j]+=x[j]/n;
  for(const {xs} of rows) for(const x of xs) for(let j=0;j<N;j++) sd[j]+=(x[j]-mu[j])**2/n;
  const scale=sd.map(s=>Math.max(0.08,Math.sqrt(s)));
  const diffs=[], mass=[];
  for(const {xs,y} of rows) xs.forEach((x,i)=>{
    if(i===y)return;
    // The two training means cancel in the difference.
    diffs.push(xs[y].map((g,j)=>ablate && [7,8,9].includes(j) ? 0 : (g-x[j])/scale[j]));
    mass.push(1/(xs.length-1)/rows.length);
  });
  const w=zeros();
  for(let k=0;k<300;k++) {
    const grad=w.map(v=>v*0.01);
    for(let i=0;i<diffs.length;i++){
      const d=diffs[i];
      let z=0;
      for(let j=0;j<N;j++) z+=w[j]*d[j];
      const a=mass[i]/(1+Math.exp(z));
      for(let j=0;j<N;j++) grad[j]-=a*d[j];
    }
    for(let j=0;j<N;j++) w[j]-=0.6*grad[j];
  }
  // A constant offset cancels from order and margin, so export only w / scale.
  return {name:ablate?'ablation':'pairwise',weights:w.map((v,j)=>round(v/scale[j]))};
}
function ranking(row, model) {
  const order=row.xs.map((x,i)=>({s:R.score(x,model),i})).sort((a,b)=>b.s-a.s);
  const margin=order[0].s-order[1].s;
  return {rank:1+order.findIndex(t=>t.i===row.y),margin,
    highlight:R.hasSignal(row.xs[order[0].i])&&margin>model.margin};
}
function metrics(groups, model) {
  const ranks=groups.map(group=>group.map(row=>ranking(row,model)));
  const all=ranks.flat(), high=all.filter(s=>s.highlight);
  const hits=a=>a.filter(s=>s.rank===1).length;
  return {hits:hits(all), count:all.length, top1:round(hits(all)/all.length),
    mrr:round(mean(all.map(t=>1/t.rank))), byRecord:round(mean(ranks.map(a=>hits(a)/a.length))),
    top2:all.filter(t=>t.rank<=2).length, ties:all.filter(t=>t.margin===0).length,
    highlighted:high.length, highlightHits:hits(high),
    precisionWhenHighlighted:high.length?round(hits(high)/high.length):null};
}
function compare(groups,a,b) {
  let wins=0,losses=0;
  const delta=groups.map(g=>[g.length,g.reduce((s,r)=>{
    const change=+(ranking(r,a).rank===1)-+(ranking(r,b).rank===1);
    if(change>0)wins++; if(change<0)losses++;
    return s+change;
  },0)]);
  // Resample whole records, not individual review sentences.
  let seed=20261217;
  function draw(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;}
  const gaps=[];
  for(let i=0;i<5000;i++){
    let n=0,diff=0;
    for(let j=0;j<delta.length;j++){
      const [count,value]=delta[Math.floor(draw()*delta.length)];n+=count;diff+=value;
    }
    gaps.push(diff/n);
  }
  gaps.sort((a,b)=>a-b);
  return {wins,losses,descriptiveRecordBootstrap95:[round(gaps[125]),round(gaps[4874])]};
}
function run(data) {
  assert.deepEqual(data.names,R.names);
  const train=decode(data,'train').flat(), testing=['transfer','teaching'].map(key=>[key,decode(data,key)]);
  const baseline=(name,j)=>({name,weights:zeros().map((_,k)=>+(j===k))});
  const models=[baseline('tfidf',1),baseline('bm25',3),fit(train,true),fit(train)];
  for(const m of models) {
    const gaps=train.map(r=>ranking(r,m).margin).sort((a,b)=>a-b);
    m.margin=round(gaps[Math.floor((gaps.length-1)/4)]);
  }
  const report={train:data.train.counts};
  for(const [key,groups] of testing){
    const sizes=groups.flat().map(r=>r.xs.length);
    const result=report[key]={...data[key].counts, meanCandidates:round(mean(sizes)),
      min:Math.min(...sizes),max:Math.max(...sizes), randomTop1:round(mean(sizes.map(x=>1/x)))};
    for(const m of models)result[m.name]=metrics(groups,m);
    result.vsTfidf=compare(groups,models[3],models[0]);
    result.vsBm25=compare(groups,models[3],models[1]);
  }
  const selected=[models[3],models[0],models[1]].sort((a,b)=>
    report.transfer[b.name].hits-report.transfer[a.name].hits)[0];
  report.selected=selected.name;
  return {report,selected};
}
if(require.main===module){
  const root=__dirname, data=JSON.parse(fs.readFileSync(path.join(root,'features.json'),'utf8'));
  const {report,selected}=run(data);
  const artifacts=[['results.json',JSON.stringify(report,null,2)+'\n'],
    ['../../static/claim_model.js','// Generated by evals/claim_ranking/evaluate.cjs\n'+
      'globalThis.MathPathClaimModel = '+JSON.stringify(selected)+';\n']];
  for(const [file,text] of artifacts){
    const dest=path.join(root,file);
    if(process.argv.includes('--write')) fs.writeFileSync(dest,text);
    else assert.equal(fs.readFileSync(dest,'utf8').replaceAll('\r\n','\n'),text,file+' is out of date');
  }
  for(const key of ['transfer','teaching']){
    const r=report[key];console.log(key,r.queries,'queries. Avg candidates:',r.meanCandidates);
    console.table(['tfidf','bm25','ablation','pairwise'].map(m=>({model:m,hits:r[m].hits,
      top1:r[m].top1,MRR:r[m].mrr,highlight:r[m].highlighted,correct:r[m].highlightHits})));
  }
  console.log('Selected:',report.selected);
}
module.exports={run,fit,decode,ranking,metrics};
