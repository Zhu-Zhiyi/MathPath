'use strict';
const assert=require('node:assert/strict');
const {count,sum,rnd}=require('./rank.cjs');
// This comparison was added after inspecting the aggregate retrieval results.
// The implicit target sets are never sent to either scoring method.
function disagreement(records,runs){
  const all=records.map((r,i)=>{
    assert.equal(r.key,runs[i].key);
    return runs[i].predictions.flatMap((p,j)=>{
      const t=r.a.links[j];
      if(t==='H')return [];
      const local=Array.isArray(t),linked=p.ui.length>0;
      const success=local?linked&&t.includes(p.ui[0]):!linked;
      return [{local,linked,success,different:linked&&p.full[0]!==p.bm25[0]}];
    });
  });
  const rows=all.flat(),subset=all.map(xs=>xs.filter(t=>t.local));
  const report=groups=>{
    const lines=groups.flat();
    const diff=lines.filter(t=>t.different),same=lines.filter(t=>t.linked&&!t.different);
    const random=sum(groups.map(g=>g.length?count(g,t=>t.different)*count(g,t=>!t.success)/g.length:0));
    return {n:lines.length,errors:count(lines,t=>!t.success),disagree:[diff.length,count(diff,t=>!t.success)],
      agree:[same.length,count(same,t=>!t.success)],abstained:count(lines,t=>!t.linked),expectedSameBudget:rnd(random)};
  };
  return {local:report(subset),nonHeader:report(all),withoutTarget:count(rows,t=>!t.local),
    suggestedWithoutTarget:count(rows,t=>!t.local&&t.linked),correctNoSuggestion:count(rows,t=>!t.local&&!t.linked)};
}
function quality(records){
  function stage(xs,name){
    const per=xs.map(r=>count(r.a[name],t=>t.length));
    return {evidence:sum(per),units:sum(xs.map(r=>r.a[name].length)),
      all:count(xs,(r,i)=>per[i]===r.a[name].length),records:xs.length};
  }
  function report(xs,team){
    const sources=team?['attempt','explore','draft','audit']:['draft','audit'];
    const stages=Object.fromEntries(sources.map(k=>[k,stage(xs,k)]));
    const lines=xs.map(r=>{
      const evidence=i=>i.map(x=>Boolean(x.length));
      const a=r.a,notes=a.issues||[],issues=notes.filter(t=>t[0]==='draft');
      const draft=evidence(a.draft),audit=evidence(a.audit);
      const missed=draft.flatMap((present,i)=>present?[]:[i+1]);
      const restored=missed.filter(i=>audit[i-1]);
      const explicit=issues.some(t=>t[3]!==null),gap=r.raw.audit.verdict==='gap';
      const extra=notes.filter(t=>t[0]==='audit'&&t[1]==='false').length;
      assert.equal(missed.length>0,issues.some(t=>t[1]==='omission'),r.key);
      if(gap)assert.ok(explicit);
      const line={key:r.key,missed,restored,explicit,gap,extra};
      if(team){
        const both=draft.map((_,i)=>a.attempt[i].length>0&&a.explore[i].length>0);
        const any=draft.map((_,i)=>a.attempt[i].length>0||a.explore[i].length>0);
        Object.assign(line,{both:count(both,Boolean),any:count(any,Boolean),
          lostFromBoth:missed.filter(i=>both[i-1]),lostFromEither:missed.filter(i=>any[i-1])});
      }
      return line;
    });
    const total=f=>sum(lines.map(f));
    const summary={missed:total(x=>x.missed.length),restored:total(x=>x.restored.length),
      recordsWithOmission:count(lines,x=>x.missed.length),explicit:count(lines,x=>x.explicit),
      markedGap:count(lines,x=>x.gap),auditWithExtraError:count(lines,x=>x.extra>0)};
    if(team)Object.assign(summary,{both:total(x=>x.both),any:total(x=>x.any),
      lostFromBoth:total(x=>x.lostFromBoth.length),lostFromEither:total(x=>x.lostFromEither.length)});
    return {stages,summary,lines};
  }
  function side(team){
    const xs=records.filter(r=>r.team===team);
    assert.equal(xs.length,24);
    return {valid:report(xs.filter(r=>r.valid),team),variant:report(xs.filter(r=>!r.valid),team)};
  }
  return {quick:side(false),team:side(true)};
}
module.exports={disagreement,quality};

// Exploratory, after noticing that a bare "首错=1。" can win retrieval.
// Keep all scores and tie breaks. Never discard a line that also has content.
function headerTest(records,runs){
  const {methods,group,contrast}=require('./rank.cjs');
  const header=/^首错\s*=\s*\d+[。！]?$/u;
  const cases=records.map((r,i)=>{
    const skip=new Set(r.statements.flatMap((s,j)=>header.test(s)?[j+1]:[]));
    return {key:r.key,removed:[...skip],items:runs[i].predictions.flatMap((p,j)=>{
      const target=r.a.links[j];
      if(!Array.isArray(target))return [];
      return [{key:r.key,p,target,keep:id=>!skip.has(id)}];
    })};
  });
  const items=cases.flatMap(c=>c.items);
  const byTopic=group(items,t=>t.key.slice(0,2));
  return {rounds:count(cases,c=>c.removed.length),methods:Object.fromEntries(methods.map(m=>{
    const hit=(t,n,filter)=>t.p[m].filter(id=>!filter||t.keep(id)).slice(0,n).some(j=>t.target.includes(j));
    return [m,{changed:count(items,t=>!t.keep(t.p[m][0])),
      first:count(items,t=>hit(t,1,true)),second:count(items,t=>hit(t,2,true)),
      delta:contrast(byTopic,t=>hit(t,1,true),t=>hit(t,1,false))}];
  }))};
}
module.exports.headerTest=headerTest;
