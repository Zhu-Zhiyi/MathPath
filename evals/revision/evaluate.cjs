'use strict';
// Offline paired analysis of the 18-topic follow-up. Run from any directory.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {annotated}=require('./packets.cjs');
const L=require('../../static/round_locator.js');
const A=require('../../static/claim_alignment.js');
const R=require('../../static/claim_ranker.js');
require('../../static/claim_model.js');
require('../../static/round_weights.js');
const model=globalThis.MathPathClaimModel,weights=globalThis.MathPathRoundWeights;
const locate=(q,s,m=model)=>L.locate(q,s,m,weights);
const methods=['legacy','bm25','skip','rerank','selective'];
const sum=xs=>xs.reduce((s,x)=>s+x,0),count=(xs,f)=>xs.filter(f).length;
const rnd=x=>Number(x.toFixed(8));
const median=xs=>{
  if(!xs.length)return null;
  const a=xs.slice().sort((a,b)=>a-b),n=a.length;
  return rnd((a[n>>1]+a[(n-1)>>1])/2);
};
const summary=xs=>({n:xs.length,total:rnd(sum(xs)),median:median(xs),mean:xs.length?rnd(sum(xs)/xs.length):null});
const options=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
const first=s=>{const m=s.match(/^\s*首错\s*[=＝]\s*([0-5])(?!\d)/u);return m?Number(m[1]):null;};
const topics=require('./cases.json').map(s=>s.key);
const arms=['old','trace'];

function pair(rows,before,after) {
  let plus=0,minus=0;
  const diff=topics.map(t=>{
    const group=rows.filter(r=>r.topic===t);
    assert(group.length,t);
    const changes=group.map(r=>{
      const delta=Number(after(r))-Number(before(r));
      if(delta>0)plus++;if(delta<0)minus++;
      return delta;
    });
    return [group.length,sum(changes)];
  });
  const samples=[];let state=192612;
  for(let i=0;i<10000;i++){
    let d=0,n=0;
    for(let j=0;j<topics.length;j++){
      state=(Math.imul(1664525,state)+1013904223)>>>0;
      const [size,delta]=diff[Math.floor(state*topics.length/4294967296)];
      n+=size;d+=delta;
    }
    samples.push(d/n);
  }
  samples.sort((a,b)=>a-b);
  const total=rows.length,net=plus-minus;
  const loo=diff.map(([n,d])=>(net-d)/(total-n));
  return {n:total,plus,minus,net,rate:rnd(net/total),better:count(diff,d=>d[1]>0),
    equal:count(diff,d=>!d[1]),worse:count(diff,d=>d[1]<0),
    interval:[rnd(samples[249]),rnd(samples[9749])],
    omitOne:[rnd(Math.min(...loo)),rnd(Math.max(...loo))],
    byTopic:options(topics,t=>diff[topics.indexOf(t)])};
}

