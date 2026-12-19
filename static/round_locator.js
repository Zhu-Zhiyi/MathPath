/* Locally rank claims from free-form review rounds. Never use for a known bijection. */
(function(root, make) {
  'use strict';
  if (typeof module==='object' && module.exports) module.exports=make(require('./claim_ranker.js'));
  else root.MathPathLocator=make(root.MathPathRank);
})(globalThis,function(R) {
  'use strict';
  const dot=(x,w)=>x.reduce((s,v,i)=>s+v*w[i],0);
  const header=s=>/^首错\s*[=:]\s*(?:\d{1,2}|[?])\s*[。.!！]?$/u.test(R.tidy(s));
  const marker=s=>/^首错\s*[=:]\s*(?:\d{1,2}|[?])(?=$|[\s。.!！,，、;；:：])/u.test(R.tidy(s));
  function step(s){
    // A numbered calculation in the review may be its own list, not a source step.
    const raw=R.tidy(s);
    const m=raw.match(/第\s*\(?([1-9]\d?|[一二三四五六七八九十])\)?\s*步/u);
    return m ? Number(m[1]) || ' 一二三四五六七八九十'.indexOf(m[1]) : 0;
  }
  const body=s=>R.tidy(s).replace(/^首错\s*[=:]\s*(?:\d{1,2}|[?])\s*[,，、;；:：。]\s*/u,'');
  function describe(reason,statements,model){
    const text=body(reason);
    const refs=statements.map((s,i)=>({text:body(s),i})).filter(c=>!header(statements[c.i])&&c.text);
    if(header(reason)||!refs.length)return {rows:[],discard:header(reason)?'status':'empty'};
    const k=step(text);
    const rows=R.features(text,refs.map(r=>r.text)).map(f=>{
      const raw=refs[f.index], j=step(raw.text),s=R.score(f.x,model);
      return {...f,index:raw.i,base:s,signal:R.hasSignal(f.x),listed:j,
        vector:[...f.x, s/10]};
    });
    // Gate features use the best overlap per channel, not the reference label,
    // source position, role, variant, model provider, or number of review lines.
    const best=i=>Math.max(...rows.map(r=>r.x[i]));
    const length=Array.from(text).length;
    const math=(text.match(/[0-9=+*/∑→∞≠≤≥<>∫^√∈αβγ]/gu)||[]).length;
    const top=rows.map(f=>f.base).sort((a,b)=>b-a);
    const cues=[
      /候选|原题|原稿|原推导|整[体篇]|全篇|全[部文]|总体|各步|逐[项步]/u,
      /有限|本次|未发现|未见|均通过|未找到|审[查核]|结论一致|复查|暂[时可]|逻辑漏洞/u,
      /依赖|循环论证|未构造|均成立|严谨|无误|未.*(?:反例|错误)|成立[。.]?$/u,
      /第.{0,4}步|步骤|[（(][1-9][）)]|错在|应为|代入|取值|例如|反驳|实际/u
    ];
    const gate=[1, ...cues.map(re=>Number(re.test(text))),
      Math.min(3,math/4),Math.min(2,length/60),best(0),best(1),best(2),best(4),
      best(6),best(7),best(8),best(11),top[0]/10,(top[0]-(top[1]??0))/10];
    return {rows,gate,k};
  }
  function choose(input,weights) {
    const {rows,gate,k,discard}=input;
    if(discard)return {order:[],reason:discard,margin:null};
    if(!weights || weights.gate.length!==gate.length || weights.rank.length!==rows[0].vector.length)
      throw new Error('请检查分步定位模型的特征版本。');
    const margin=dot(gate,weights.gate);
    const order=rows.map(row=>{
      // An explicit step number is a clue, never a hard link. Limit its influence.
      const same=!!k && k===row.listed;
      return {...row,same,score:dot(row.vector,weights.rank)+(same?weights.stepBonus:0)};
    }).sort((a,b)=>b.score-a.score);
    const reason=!order.some(r=>r.signal)?'weak':margin<0?'scope':null;
    return {order,reason,margin};
  }
  function locate(reason,statements,model,weights) {
    return choose(describe(reason,statements,model),weights);
  }
  return {header,marker,step,describe,choose,locate};
});
