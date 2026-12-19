/* Distinct targets are opt-in. Otherwise each review may refer to any statement. */
(function (root, make) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = make(require('./claim_ranker.js'));
  else root.MathPathAlign = make(root.MathPathRank);
})(globalThis, function (R) {
  'use strict';
  // The released model has 8 decimal places and features have 3.
  // Integer units avoid near-ties from subtracting floating point dual prices.
  const scale = 1e11;
  function maximize(scores) {
    const n = scores?.length;
    if (!Array.isArray(scores) || !n || n > 60 || Array.from(scores).some(row =>
      !Array.isArray(row) || row.length !== n || Array.from(row).some(v => !Number.isFinite(v) || Math.abs(v) > 100)))
      throw new Error('需要 1 到 60 行的方形分数表，每个分数须在正负 100 之间。');
    const points = scores.map(row => row.map(value => Math.round(scale * value)));
    // Shortest augmenting paths for the linear assignment problem.
    // Row i and column j are 1-based here. Column 0 is the temporary root.
    const u = Array(n+1).fill(0), v = u.slice(), owner = u.slice(), previous = u.slice();
    for (let start=1; start<=n; start++) {
      owner[0] = start;
      const marked = new Uint8Array(n+1), slack = Array(n+1).fill(Infinity);
      let column = 0;
      do {
        marked[column] = 1;
        const row = owner[column];
        let cost = Infinity, next = 0;
        for (let j=1; j<=n; j++) if (!marked[j]) {
          const reduced = -points[row-1][j-1] - u[row] - v[j];
          if (reduced < slack[j]) {
            slack[j] = reduced;
            previous[j] = column;
          }
          if (slack[j] < cost) { cost = slack[j]; next = j; }
        }
        for (let j=0; j<=n; j++) {
          if (marked[j]) { u[owner[j]] += cost; v[j] -= cost; }
          else slack[j] -= cost;
        }
        column = next;
      } while (owner[column]);
      do {
        const parent = previous[column];
        owner[column] = owner[parent];
        column = parent;
      } while (column);
    }
    const assignment = Array(n);
    for (let j=1; j<=n; j++) assignment[owner[j]-1] = j-1;
    // Any other matching decomposes into row cycles. The cheapest cycle through
    // i is the exact score loss if its chosen pair were forbidden. Zero means a tie.
    const loss = points.map((row,i) => assignment.map(col => row[assignment[i]] - row[col]));
    const distance = loss.map(row => row.slice());
    for (let k=0; k<n; k++) for (let i=0; i<n; i++) for (let j=0; j<n; j++) {
      const alt = distance[i][k] + distance[k][j];
      if (alt < distance[i][j]) distance[i][j] = alt;
    }
    const penalties = loss.map((row,i) => n===1 ? null :
      Math.min(...row.map((cost,j) => j===i ? Infinity : cost + distance[j][i])) / scale);
    const total = assignment.reduce((sum,col,i) => sum + points[i][col],0) / scale;
    return {assignment,total,penalties};
  }

  // k distinct reviews, n statements, k <= n. Every injection extends to a
  // permutation by assigning the n-k unused columns to zero-weight rows.
  // Those rows can take part in a re-routing cycle but are never returned.
  function maximizePartial(scores) {
    const k = scores?.length, n = scores?.[0]?.length;
    if (!Array.isArray(scores) || !k || !Array.isArray(scores[0]) ||
        !n || n > 60 || k > n || Array.from(scores).some(r=>!Array.isArray(r)||r.length!==n))
      throw new Error('部分配对需要至少一条意见，意见数不能超过原句数，原句最多 60 条。');
    if (n===k) return maximize(scores);
    const padded = [...scores,...Array.from({length:n-k},()=>Array(n).fill(0))];
    const {assignment,total,penalties} = maximize(padded);
    return {assignment:assignment.slice(0,k), total, penalties:penalties.slice(0,k)};
  }

  // The default stays strict for pre-existing callers. Missing reviews never
  // imply distinct targets. Only the reader can confirm that assumption.
  function plan(statements,reviews,ids=[],mode='complete') {
    if(!['complete','partial','independent'].includes(mode))throw new Error('请选择有效的配对方式。');
    if(!Array.isArray(statements)||!Array.isArray(reviews)||!Array.isArray(ids))
      throw new Error('请检查原句、意见和引用。');
    const n=statements.length, m=reviews.length, unique=mode!=='independent';
    if(mode==='complete' && (n<2||n>60||n!==m))
      throw new Error('整轮配对需要同样多的论断和意见，各 2 至 60 条。意见不全时可选部分配对或逐条查找。');
    if(n<2||n>60||m<1||m>60)throw new Error('请提供 2 到 60 句原文、1 到 60 条意见。');
    if(unique&&m>n)throw new Error('意见比原句多，请使用逐条查找，允许重复引用。');
    const reasons=Array.from(reviews,t=>t?.reason);
    for(const [list,name,limit] of [[statements,'论断',6000],[reasons,'意见',4000]]){
      if(Array.from(list).some(s=>typeof s!=='string'||!s.trim()||s.length>limit) || list.join('\n').length>64000)
        throw new Error(name+'里有空行或内容过长，请分轮处理。');
    }
    if(ids.length && ids.length!==n)throw new Error('论断与编号数量不同，请重新导入。');
    const clean=id=>{
      if(id==null)return '';
      if(typeof id!=='string')throw new Error('引用编号须为文字。');
      return id.trim();
    };
    const keys=ids.map(clean),taken=new Set();
    if(new Set(keys.filter(Boolean)).size!==keys.filter(Boolean).length)
      throw new Error('论断编号重复，请核对文件或清除编号后按文字查找。');
    const links=reviews.map(t=>{
      const key=clean(t.claim);
      if(!key)return -1;
      const col=keys.indexOf(key);
      if(col<0)throw new Error('意见中的编号没有对应论断。请确认材料来自同一轮。');
      if(unique && taken.has(col))throw new Error('有多条意见引用同一句，请保留这种关系并使用逐条查找。');
      taken.add(col);
      return col;
    });
    const free=statements.map((_,i)=>i).filter(j=>!unique || !taken.has(j));
    if(unique && links.includes(-1)){
      for(const [list,name] of [[free.map(j=>statements[j]),'论断'],
        [reasons.filter((_,i)=>links[i]<0),'意见']]){
        if(new Set(list.map(s=>R.tidy(s).replace(/\s/gu,''))).size!==list.length)
          throw new Error(name+'有重复，无法可靠区分。请逐条查找。');
      }
    }
    return {links,free,mode};
  }

  // Build scores row by row so an edit can cancel without updating stale text.
  function *prepare(statements,reviews,ids,model,mode='complete',locator=null) {
    const {links,free}=plan(statements,reviews,ids,mode);
    const candidates=new Map();
    const located=mode==='independent' && locator ? new Map() : null;
    for(const [i,link]of links.entries())if(link<0){
      if(located){
        // Even withheld and header-only rows can be corrected by the reader.
        const {order,reason}=locator(reviews[i].reason,statements,model);
        const [a,b]=order;
        located.set(i,reason?
          {index:null,direct:false,unlinked:true,signal:false,hasSignal:false,withheld:reason}:
          {index:a.index,words:a.words,signal:a.signal,hasSignal:true,direct:false,independent:a.index,
           rank:1,loss:0,tie:!!b&&a.score===b.score,stepHint:a.same,runnerUp:b?.index,runnerWords:b?.words});
        candidates.set(i,free.map(index=>({index})));
        yield candidates.size;
        continue;
      }
      candidates.set(i,R.features(reviews[i].reason,statements).filter(t=>free.includes(t.index))
        .map(t=>({index:t.index,words:t.words,score:R.score(t.x,model),tfidf:t.x[1],signal:R.hasSignal(t.x)})));
      yield candidates.size;
    }
    return located?{links,candidates,mode,located}:{links,candidates,mode};
  }
  function solve({links,candidates,mode='complete',located},pins=new Map()){
    const separate=mode==='independent';
    const result=links.map(col=>col<0?null:{direct:true,index:col});
    const missing=[],fixed=new Set();
    for(const [i,j]of pins){
      if(j===null && mode!=='complete' && candidates.has(i)){
        result[i]={pinned:true,direct:false,unlinked:true,index:null};
        continue;
      }
      if(!candidates.get(i)?.some(f=>f.index===j)||(!separate&&fixed.has(j)))
        throw new Error('不能更改文件中的编号，联合配对时每句最多固定一次。');
      if(!separate)fixed.add(j);
      result[i]={pinned:true,direct:false,index:j};
    }
    for(const [i,options]of candidates)if(!pins.has(i)){
      if(separate&&located){result[i]=located.get(i);continue;}
      const features=options.filter(t=>!fixed.has(t.index));
      const scores=features.map(t=>t.score);
      const order=scores.map((_,j)=>j).sort((a,b)=>scores[b]-scores[a]);
      if(separate){
        const a=features[order[0]],b=features[order[1]];
        // No arbitrary first column when a solitary query has no evidence.
        result[i]=!features.some(t=>t.signal)?{index:null,direct:false,unlinked:true,signal:false,hasSignal:false}:
          {index:a.index,words:a.words,signal:a.signal,hasSignal:true,direct:false,independent:a.index,
           tie:!!b&&a.score===b.score,rank:1,loss:0,runnerUp:b?.index,runnerWords:b?.words};
      }else missing.push({i,features,scores,order});
    }
    if(missing.length){
      const match=maximizePartial(missing.map(row=>row.scores));
      const other=maximizePartial(missing.map(row=>row.features.map(f=>f.tfidf)));
      missing.forEach(({i,features,order,scores},row)=>{
        const chosen=match.assignment[row],best=order[0],original=features[best];
        const {index,words,signal}=features[chosen];
        result[i]={direct:false,index,words,signal,hasSignal:features.some(t=>t.signal),
          independent:original.index,rank:order.indexOf(chosen)+1,tie:match.penalties[row]===0,
          forced:features.length===1,penalty:match.penalties[row],
          lexical:features[other.assignment[row]].index,lexicalTie:other.penalties[row]===0,
          lexicalWords:features[other.assignment[row]].words,loss:scores[best]-scores[chosen]};
      });
    }
    return result;
  }
  function *rows(statements,reviews,ids,model,mode) {
    return solve(yield* prepare(statements,reviews,ids,model,mode));
  }
  function align(statements,reviews,ids,model,mode){
    const iterator=rows(statements,reviews,ids,model,mode);
    let step;
    do {step=iterator.next();}while(!step.done);
    return step.value;
  }
  // A single definition for the inspector, its export, and the held-out evaluation.
  function flags(t) {
    if(t.direct || t.pinned || t.withheld==='status') return {existing:null, different:false, additional:false, issue:null};
    const existing = t.withheld==='scope'?'scope':t.forced ? 'last_remaining' : t.tie ? 'tie' :
      !t.signal ? 'weak_overlap' : t.index!==t.independent ? 'changed' : null;
    const different = Number.isInteger(t.lexical) && t.index!==t.lexical;
    return {existing, different, additional:different && !existing,
      issue:existing || (different ? 'method_disagreement' : null)};
  }
  // Validate a portable, explicit save before changing any text in the editor.
  // Keep original references and manual choices only. Recompute suggestions.
  function progress(input){
    if(input?.schema!=='mathpath-review-progress-1'||input.rowBase!==1||
       !['independent','partial','complete'].includes(input.mode)||!Array.isArray(input.pins)||
       !Array.isArray(input.ids)||!Array.isArray(input.statements)||!Array.isArray(input.reviews)||
       input.pins.length>60||input.reviews.length>60||input.statements.length>60||input.ids.length>60)
      throw new Error('进度文件格式不正确。');
    if(input.stepReview!==undefined&&(typeof input.stepReview!=='boolean'||input.mode!=='independent'))
      throw new Error('分步定位仅适用于逐条查找。');
    const text=(s,limit,allowBlank=false)=>{
      if(typeof s!=='string'||s.length>limit||s.includes('\0')||(!allowBlank&&!s.trim()))
        throw new Error('进度文件含有无效的文字或编号。');
      return s.trim();
    };
    const ids=input.ids.map(id=>text(id,512,true));
    const statements=input.statements.map(s=>text(s,6000));
    if(statements.some(s=>/[\r\n]/u.test(s)))throw new Error('进度中的原句需每行一句。');
    const reviews=input.reviews.map(r=>({reason:text(r?.reason,4000),claim:text(r?.claim??'',512,true)}));
    const {links,free}=plan(statements,reviews,ids,input.mode);
    const touched=new Set(),used=new Set();
    const pins=input.pins.map(pin=>{
      const i=pin?.review,j=pin?.statement;
      if(!Number.isInteger(i)||i<1||i>reviews.length||touched.has(i)||links[i-1]>=0||
         (j===null?input.mode==='complete':!Number.isInteger(j)||!free.includes(j-1)||
          (input.mode!=='independent'&&used.has(j))))throw new Error('进度中的手动选择与原句、编号或查找方式有冲突。');
      touched.add(i);if(j!==null)used.add(j);
      return {review:i,statement:j};
    });
    return {schema:input.schema,rowBase:1,mode:input.mode,statements,reviews,ids,pins,
      ...(input.stepReview===undefined?{}:{stepReview:input.stepReview})};
  }
  return {maximize,maximizePartial,plan,prepare,solve,rows,align,flags,progress};
});