// Each report contains a pointer to a specific frozen text. Never remove a
// difficult query. A one-sentence draft is outside the UI's two-row minimum.
function predictions(b){
  const src=b.statements, rows=b.reviews.map(reason=>({reason}));
  const getState=locator=>{
    if(src.length<2)return b.reviews.map(()=>({index:null}));
    const g=A.prepare(src,rows,[],model,'independent',locator);
    let s=g.next();while(!s.done)s=g.next();
    return A.solve(s.value);
  };
  const old=getState(null), now=getState(locate);
  const back=t=>t.index===null?[]:[t.index,t.runnerUp].filter(Number.isInteger).map(i=>i+1);
  return b.reviews.map((q,i)=>{
    const raw=R.features(q,src);
    const order=fun=>raw.slice().sort((a,b)=>fun(b)-fun(a)).map(t=>t.index+1);
    const reranked=locate(q,src);
    const full=order(r=>R.score(r.x,model));
    const current=back(now[i]),rerank=reranked.order.slice(0,2).map(r=>r.index+1);
    if(src.length>=2){
      const legacy=raw.some(r=>R.hasSignal(r.x))?full.slice(0,2):[];
      assert.deepEqual(back(old[i]),legacy);
      assert.deepEqual(current,reranked.reason?[]:rerank);
    }
    return {id:b.key+'-'+(i+1),legacy:back(old[i]),bm25:order(r=>r.x[3]).slice(0,2),
      skip:full.filter(n=>!L.header(src[n-1])).slice(0,2),rerank,selective:current,
      reason:src.length<2?'short':reranked.reason};
  });
}
function retrieval(groups){
  const rows=[];
  for(const g of groups)for(const arm of arms){
    const b=g.parts[arm+'-merge'];
    for(const [i,p]of predictions(b).entries()){
      const target=b.a.links[i];
      rows.push({topic:g.case.key,valid:g.valid,arm,field:i<b.boundary?'finding':'check',target,p});
    }
  }
  const h=rows.filter(r=>r.target==='H');
  const usable=rows.filter(r=>r.target!=='H');
  const local=r=>Array.isArray(r.target);
  const right=(r,k)=>local(r)?r.target.includes(r.p[k][0]):r.p[k].length===0;
  const method=(rs,k)=>{
    const a=rs.filter(local),b=rs.filter(r=>!local(r)),sent=a.filter(r=>r.p[k].length);
    const hit=count(sent,r=>right(r,k)),falseLink=count(b,r=>r.p[k].length);
    return {n:rs.length,local:a.length,first:hit,top2:count(sent,r=>r.p[k].some(t=>r.target.includes(t))),
      all2:count(sent,r=>r.target.every(t=>r.p[k].includes(t))),
      missed:a.length-sent.length,falseLink,unanswerable:b.length,correctBlank:b.length-falseLink,
      wrongLocal:sent.length-hit,total:hit+b.length-falseLink,suggested:sent.length+falseLink};
  };
  const score=rs=>options(methods,k=>method(rs,k));
  const compare=rs=>pair(rs,r=>right(r,'legacy'),r=>right(r,'selective'));
  const tags=options(['H','G','N'],tag=>{
    const samples=rows.filter(r=>r.target===tag);
    return {n:samples.length,shown:options(methods,k=>count(samples,r=>r.p[k].length))};
  });
  const single=usable.filter(r=>local(r)&&r.target.length===1),multi=usable.filter(r=>local(r)&&r.target.length>1);
  return {report:{
    n:rows.length,headers:h.length,tags,methods:score(usable),
    topicContrast:compare(usable),byArm:options(arms,k=>score(usable.filter(r=>r.arm===k))),
    byVariant:options(['r','v'],k=>score(usable.filter(r=>r.valid===(k==='r')))),
    byField:options(['finding','check'],k=>score(usable.filter(r=>r.field===k))),
    single:score(single),multi:score(multi),short:count(rows,r=>r.p.reason==='short'),
    localContrast:compare(usable.filter(local))
  },pointers:rows.map(r=>r.p)};
}

