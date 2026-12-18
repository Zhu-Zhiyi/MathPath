/* Summarize review selections at equal per-record cost. Never pass labels to the matcher. */
(function(root,make) {
  'use strict';
  if(typeof module==='object' && module.exports) module.exports=make(require('./claim_alignment.js'));
  else root.MathPathPriority=make(root.MathPathAlign);
})(globalThis,function(A) {
  'use strict';
  const count=(rows,fn)=>rows.filter(fn).length;
  const total=(rows,name)=>rows.reduce((s,r)=>s+r[name],0);
  function choose(matches) {
    const flags=matches.map(A.flags);
    const extra=[],pool=[];
    flags.forEach((f,i)=>{
      if(!f.existing && !matches[i].direct && !matches[i].pinned){
        pool.push(i);
        if(f.different)extra.push(i);
      }
    });
    const close=pool.slice().sort((i,j)=>matches[i].penalty-matches[j].penalty || i-j).slice(0,extra.length);
    return {flags,extra,pool,close};
  }
  function measure(matches,targets) {
    const n=matches.length;
    if(!Array.isArray(targets) || n!==targets.length || new Set(targets).size!==n ||
        !targets.every(i=>Number.isInteger(i) && i>=0 && i<n))
      throw new Error('需要完整且一一对应的来源标记。');
    for(const key of ['index','lexical']) {
      if(matches.some(t=>t.direct||t.pinned||!Number.isInteger(t[key])||t[key]<0||t[key]>=n)
        || new Set(matches.map(t=>t[key])).size!==n)
        throw new Error('计分需要两组完整的自动配对。');
    }
    const {flags,extra,pool,close}=choose(matches);
    const wrong=i=>matches[i].index!==targets[i];
    const poolErrors=count(pool,wrong);
    const expected=pool.length?poolErrors*extra.length/pool.length:0;
    const added=count(extra,wrong);
    return {
      n,errors:count(matches,(_,i)=>wrong(i)),
      lexicalErrors:count(matches,(m,i)=>m.lexical!==targets[i]),
      ties:count(matches,m=>m.tie),lexicalTies:count(matches,m=>m.lexicalTie),
      disagreement:count(flags,f=>f.different),disagreementErrors:count(flags,(f,i)=>f.different&&wrong(i)),
      existing:n-pool.length,existingErrors:count(flags,(f,i)=>f.existing&&wrong(i)),
      pool:pool.length,poolErrors,extra:extra.length,added,extraCorrect:extra.length-added,
      expected,closest:count(close,wrong),overlap:count(close,i=>extra.includes(i))
    };
  }
  function aggregate(groups) {
    const sum=Object.fromEntries(Object.keys(groups[0]).map(k=>[k,total(groups,k)]));
    return {records:groups.length,...sum,selected:count(groups,g=>g.extra>0),
      gain:sum.added-sum.expected,covered:sum.existingErrors+sum.added};
  }
  return {choose,measure,aggregate};
});