function evidence(groups){
  const conditions=['attempt','explore','old','trace','oldReview','traceReview'];
  const all=[];
  for(const g of groups){
    const {raw,parts,valid}=g;
    const stepRows=valid?[1,2,3,4,5]:[g.case.changed];
    for(const [i,step]of stepRows.entries()){
      const item=raw.trace.items[step-1];
      const cells={
        attempt:parts.attempt.a.draft[i],explore:parts.explore.a.draft[i],
        old:parts['old-merge'].a.draft[i],trace:parts['trace-merge'].a.draft[i],
        oldReview:parts['old-merge'].a.review[i],traceReview:parts['trace-merge'].a.review[i],
        long:valid?parts['long-merge'].a.draft[i]:null
      };
      const refs=item.refs.map(key=>{
        const route=key[0]==='P'?'attempt':'explore',index=Number(key.slice(1));
        assert(/^[PX][1-9]\d*$/u.test(key)&&parts[route].statements[index-1]);
        return {key,anchor:cells[route].includes(index)};
      });
      const values=options(valid?[...conditions,'long']:conditions,k=>!!cells[k].length);
      const hit=refs.some(t=>t.anchor);
      all.push({topic:g.case.key,step,valid,...values,
        any:values.attempt||values.explore,both:values.attempt&&values.explore,
        linked:!!refs.length,anchored:hit,recoverable:hit||values.trace,refs});
    }
  }
  function describe(valid){
    const rows=all.filter(r=>r.valid===valid);
    const keys=[...conditions,'any','both','linked','anchored','recoverable'];
    if(valid)keys.push('long');
    const refs=rows.flatMap(r=>r.refs);
    const good=options(keys,k=>count(rows,r=>r[k]));
    const complete=options(keys,k=>count(topics,t=>rows.filter(r=>r.topic===t).every(r=>r[k])));
    const lengths=options(valid?['old','trace','long']:arms,k=>summary(groups.filter(g=>g.valid===valid).map(g=>
      Array.from(g.raw.events[k+'-merge'].output.argument).length)));
    return {n:rows.length,good,complete,lengths,refs:refs.length,anchorRefs:count(refs,t=>t.anchor),
      linkAndBody:count(rows,r=>r.anchored&&r.trace),linkOnly:count(rows,r=>r.anchored&&!r.trace),
      lostFromBoth:options(arms,k=>count(rows,r=>r.both&&!r[k])),
      restored:options(arms,k=>count(rows,r=>!r[k]&&r[k+'Review'])),
      beforeAfter:pair(rows,r=>r.old,r=>r.trace),
      ...(valid?{lengthControl:pair(rows,r=>r.long,r=>r.trace)}:{}),
      review:pair(rows,r=>r.oldReview,r=>r.traceReview)};
  }
  const calls=groups.map(g=>{
    const z=g.raw.events;
    const output={key:g.raw.key,target:g.valid?0:g.case.changed};
    for(const k of g.valid?[...arms,'long']:arms){
      output[k]=first(z[k+'-merge'].output.argument);
      if(k!=='long')output[k+'Review']=first(z[k+'-review'].output.finding);
    }
    return output;
  });
  const bySlot=options(['old','trace','oldReview','traceReview','long'],k=>{
    const a=calls.filter(t=>k in t);
    return {n:a.length,checked:count(a,t=>t[k]===t.target),unknown:count(a,t=>t[k]===null),
      valid:count(a,t=>t[k]===0&&t.target===0),wrong:count(a,t=>t[k]===t.target&&!!t.target)};
  });
  return {report:{valid:describe(true),variant:describe(false),bySlot},firstErrors:calls,anchors:all};
}

function accounting(groups){
  const all=groups.flatMap(g=>Object.entries(g.raw.events).map(([role,t])=>{
    assert.equal(count(t.calls,r=>r.ok),1);
    assert(t.calls.at(-1).ok);
    const final=t.calls.at(-1),u=final.usage;
    assert.equal(u.total_tokens,u.input_tokens+u.output_tokens);
    return {id:g.raw.key,role,usage:u,elapsed:final.seconds,tries:t.calls.length,turns:final.turns,
      failed:sum(t.calls.filter(r=>!r.ok).map(r=>r.seconds))};
  }));
  assert.equal(all.length,234);
  function stats(rows){
    const tokens=options(['input_tokens','output_tokens','thinking_tokens','cache_read_tokens','total_tokens'],
      k=>sum(rows.map(r=>r.usage[k])));
    return {n:rows.length,tokens,requests:sum(rows.map(r=>r.tries)),retrySeconds:rnd(sum(rows.map(r=>r.failed))),
      wait:summary(rows.map(r=>r.elapsed)),turns:summary(rows.map(r=>r.turns))};
  }
  return {all:stats(all),byRole:options([...new Set(all.map(r=>r.role))].sort(),k=>stats(all.filter(r=>r.role===k))),
    pipeline:options(arms,k=>stats(all.filter(r=>['attempt','explore'].includes(r.role)||r.role.startsWith(k+'-'))))};
}

function evaluate(){
  const groups=annotated();
  const retrievalRows=retrieval(groups),proof=evidence(groups);
  return {report:{coverage:proof.report,localization:retrievalRows.report,cost:accounting(groups)},
    firstErrors:proof.firstErrors,anchors:proof.anchors,predictions:retrievalRows.pointers};
}

if(require.main===module){
  const file=path.resolve(__dirname,'results.json');
  const doc=evaluate();
  if(process.argv.includes('--write'))fs.writeFileSync(file,JSON.stringify(doc,null,2)+'\n');
  assert.deepEqual(doc,JSON.parse(fs.readFileSync(file,'utf8')));
  const {coverage:v,localization:q,cost}=doc.report;
  console.log('Reference versions:',v.valid.good);
  console.log('Variants:',v.variant.good);
  console.log('Non-status queries:',q.methods.legacy.n,'Legacy:',q.methods.legacy.total,
    'Selective:',q.methods.selective.total,'Requests with valid responses:',cost.all.n);
}
module.exports={evaluate,pair,first,predictions};
